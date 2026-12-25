// Run with node tests/smoke.mjs after npm run build.
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  realpathSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import assert from "node:assert/strict";

const dir = realpathSync(
  mkdtempSync(join(tmpdir(), "better-git-graph-fixture-")),
);
const repo = join(dir, "workspace");
const nested = join(repo, "apps", "web");
const engine = resolve(
  "dist",
  process.platform === "win32" ? "better-git-graph.exe" : "better-git-graph",
);
function git(cwd, ...args) {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=Alex",
      "-c",
      "user.email=alex@example.org",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ],
    { cwd, encoding: "utf8" },
  ).trim();
}
function read(method, params = {}, cwd = repo) {
  return JSON.parse(
    execFileSync(engine, [], {
      cwd,
      input: JSON.stringify({ method, ...params }),
      encoding: "utf8",
    }),
  );
}
function init(cwd) {
  mkdirSync(cwd, { recursive: true });
  git(cwd, "init", "-qb", "main");
}
function commit(file, content, message, cwd = repo) {
  writeFileSync(join(cwd, file), content);
  git(cwd, "add", "--", file);
  git(cwd, "commit", "-qm", message);
  return git(cwd, "rev-parse", "HEAD");
}
try {
  init(repo);
  const filters = { query: "", path: "", author: "", branch: "", days: 0 };
  const log = (patch = {}) =>
    read("log", { filters: { ...filters, ...patch }, limit: 100 });
  assert.equal(log().rows.length, 0);
  const root = commit("README.md", "# Map\n", "Start the map");
  const rootDetail = read("detail", { hash: root, parent: 0 });
  assert.equal(rootDetail.files[0].status, "A");
  assert.deepEqual(rootDetail.branches, ["HEAD", "main"]);
  for (const subject of [
    "Add a route planner",
    "Record the active station",
    "Save recent journeys",
    "Show station names on hover",
    "Cache timetable responses",
    "Add keyboard navigation",
    "Refine the compact layout",
    "Document search shortcuts",
  ])
    commit("README.md", "# Map\n" + subject, subject);
  git(repo, "switch", "-qc", "feature/search");
  mkdirSync(join(repo, "src", "search"), { recursive: true });
  const path = "src/search/find route.ts";
  const first = commit(
    path,
    "export const limit = 5;\n",
    "Search routes by name",
  );
  const second = commit(
    path,
    "export const limit = 10;\n",
    "Increase the result limit",
  );
  git(repo, "switch", "-q", "main");
  commit("LICENSE", "MIT\n", "Add a license");
  git(repo, "merge", "--no-ff", "-qm", "Merge route search", "feature/search");
  const merge = git(repo, "rev-parse", "HEAD");
  const mergeDetail = read("detail", { hash: merge, parent: 0 });
  assert.match(mergeDetail.refs, /HEAD -> main/);
  assert.deepEqual(mergeDetail.branches, ["HEAD", "main"]);
  assert.deepEqual(read("detail", { hash: first, parent: 0 }).branches, [
    "feature/search",
    "main",
  ]);
  const newPath = "src/search/routes.ts";
  git(repo, "mv", path, newPath);
  git(repo, "commit", "-qm", "Rename the route lookup module");
  const rename = git(repo, "rev-parse", "HEAD");
  assert.deepEqual(read("detail", { hash: rename, parent: 0 }).files[0], {
    path: newPath,
    before: path,
    status: "R",
  });
  git(repo, "rm", "-q", "LICENSE");
  git(repo, "commit", "-qm", "Remove obsolete license");
  assert.equal(
    read("detail", { hash: git(repo, "rev-parse", "HEAD"), parent: 0 }).files[0]
      .status,
    "D",
  );
  commit(newPath, "export const limit = 20;\n", "Show more matching routes");
  assert.equal(read("detail", { hash: merge, parent: 0 }).files[0].path, path);
  assert.equal(
    read("detail", { hash: merge, parent: 1 }).files[0].path,
    "LICENSE",
  );
  assert.equal(
    read("blob", { hash: second, path }),
    "export const limit = 10;\n",
  );
  assert.equal(log({ query: first.slice(0, 8) }).rows[0].hash, first);
  assert.equal(log({ query: "INCREASE" }).rows[0].hash, second);
  assert.equal(
    log({
      branch: "refs/heads/feature/search",
      days: 1,
      author: "alex@example.org",
      path: "src/",
    }).rows.length,
    2,
  );
  const history = log();
  assert.equal(
    history.graph[history.rows.findIndex((r) => r.hash === merge)].edges.length,
    2,
  );
  init(nested);
  commit("README.md", "# Web", "Set up web client", nested);
  const original = commit("source.ts", "one\ntwo\n", "Initial lines", nested);
  mkdirSync(join(nested, "src"));
  const renamed = "src/a [test].ts";
  git(nested, "mv", "source.ts", renamed);
  git(nested, "commit", "-qm", "Move file");
  const moved = git(nested, "rev-parse", "HEAD");
  const updated = commit(renamed, "one\nupdated\n", "Edit second line", nested);
  const latest = commit(renamed, "first\nupdated\n", "Edit first line", nested);
  const editor = read(
    "editor",
    { name: basename(renamed), selection: true },
    join(nested, dirname(renamed)),
  );
  assert.deepEqual(editor, {
    repo: nested,
    path: renamed,
    revision: latest,
    text: "first\nupdated\n",
  });
  assert.equal(
    read("editor", { name: "untracked", selection: false }, nested),
    null,
  );
  const fileLog = (fileHistory, query = "", limit = 100) =>
    read(
      "log",
      { filters: { ...filters, path: renamed, fileHistory, query }, limit },
      nested,
    );
  const selection = { lines: { start: 2, end: 2, revision: latest } };
  assert.deepEqual(
    fileLog({}).rows.map((r) => r.hash),
    [latest, updated, moved, original],
  );
  assert.deepEqual(
    fileLog(selection).rows.map((r) => r.hash),
    [updated, original],
  );
  assert.equal(fileLog(selection, "", 1).more, true);
  assert.equal(fileLog(selection, "second").rows[0].hash, updated);
  assert.equal(fileLog(selection, original.slice(0, 8)).rows[0].hash, original);
  assert.equal(fileLog(selection, latest.slice(0, 8)).rows.length, 0);
  const version = (from, to, file = renamed) =>
    read("version", { from, to, path: file }, nested);
  assert.deepEqual(version(moved, "HEAD"), {
    hash: latest,
    path: renamed,
    exists: true,
  });
  assert.deepEqual(version(latest, updated.slice(0, 8)), {
    hash: updated,
    path: renamed,
    exists: true,
  });
  assert.deepEqual(version(moved, original), {
    hash: original,
    path: "source.ts",
    exists: true,
  });
  assert.equal(version(latest, original).path, "source.ts");
  assert.deepEqual(version(original, moved, "source.ts"), {
    hash: moved,
    path: renamed,
    exists: true,
  });
  const beforeCreation = git(nested, "rev-parse", `${original}^`);
  assert.equal(version(latest, beforeCreation).exists, false);
  const invalid = spawnSync(engine, [], {
    cwd: nested,
    input: JSON.stringify({
      method: "version",
      from: latest,
      to: "--all",
      path: renamed,
    }),
  });
  assert.notEqual(invalid.status, 0);
  const shared = join(dir, "shared");
  init(shared);
  commit("shared.md", "Shared", "Shared module", shared);
  git(
    repo,
    "-c",
    "protocol.file.allow=always",
    "submodule",
    "add",
    "-q",
    shared,
    "vendor/shared",
  );
  git(repo, "commit", "-qm", "Link the shared library");
  const link = git(repo, "rev-parse", "HEAD");
  assert.equal(
    read("blob", { hash: link, path: "vendor/shared" }),
    "Subproject commit " + git(shared, "rev-parse", "HEAD") + "\n",
  );
  assert.deepEqual(read("scan", { roots: [repo] }), [
    repo,
    nested,
    join(repo, "vendor", "shared"),
  ]);
  const worktree = join(nested, "linked");
  git(nested, "worktree", "add", "-q", "--detach", worktree);
  const skipped = join(repo, "node_modules", "dep");
  init(skipped);
  if (process.platform !== "win32")
    symlinkSync(repo, join(nested, "loop"), "dir");
  mkdirSync(join(repo, "broken"));
  writeFileSync(join(repo, "broken", ".git"), "gitdir: missing\n");
  const scan = spawnSync(engine, [], {
    cwd: repo,
    input: JSON.stringify({ method: "scan", roots: [repo, repo, nested] }),
    encoding: "utf8",
    env: { ...process.env, BETTER_GIT_GRAPH_TRACE: "1" },
  });
  assert.equal(scan.status, 0, scan.stderr);
  const expected = [repo, nested, worktree, join(repo, "vendor", "shared")];
  assert.deepEqual(JSON.parse(scan.stdout), expected);
  const lines = scan.stderr.split("\n");
  const verified = lines
    .filter((line) => line.startsWith("BGG_SCAN "))
    .map((line) => JSON.parse(line.slice("BGG_SCAN ".length)))
    .filter((event) => event.verified);
  assert.deepEqual(
    verified.map((event) => event.found),
    [1, 2, 3, 4],
  );
  assert.deepEqual(verified.map((event) => event.path).sort(), expected);
  // One Git probe per candidate, including the invalid gitfile.
  assert.equal(lines.filter((line) => line.startsWith("BGG_TRACE ")).length, 5);
  assert.deepEqual(read("scan", { roots: [repo, skipped] }), [
    repo,
    nested,
    worktree,
    skipped,
    join(repo, "vendor", "shared"),
  ]);
  assert.equal(read("info", {}, nested).current, "main");
  console.log("Smoke checks passed");
  if (process.env.KEEP_FIXTURE) console.log(repo);
} finally {
  if (!process.env.KEEP_FIXTURE) rmSync(dir, { recursive: true, force: true });
}
