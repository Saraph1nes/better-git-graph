mod graph;

use anyhow::{bail, ensure, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeSet, VecDeque},
    fs, io,
    path::PathBuf,
    process::{Command, Output},
    time::{Duration, Instant},
};

#[derive(Deserialize)]
#[serde(tag = "method", rename_all = "lowercase")]
enum Request {
    Scan { roots: Vec<PathBuf> },
    Info,
    Log { filters: Filters, limit: usize },
    Detail { hash: String, parent: usize },
    Blob { hash: String, path: String },
}

#[derive(Deserialize)]
struct Filters {
    query: String,
    branch: String,
    author: String,
    days: u32,
    path: String,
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

fn emit_scan(path: &PathBuf, found: usize) {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string_lossy().into_owned());
    eprintln!(
        "BGG_SCAN {}",
        json!({ "name": name, "path": path.to_string_lossy(), "found": found })
    );
}

// Breadth-first walk so parent and sibling repositories are discovered before
// deeply nested ones. Do not stop at the first .git: submodules and linked
// worktrees use a file, and nested repositories still need to be found.
fn scan(roots: Vec<PathBuf>) -> Result<Value> {
    let mut pending = VecDeque::new();
    for root in roots {
        pending.push_back(root.canonicalize()?);
    }
    let mut visited = BTreeSet::new();
    let mut repos = BTreeSet::new();
    let mut last_error = None;
    let mut last_emit = Instant::now() - Duration::from_millis(80);
    while let Some(dir) = pending.pop_front() {
        if !visited.insert(dir.clone()) {
            continue;
        }
        if last_emit.elapsed() >= Duration::from_millis(50) {
            emit_scan(&dir, repos.len());
            last_emit = Instant::now();
        }
        if dir.join(".git").exists() {
            let result = execute_git(&["rev-parse", "--show-toplevel"], Some(&dir))?;
            if result.status.success() {
                let root = PathBuf::from(
                    String::from_utf8_lossy(&result.stdout).trim_end_matches(['\r', '\n']),
                );
                if root.canonicalize().ok().as_ref() == Some(&dir) {
                    repos.insert(dir.clone());
                    emit_scan(&dir, repos.len());
                    last_emit = Instant::now();
                } else {
                    last_error = Some(format!("Unexpected Git root: {}", root.display()));
                }
            } else {
                last_error = Some(String::from_utf8_lossy(&result.stderr).trim().to_owned());
            }
        }
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            if !entry.file_type().is_ok_and(|t| t.is_dir()) {
                continue;
            }
            match entry.file_name().to_str() {
                Some(
                    ".git" | "node_modules" | "target" | ".venv" | ".next" | ".cache" | "dist"
                    | "vendor-cache",
                ) => continue,
                _ => pending.push_back(entry.path()),
            }
        }
    }
    if repos.is_empty() {
        if let Some(err) = last_error {
            bail!("{}", err)
        }
    }
    Ok(json!(repos))
}

fn valid_hash(hash: &str) -> bool {
    matches!(hash.len(), 40 | 64) && hash.bytes().all(|b| b.is_ascii_hexdigit())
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
        &count,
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

fn detail(hash: &str, parent: usize) -> Result<Value> {
    ensure!(valid_hash(hash), "Invalid revision");
    let data = git(&[
        "show",
        "-s",
        "--format=%P%x00%an%x00%ae%x00%aI%x00%B",
        hash,
        "--",
    ])?;
    let fields: Vec<_> = data.splitn(5, '\0').collect();
    ensure!(fields.len() == 5, "Invalid commit");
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
        "message":fields[4].trim_end(),"files":files}),
    )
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
        Request::Scan { roots } => scan(roots),
        Request::Info => info(),
        Request::Log { filters, limit } => log(filters, limit),
        Request::Detail { hash, parent } => detail(&hash, parent),
        Request::Blob { hash, path } => blob(&hash, &path),
    }?;
    serde_json::to_writer(io::stdout().lock(), &result)?;
    Ok(())
}
