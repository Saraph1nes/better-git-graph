use crate::execute_git;
use anyhow::{bail, Result};
use serde_json::{json, Value};
use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};

struct Progress {
    repos: BTreeSet<PathBuf>,
    last_error: Option<String>,
    last_emit: Instant,
}

impl Progress {
    fn emit(&mut self, path: &Path, verified: bool) {
        let name = path
            .file_name()
            .unwrap_or(path.as_os_str())
            .to_string_lossy();
        eprintln!(
            "BGG_SCAN {}",
            json!({ "name": name, "path": path.to_string_lossy(),
                "found": self.repos.len(), "verified": verified })
        );
        self.last_emit = Instant::now();
    }
}

fn verify(dir: &PathBuf, progress: &Mutex<Progress>) -> Result<()> {
    let result = execute_git(&["rev-parse", "--show-toplevel"], Some(dir))?;
    if !result.status.success() {
        progress.lock().unwrap().last_error =
            Some(String::from_utf8_lossy(&result.stderr).trim().to_owned());
        return Ok(());
    }
    let root =
        PathBuf::from(String::from_utf8_lossy(&result.stdout).trim_end_matches(['\r', '\n']));
    let canonical = root.canonicalize().ok();
    let mut state = progress.lock().unwrap();
    if canonical.as_ref() != Some(dir) {
        state.last_error = Some(format!("Unexpected Git root: {}", root.display()));
    } else if state.repos.insert(dir.clone()) {
        state.emit(dir, true);
    }
    Ok(())
}

fn walk(
    dirs: &[PathBuf],
    roots: &BTreeSet<PathBuf>,
    progress: &Mutex<Progress>,
) -> Result<Vec<PathBuf>> {
    let mut children = Vec::new();
    for dir in dirs {
        if let Ok(mut state) = progress.try_lock() {
            if state.last_emit.elapsed() >= Duration::from_millis(50) {
                state.emit(dir, false);
            }
        }
        let Ok(entries) = fs::read_dir(dir) else {
            if dir.join(".git").exists() {
                verify(dir, progress)?;
            }
            continue;
        };
        for entry in entries.flatten() {
            let name = entry.file_name();
            match name.to_str() {
                // Submodules and linked worktrees have a .git file, not a directory.
                Some(".git") => verify(dir, progress)?,
                Some(
                    "node_modules" | "target" | ".venv" | ".next" | ".cache" | "dist"
                    | "vendor-cache",
                ) => {}
                Some(n) if n.eq_ignore_ascii_case(".git") && dir.join(".git").exists() => {
                    verify(dir, progress)?;
                }
                _ if entry.file_type().is_ok_and(|t| t.is_dir()) => {
                    // No directory symlinks: only explicit workspace roots can overlap.
                    let child = entry.path();
                    if roots.len() == 1 || !roots.contains(&child) {
                        children.push(child);
                    }
                }
                _ => {}
            }
        }
    }
    Ok(children)
}

pub fn scan(roots: Vec<PathBuf>) -> Result<Value> {
    let roots = roots
        .into_iter()
        .map(|root| root.canonicalize())
        .collect::<std::io::Result<BTreeSet<_>>>()?;
    let progress = Mutex::new(Progress {
        repos: BTreeSet::new(),
        last_error: None,
        last_emit: Instant::now() - Duration::from_millis(50),
    });
    // Finish each breadth-first level before descending. Bound concurrent Git
    // processes and directory reads, and retain only the current and next levels.
    let workers = thread::available_parallelism().map_or(1, |n| n.get().min(6));
    let mut level: Vec<_> = roots.iter().cloned().collect();
    while !level.is_empty() {
        let visit = |dirs: &[PathBuf]| walk(dirs, &roots, &progress);
        level = thread::scope(|scope| -> Result<_> {
            let mut chunks = level.chunks(level.len().div_ceil(workers));
            let first = chunks.next().unwrap();
            let tasks: Vec<_> = chunks
                .map(|dirs| scope.spawn(move || visit(dirs)))
                .collect();
            let mut next = visit(first)?;
            for task in tasks {
                next.extend(task.join().unwrap()?);
            }
            Ok(next)
        })?;
    }
    let state = progress.into_inner().unwrap();
    if state.repos.is_empty() {
        if let Some(err) = state.last_error {
            bail!("{}", err)
        }
    }
    Ok(json!(state.repos))
}
