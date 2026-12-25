mod graph;
mod scan;

use anyhow::{bail, ensure, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeSet,
    io,
    path::PathBuf,
    process::{Command, Output},
    time::Instant,
};

#[derive(Deserialize)]
#[serde(tag = "method", rename_all = "lowercase")]
enum Request {
    Scan {
        roots: Vec<PathBuf>,
    },
    Editor {
        name: String,
        selection: bool,
    },
    Info,
    Log {
        filters: Filters,
        limit: usize,
    },
    Detail {
        hash: String,
        parent: usize,
    },
    Blob {
        hash: String,
        path: String,
    },
    Version {
        from: String,
        to: String,
        path: String,
    },
}

#[derive(Deserialize)]
struct Filters {
    query: String,
    branch: String,
    author: String,
    days: u32,
    path: String,
    #[serde(rename = "fileHistory")]
    file_history: Option<FileHistory>,
}

#[derive(Deserialize)]
struct FileHistory {
    lines: Option<LineRange>,
}

#[derive(Deserialize)]
struct LineRange {
    start: u32,
    end: u32,
    revision: String,
}

#[derive(Serialize)]
struct Commit {
    hash: String,
    parents: Vec<String>,
    refs: String,
    subject: String,
    author: String,
    date: String,
}

fn command() -> Command {
    let mut cmd = Command::new("git");
    // Some GUI hosts drop empty environment values. Preserve inherited Git
    // config pairs (including explicit resets) instead of disabling them.
    if let Ok(count) = std::env::var("GIT_CONFIG_COUNT")
        .unwrap_or_default()
        .parse::<u16>()
    {
        for i in 0..count {
            let value = format!("GIT_CONFIG_VALUE_{i}");
            if std::env::var_os(format!("GIT_CONFIG_KEY_{i}")).is_some()
                && std::env::var_os(&value).is_none()
            {
                cmd.env(value, "");
            }
        }
    }
    cmd.args([
        "--no-pager",
        "--literal-pathspecs",
        "-c",
        "log.showSignature=false",
    ])
    .env("GIT_OPTIONAL_LOCKS", "0")
    .env("GIT_TERMINAL_PROMPT", "0")
    .env_remove("GIT_DIR")
    .env_remove("GIT_WORK_TREE")
    .env_remove("GIT_INDEX_FILE");
    cmd
}

// Keep JSON results on stdout. Emit one diagnostic per actual Git invocation,
// including failed probes. Never include stdout, stderr or the environment.
fn execute_git(args: &[&str], directory: Option<&PathBuf>) -> Result<Output> {
    let mut cmd = command();
    if let Some(dir) = directory {
        cmd.current_dir(dir);
    }
    let start = Instant::now();
    let result = cmd.args(args).output();
    if std::env::var_os("BETTER_GIT_GRAPH_TRACE").is_some() {
        let argv: Vec<_> = cmd
            .get_args()
            .map(|arg| {
                let text = arg.to_string_lossy();
                if text.starts_with("--grep=") {
                    "--grep=[hidden]".into()
                } else if text.starts_with("--author=") {
                    "--author=[hidden]".into()
                } else {
                    text
                }
            })
            .collect();
        let event = json!({
            "args":argv,"dir":directory.map(|path|path.to_string_lossy()),
            "duration":start.elapsed().as_millis(),
            "exit":result.as_ref().ok().and_then(|out|out.status.code())
        });
        eprintln!("BGG_TRACE {event}");
    }
    result.context("Cannot run Git. Check your PATH.")
}

fn git(args: &[&str]) -> Result<String> {
    let data = execute_git(args, None)?;
    if !data.status.success() {
        bail!("{}", String::from_utf8_lossy(&data.stderr).trim())
    }
    Ok(String::from_utf8_lossy(&data.stdout).into_owned())
}

fn valid_hash(hash: &str) -> bool {
    matches!(hash.len(), 40 | 64) && hash.bytes().all(|b| b.is_ascii_hexdigit())
}

