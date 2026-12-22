import * as vscode from "vscode";
import { execFile } from "node:child_process";
import { basename, dirname, relative, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { createAI } from "./ai";
import { createFileDiff } from "./fileDiff";
import { runCommitAction } from "./gitActions";
import { committedLines, selectedLines } from "./selection";
import { traceEntry } from "./trace";
import type { Request, Detail, EditorHistory, Repo } from "./types";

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

  const fileDiff = createFileDiff(run, snapshots, getLang);

  let historySequence = 0;
  let pendingHistory: EditorHistory | undefined;
  let deliverHistory: (() => void) | undefined;

  async function openHistory(selection: boolean) {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.uri.scheme !== "file") return;
    const zh = getLang() === "zh";
    const { document } = editor;
    const range = selection
      ? editor.selections.find((s) => !s.isEmpty)
      : undefined;
    if (selection && !range) return;
    if (!vscode.workspace.getWorkspaceFolder(document.uri)) {
      void vscode.window.showInformationMessage(
        zh
          ? "请先在工作区打开文件所在的 Git 仓库。"
          : "Open the file’s Git repository in the workspace first.",
      );
      return;
    }
    const id = ++historySequence;
    pendingHistory = undefined;
    const buffer = range ? document.getText() : "";
    try {
      const target = await run<{
        repo: string;
        path: string;
        revision: string;
        text: string | null;
      } | null>(
        dirname(document.uri.fsPath),
        { method: "editor", name: basename(document.uri.fsPath), selection },
        "#" + ++sequence + " editor",
      );
      if (id !== historySequence) return;
      if (!target) {
        void vscode.window.showInformationMessage(
          zh
            ? "当前提交中没有该文件，无法查看历史记录。"
            : "This file does not exist in the current commit.",
        );
        return;
      }
      const { repo, path, revision, text } = target;
      const history: EditorHistory = { repo, path };
      if (range) {
        const lines = committedLines(text ?? "", buffer, selectedLines(range));
        if (!lines) {
          void vscode.window.showInformationMessage(
            zh
              ? "无法在当前提交中定位选区，请尝试查看文件 Git 历史记录。"
              : "Could not locate the selection in HEAD. Try viewing file history.",
          );
          return;
        }
        history.lines = { ...lines, revision };
      }
      pendingHistory = history;
      await vscode.commands.executeCommand("betterGitGraph.log.focus");
      if (id === historySequence) deliverHistory?.();
    } catch (e) {
      if (id !== historySequence) return;
      pendingHistory = undefined;
      void vscode.window.showErrorMessage(
        e instanceof Error ? e.message : String(e),
      );
    }
  }

  const provider: vscode.WebviewViewProvider = {
    resolveWebviewView(view) {
      const web = view.webview;
      panel = web;
      let allowed = new Set<string>();
      let generation = 0;
      let scanRequest: number | undefined;
      // A cold webview may not have installed its listeners when focus resolves.
      // Wait for its scan and use only repositories verified by that scan.
      deliverHistory = () => {
        if (!pendingHistory || !generation) return;
        if (allowed.has(pendingHistory.repo)) {
          void web.postMessage({ editorHistory: pendingHistory });
          pendingHistory = undefined;
        } else if (scanRequest === undefined) {
          void web.postMessage({ refresh: true });
        }
      };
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
          scanRequest = requestId;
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
                  if (verified) {
                    allowed.add(path);
                    deliverHistory?.();
                  }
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
          if (pendingHistory && !allowed.has(pendingHistory.repo)) {
            pendingHistory = undefined;
            void vscode.window.showInformationMessage(
              getLang() === "zh"
                ? "未扫描到该仓库，请将仓库根目录添加到工作区。"
                : "Repository not found. Add its root to the workspace.",
            );
          }
          deliverHistory?.();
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
          case "compareHistoryFile":
            return fileDiff.history(
              repo,
              req.path,
              req.hash,
              req.target,
              operation,
            );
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
              return fileDiff.detail(
                repo,
                detail,
                req.parent,
                req.index,
                operation,
                req.target,
              );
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
        } finally {
          if (id === scanRequest) scanRequest = undefined;
        }
      });
      view.onDidDispose(() => {
        generation++;
        if (panel === web) {
          panel = undefined;
          deliverHistory = undefined;
        }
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
    vscode.commands.registerCommand("betterGitGraph.fileHistory", () =>
      openHistory(false),
    ),
    vscode.commands.registerCommand("betterGitGraph.selectionHistory", () =>
      openHistory(true),
    ),
    ...(["commit", "head", "local"] as const).map((target) =>
      vscode.commands.registerCommand(
        `betterGitGraph.compareFileWith${target[0].toUpperCase()}${target.slice(1)}`,
        async () => {
          try {
            await fileDiff.editor(target, "#" + ++sequence + " compareFile");
          } catch (e) {
            void vscode.window.showErrorMessage(
              e instanceof Error ? e.message : String(e),
            );
          }
        },
      ),
    ),
    vscode.commands.registerCommand("betterGitGraph.clearAIKey", async () => {
      await ai.clearKey();
      void panel?.postMessage({ aiLabel: ai.current() });
    }),
    vscode.commands.registerCommand("betterGitGraph.open", () =>
      vscode.commands.executeCommand("betterGitGraph.log.focus"),
    ),
  );
}
