import * as vscode from "vscode";
import { execFile } from "node:child_process";
import { basename, relative, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { createAI } from "./ai";
import { runCommitAction } from "./gitActions";
import { traceEntry } from "./trace";
import type { Request, Detail, Repo } from "./types";

export function activate(ctx: vscode.ExtensionContext) {
  const ai = createAI(ctx);
  let panel: vscode.Webview | undefined;
  let sequence = 0;
  function getLang(): "zh" | "en" {
    const raw = vscode.workspace
      .getConfiguration("betterGitGraph")
      .get<string>("language", "auto");
    if (raw === "zh" || raw === "en") return raw;
    return vscode.env.language.toLowerCase().startsWith("zh") ? "zh" : "en";
  }
  async function openSettings() {
    await vscode.commands.executeCommand(
      "workbench.action.openSettings",
      "@ext:Saraph1nes.better-git-graph",
    );
  }
  const output = vscode.window.createOutputChannel("Better Git Graph", {
    log: true,
  });
  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    10000,
  );
  statusBar.command = "betterGitGraph.open";
  statusBar.name = "Better Git Graph";
  function refreshStatusBar() {
    statusBar.text = "$(type-hierarchy) Git Graph";
    statusBar.tooltip =
      getLang() === "zh" ? "打开 Better Git Graph" : "Open Better Git Graph";
    statusBar.show();
  }
  refreshStatusBar();
  const exe = ctx.asAbsolutePath(
    process.platform === "win32"
      ? "dist/better-git-graph.exe"
      : "dist/better-git-graph",
  );
  const assets = vscode.Uri.joinPath(ctx.extensionUri, "dist", "web");
  const snapshots = new Map<string, string>();
  const active = new Set<ReturnType<typeof execFile>>();

  function run<T>(
    cwd: string,
    request: { method: string; [key: string]: unknown },
    operation: string,
    onScan?: (event: {
      name: string;
      path: string;
      found: number;
      verified: boolean;
    }) => void,
  ): Promise<T> {
    const tracePrefix = "BGG_TRACE ";
    const scanPrefix = "BGG_SCAN ";
    return new Promise((resolve, reject) => {
      const child = execFile(
        exe,
        [],
        {
          cwd,
          env: { ...process.env, BETTER_GIT_GRAPH_TRACE: "1" },
          encoding: "utf8",
          maxBuffer: 32 * 1024 * 1024,
          timeout: request.method === "scan" ? 180000 : 60000,
          windowsHide: true,
        },
        (err, out, stderr) => {
          active.delete(child);
          if (err) {
            const message = stderr
              .split(/\r?\n/)
              .filter(
                (line) =>
                  !line.startsWith(tracePrefix) && !line.startsWith(scanPrefix),
              )
              .join("\n")
              .trim();
            return reject(
              new Error(message || "Git request failed or timed out."),
            );
          }
          try {
            resolve(JSON.parse(out));
          } catch (e) {
            reject(e);
          }
        },
      );
      active.add(child);
      if (child.stderr)
        createInterface({ input: child.stderr }).on("line", (line) => {
          if (line.startsWith(scanPrefix)) {
            try {
              onScan?.(JSON.parse(line.slice(scanPrefix.length)));
            } catch {
              /* ignore malformed progress */
            }
            return;
          }
          if (!line.startsWith(tracePrefix)) return;
          const entry = traceEntry(
            line.slice(tracePrefix.length),
            operation,
            cwd,
          );
          if (!entry) return;
          output.info(
            `[${entry.operation}] [${entry.repo}] ${entry.fullCommand}  (${entry.duration} ms, exit ${entry.exit ?? "unavailable"})`,
          );
          void panel?.postMessage({ gitEntry: entry });
        });
      child.stdin?.on("error", reject);
      child.stdin?.end(JSON.stringify(request));
    });
  }

  async function diff(
    repo: string,
    detail: Detail,
    parent: number,
    index: number,
    operation: string,
  ) {
    const file = detail.files[index];
    if (!file) throw Error("No file at this position.");
    const base = detail.parents[parent];
    async function snapshot(hash: string | undefined, path: string) {
      const text = hash
        ? await run<string>(repo, { method: "blob", hash, path }, operation)
        : "";
      const uri = vscode.Uri.from({
        scheme: "better-git-graph",
        path: "/" + (hash?.slice(0, 8) || "empty") + "/" + path,
        query: randomUUID(),
      });
      return { uri, text };
    }
    const sides = await Promise.all([
      snapshot(file.status === "A" ? undefined : base, file.before),
      snapshot(file.status === "D" ? undefined : detail.hash, file.path),
    ]);
    for (const side of sides) snapshots.set(side.uri.toString(), side.text);
    const title =
      basename(file.path) +
      " (" +
      (base?.slice(0, 8) || "empty") +
      " ↔ " +
      detail.hash.slice(0, 8) +
      ")";
    try {
      await vscode.commands.executeCommand(
        "vscode.diff",
        sides[0].uri,
        sides[1].uri,
        title,
        { preview: true },
      );
    } catch (e) {
      for (const side of sides) snapshots.delete(side.uri.toString());
      throw e;
    }
  }

  const provider: vscode.WebviewViewProvider = {
    resolveWebviewView(view) {
      const web = view.webview;
      panel = web;
      let allowed = new Set<string>();
      let generation = 0;
      async function dispatch(req: Request, requestId: number) {
        if (req.method === "openSettings") return openSettings();
        if (req.method === "aiLabel") return ai.current();
        if (req.method === "getLang") return getLang();
        const operation = "#" + ++sequence + " " + req.method;
        if (req.method === "output") {
          output.show(true);
          return;
        }
        if (req.method === "scan") {
          const id = ++generation;
          const folders = vscode.workspace.workspaceFolders ?? [];
          const roots = folders.map((f) => f.uri.fsPath);
          function describe(path: string): Repo {
            const folder = folders.find(
              (f) =>
                path === f.uri.fsPath || path.startsWith(f.uri.fsPath + sep),
            );
            const rel = folder
              ? relative(folder.uri.fsPath, path).split(sep).join("/")
              : path;
            return {
              id: path,
              label: folder
                ? roots.length === 1 && rel
                  ? rel
                  : [folder.name, rel].filter(Boolean).join("/")
                : path,
            };
          }
          const paths = roots.length
            ? await run<string[]>(
                roots[0],
                { method: "scan", roots },
                operation,
                ({ name, path, found, verified }) => {
                  if (generation !== id) return;
                  // Ordinary progress paths are not necessarily repositories.
                  if (verified) allowed.add(path);
                  void web.postMessage({
                    id: requestId,
                    scanProgress: {
                      name,
                      found,
                      repo: verified ? describe(path) : undefined,
                    },
                  });
                },
              )
            : [];
          if (generation !== id) throw Error("Workspace changed");
          allowed = new Set(paths);
          return paths.map(describe);
        }
        if (!("repo" in req) || !allowed.has(req.repo))
          throw Error("Refresh the repository list.");
        const { repo } = req;
        switch (req.method) {
          case "info":
          case "log":
          case "detail":
            return run(repo, req, operation);
          case "diff":
          case "explain": {
            const detail = await run<Detail>(
              repo,
              {
                method: "detail",
                hash: req.hash,
                parent: req.parent,
              },
              operation,
            );
            if (req.method === "diff")
              return diff(repo, detail, req.parent, req.index, operation);
            return ai.explain(detail, {
              confirmed: req.confirmed,
              remember: req.remember,
            });
          }
          case "commitAction": {
            const res = await runCommitAction({
              repo,
              hash: req.hash,
              action: req.action,
              parents: req.parents,
              snapshots,
            });
            if (res.refresh) void web.postMessage({ refresh: true });
            return res;
          }
          default:
            throw Error("Unknown request");
        }
      }
      const onFolders = vscode.workspace.onDidChangeWorkspaceFolders(() => {
        generation++;
        allowed.clear();
        void web.postMessage({ refresh: true });
      });
      const onConfig = vscode.workspace.onDidChangeConfiguration((e) => {
        if (!e.affectsConfiguration("betterGitGraph")) return;
        void web.postMessage({ aiLabel: ai.current(), lang: getLang() });
      });
      const onMessage = web.onDidReceiveMessage(async ({ id, request }) => {
        try {
          const result = await dispatch(request, id);
          if (request.method === "explain")
            void web.postMessage({ aiLabel: ai.current() });
          await web.postMessage({ id, result });
        } catch (e) {
          void web.postMessage({
            id,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      });
      view.onDidDispose(() => {
        generation++;
        if (panel === web) panel = undefined;
        onFolders.dispose();
        onConfig.dispose();
        onMessage.dispose();
      });
      web.options = { enableScripts: true, localResourceRoots: [assets] };
      const uri = (name: string) =>
        web.asWebviewUri(vscode.Uri.joinPath(assets, name));
      const nonce = randomUUID().replaceAll("-", "");
      web.html = `<!doctype html><html lang="en"><head>
      <meta charset="UTF-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${web.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="${uri("app.css")}">
      </head><body><div id="root"></div><script nonce="${nonce}" type="module" src="${uri("app.js")}"></script></body></html>`;
    },
  };
  ctx.subscriptions.push(
    output,
    statusBar,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("betterGitGraph.language")) {
        refreshStatusBar();
      }
    }),
    {
      dispose() {
        for (const child of active) child.kill();
      },
    },
    vscode.workspace.registerTextDocumentContentProvider("better-git-graph", {
      provideTextDocumentContent(uri) {
        return snapshots.get(uri.toString());
      },
    }),
    vscode.workspace.onDidCloseTextDocument((doc) =>
      snapshots.delete(doc.uri.toString()),
    ),
    vscode.window.registerWebviewViewProvider("betterGitGraph.log", provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand("betterGitGraph.configureAI", openSettings),
    vscode.commands.registerCommand("betterGitGraph.clearAIKey", async () => {
      await ai.clearKey();
      void panel?.postMessage({ aiLabel: ai.current() });
    }),
    vscode.commands.registerCommand("betterGitGraph.open", () =>
      vscode.commands.executeCommand("betterGitGraph.log.focus"),
    ),
  );
}