// Invoked by the editor host in the file's directory, never by the webview.
fn editor(name: &str, selection: bool) -> Result<Value> {
    let root = execute_git(&["rev-parse", "--show-toplevel"], None)?;
    if !root.status.success() {
        return Ok(Value::Null);
    }
    let repo = PathBuf::from(std::str::from_utf8(&root.stdout)?.trim_end_matches(['\r', '\n']))
        .canonicalize()?;
    let cwd = std::env::current_dir()?.canonicalize()?;
    let path = cwd.strip_prefix(&repo)?.join(name);
    let path = path
        .iter()
        .map(|part| part.to_string_lossy())
        .collect::<Vec<_>>()
        .join("/");
    let head = execute_git(&["rev-parse", "--verify", "HEAD"], None)?;
    if !head.status.success() {
        return Ok(Value::Null);
    }
    let revision = std::str::from_utf8(&head.stdout)?.trim();
    if git(&["ls-tree", "-z", revision, "--", name])?.is_empty() {
        return Ok(Value::Null);
    }
    let text = selection
        .then(|| blob(revision, &format!("./{name}")))
        .transpose()?;
    Ok(json!({"repo": repo, "path": path, "revision": revision, "text": text}))
}

fn revisions(branch: &str) -> Result<Vec<&str>> {
    if !branch.is_empty() {
        ensure!(
            branch.starts_with("refs/heads/") || branch.starts_with("refs/remotes/"),
            "Invalid branch"
        );
        return Ok(vec![branch]);
    }
    let mut revs = vec!["--all"];
    if git(&["rev-parse", "--verify", "HEAD"]).is_ok() {
        revs.push("HEAD");
    }
    Ok(revs)
}

fn info() -> Result<Value> {
    let current =
        git(&["symbolic-ref", "--quiet", "--short", "HEAD"]).unwrap_or_else(|_| "HEAD".into());
    let branches = git(&[
        "for-each-ref",
        "--format=%(refname)",
        "refs/heads",
        "refs/remotes",
    ])?;
    let mut args = vec!["log", "--format=%ae"];
    args.extend(revisions("")?);
    args.push("--");
    let authors = git(&args)?;
    Ok(
        json!({"current": current.trim(), "branches": branches.lines().collect::<Vec<_>>(),
        "authors": authors.lines().filter(|s| !s.is_empty()).collect::<BTreeSet<_>>() }),
    )
}

fn log(filters: Filters, limit: usize) -> Result<Value> {
    let limit = limit.clamp(1, 10000);
    let count = format!("--max-count={}", limit + 1);
    let mut args = vec![
        "log",
        "--topo-order",
        "-z",
        "--decorate=short",
        "--no-color",
        "--fixed-strings",
        "--format=%H%x00%P%x00%D%x00%s%x00%an%x00%aI",
    ];
    let author = format!("--author=<{}>", filters.author);
    if !filters.author.is_empty() {
        args.push(&author);
    }
    let since = format!("--since={} days ago", filters.days);
    if filters.days > 0 {
        args.push(&since);
    }
    let q = filters.query.trim();
    let maybe_hash = (4..=64).contains(&q.len()) && q.bytes().all(|b| b.is_ascii_hexdigit());
    let resolved = maybe_hash
        .then(|| git(&["rev-parse", "--verify", &format!("{q}^{{commit}}")]).ok())
        .flatten();
    let hash = resolved
        .as_deref()
        .map(str::trim)
        .filter(|h| valid_hash(h) && h.starts_with(&q.to_ascii_lowercase()));
    let grep = format!("--grep={q}");
    if !q.is_empty() && hash.is_none() {
        args.extend(["-i", &grep]);
    }
    // A hash search must still walk the file/line history from its original
    // revision. Starting at the requested hash would use the wrong line numbers.
    if hash.is_none() || filters.file_history.is_none() {
        args.push(&count);
    }
    let line_spec;
    if let Some(file) = &filters.file_history {
        ensure!(!filters.path.is_empty(), "Missing file path");
        if let Some(lines) = &file.lines {
            ensure!(
                lines.start > 0 && lines.end >= lines.start && valid_hash(&lines.revision),
                "Invalid line range or revision"
            );
            line_spec = format!("-L{},{}:{}", lines.start, lines.end, filters.path);
            // -L takes exactly one revision and no pathspec. Suppress the
            // implied patch so every record still has six NUL-separated fields.
            args.extend(["--no-patch", &line_spec, &lines.revision, "--"]);
        } else {
            args.extend(["--follow", "HEAD", "--", &filters.path]);
        }
    } else {
        let revs = revisions(&filters.branch)?;
        if let Some(id) = hash {
            if !filters.branch.is_empty()
                && git(&["merge-base", "--is-ancestor", id, &filters.branch]).is_err()
            {
                return Ok(json!({"rows":[],"graph":[],"more":false}));
            }
            args.extend(["--no-walk", id]);
        } else {
            args.extend(revs);
        }
        args.push("--");
        if !filters.path.is_empty() {
            args.push(&filters.path);
        }
    }
    let output = git(&args)?;
    let fields = output.split_terminator('\0').collect::<Vec<_>>();
    let mut rows = Vec::new();
    for row in fields.chunks_exact(6) {
        if hash.is_some_and(|id| row[0] != id) {
            continue;
        }
        rows.push(Commit {
            hash: row[0].into(),
            parents: row[1].split_whitespace().map(str::to_owned).collect(),
            refs: row[2].into(),
            subject: row[3].into(),
            author: row[4].into(),
            date: row[5].into(),
        });
    }
    let more = rows.len() > limit;
    rows.truncate(limit);
    let graph = graph::layout(&rows);
    Ok(json!({"rows":rows,"graph":graph,"more":more}))
}

fn containing_branches(hash: &str) -> Result<Vec<String>> {
    let mut branches = Vec::new();
    if git(&["rev-parse", "--verify", "HEAD"])
        .ok()
        .is_some_and(|head| head.trim() == hash)
    {
        branches.push("HEAD".into());
    }
    let refs = git(&[
        "for-each-ref",
        "--contains",
        hash,
        "--format=%(refname)",
        "refs/heads",
        "refs/remotes",
    ])?;
    for name in refs.lines() {
        // Remote HEAD is a symbolic pointer, not a distinct branch tip.
        if name.ends_with("/HEAD") {
            continue;
        }
        let short = name
            .strip_prefix("refs/heads/")
            .or_else(|| name.strip_prefix("refs/remotes/"))
            .unwrap_or(name);
        branches.push(short.into());
    }
    Ok(branches)
}

fn detail(hash: &str, parent: usize) -> Result<Value> {
    ensure!(valid_hash(hash), "Invalid revision");
    let data = git(&[
        "show",
        "-s",
        "--format=%P%x00%an%x00%ae%x00%aI%x00%D%x00%B",
        hash,
        "--",
    ])?;
    let fields: Vec<_> = data.splitn(6, '\0').collect();
    ensure!(fields.len() == 6, "Invalid commit");
    let parents: Vec<_> = fields[0].split_whitespace().collect();
    let mut args = vec![
        "diff-tree",
        "--no-commit-id",
        "-r",
        "--name-status",
        "-z",
        "-M",
        "--no-ext-diff",
        "--no-textconv",
    ];
    if parents.is_empty() {
        args.push("--root");
    } else {
        args.push(parents.get(parent).context("Unknown parent")?);
    }
    args.extend([hash, "--"]);
    let names = git(&args)?;
    let mut parts = names.split_terminator('\0');
    let mut files = Vec::new();
    while let Some(code) = parts.next() {
        let before = parts.next().context("Missing path")?;
        let path = if code.starts_with(['R', 'C']) {
            parts.next().context("Missing rename target")?
        } else {
            before
        };
        files.push(json!({"status":&code[..1],"path":path,"before":before}));
    }
    Ok(
        json!({"hash":hash,"parents":parents,"author":fields[1],"email":fields[2],"date":fields[3],
        "refs":fields[4],"message":fields[5].trim_end(),"files":files,
        "branches":containing_branches(hash)?}),
    )
}

fn resolve_commit(rev: &str) -> Result<String> {
    ensure!(
        rev == "HEAD"
            || ((4..=64).contains(&rev.len()) && rev.bytes().all(|b| b.is_ascii_hexdigit())),
        "Invalid commit"
    );
    let hash = git(&["rev-parse", "--verify", &format!("{rev}^{{commit}}")])?;
    ensure!(valid_hash(hash.trim()), "Invalid commit");
    Ok(hash.trim().to_owned())
}

// Resolve the same file on the other side of a comparison. Only a confirmed
// missing entry represents an empty side; Git errors must reach the caller.
fn version(from: &str, to: &str, path: &str) -> Result<Value> {
    ensure!(
        !path.is_empty() && path.split('/').all(|part| !matches!(part, "" | "." | "..")),
        "Invalid file path"
    );
    let hash = resolve_commit(to)?;
    let entry = git(&["ls-tree", "-z", &hash, "--", path])?;
    if !entry.is_empty() && !entry.starts_with("040000 ") {
        return Ok(json!({"hash": hash, "path": path, "exists": true}));
    }
    let from = resolve_commit(from)?;
    if from != hash {
        // Pathspecs would exclude the other name from Git's rename detection.
        let names = git(&[
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--name-status",
            "-z",
            "--diff-filter=R",
            "-M",
            &from,
            &hash,
            "--",
        ])?;
        let mut fields = names.split_terminator('\0');
        while fields.next().is_some() {
            let old = fields.next().context("Missing rename source")?;
            let new = fields.next().context("Missing rename target")?;
            if old == path {
                return Ok(json!({"hash": hash, "path": new, "exists": true}));
            }
        }
        // A later rewrite can erase all similarity between the two endpoints.
        // Follow individual renames back to the requested historical version.
        let renames = git(&[
            "log",
            "--follow",
            "--format=",
            "--name-status",
            "-z",
            "--diff-filter=R",
            &format!("{hash}..{from}"),
            "--",
            path,
        ])?;
        let mut fields = renames.split_terminator('\0');
        let mut candidate = path;
        while fields.next().is_some() {
            let old = fields.next().context("Missing rename source")?;
            let new = fields.next().context("Missing rename target")?;
            if new == candidate {
                candidate = old;
            }
        }
        if candidate != path && !git(&["ls-tree", "-z", &hash, "--", candidate])?.is_empty() {
            return Ok(json!({"hash": hash, "path": candidate, "exists": true}));
        }
    }
    Ok(json!({"hash": hash, "path": path, "exists": false}))
}

fn blob(hash: &str, path: &str) -> Result<Value> {
    ensure!(valid_hash(hash), "Invalid revision");
    let object = format!("{hash}:{path}");
    // Gitlinks point into another repository, so the commit object may
    // not exist in the parent's object database.
    let entry = git(&["ls-tree", "-z", hash, "--", path])?;
    if let Some(link) = entry.strip_prefix("160000 commit ") {
        let id = link.split('\t').next().context("Invalid submodule")?;
        ensure!(valid_hash(id), "Invalid submodule");
        return Ok(json!(format!("Subproject commit {id}\n")));
    }
    let size = git(&["cat-file", "-s", &object])?.trim().parse::<usize>()?;
    ensure!(
        size <= 5 * 1024 * 1024,
        "File exceeds the 5 MiB preview limit."
    );
    let text = git(&["cat-file", "blob", &object])?;
    ensure!(!text.contains('\0'), "Binary diff is unavailable.");
    Ok(json!(text))
}

fn main() -> Result<()> {
    let result = match serde_json::from_reader(io::stdin().lock())? {
        Request::Scan { roots } => scan::scan(roots),
        Request::Editor { name, selection } => editor(&name, selection),
        Request::Info => info(),
        Request::Log { filters, limit } => log(filters, limit),
        Request::Detail { hash, parent } => detail(&hash, parent),
        Request::Blob { hash, path } => blob(&hash, &path),
        Request::Version { from, to, path } => version(&from, &to, &path),
    }?;
    serde_json::to_writer(io::stdout().lock(), &result)?;
    Ok(())
}
