import * as vscode from "vscode";
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { randomUUID } from "node:crypto";
import type { CommitAction } from "./types";

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
        timeout: 60000,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) {
          const msg = stderr.trim() || stdout.trim() || err.message;
          return reject(new Error(msg));
        }
        resolve(stdout);
      },
    );
  });
}

function parseRemoteCommitUrl(rawUrl: string, hash: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let host = "";
  let path = "";

  const scpMatch = trimmed.match(/^[^@]+@([^:]+):(.+)$/);
  if (scpMatch) {
    host = scpMatch[1];
    path = scpMatch[2];
  } else {
    try {
      const parsed = new URL(trimmed);
      host = parsed.host;
      path = parsed.pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  }

  path = path.replace(/\.git$/, "").replace(/\/+$/, "");
  if (!host || !path) return null;

  const base = `https://${host}/${path}`;
  const lowerHost = host.toLowerCase();

  if (lowerHost.includes("bitbucket")) {
    return `${base}/commits/${hash}`;
  }
  if (
    lowerHost.includes("gitlab") ||
    lowerHost.includes("git.woa.com") ||
    lowerHost.includes("git.code.oa.com")
  ) {
    return `${base}/-/commit/${hash}`;
  }
  return `${base}/commit/${hash}`;
}

export async function runCommitAction(params: {
  repo: string;
  hash: string;
  action: CommitAction;
  parents?: string[];
  snapshots: Map<string, string>;
}): Promise<{ refresh?: boolean }> {
  const { repo, hash, action, parents = [], snapshots } = params;
  const short = hash.slice(0, 8);

  switch (action) {
    case "copyHash": {
      await vscode.env.clipboard.writeText(hash);
      void vscode.window.setStatusBarMessage(
        `Copied revision ${short}`,
        3000,
      );
      return {};
    }

    case "createPatch": {
      const defaultUri = vscode.Uri.file(join(repo, `${short}.patch`));
      const target = await vscode.window.showSaveDialog({
        defaultUri,
        filters: { "Patch files": ["patch", "diff"] },
        saveLabel: "Create Patch",
      });
      if (!target) return {};
      const patch = await git(repo, ["format-patch", "-1", hash, "--stdout"]);
      await writeFile(target.fsPath, patch, "utf8");
      const open = await vscode.window.showInformationMessage(
        `Patch saved to ${basename(target.fsPath)}`,
        "Open File",
      );
      if (open === "Open File") {
        const doc = await vscode.workspace.openTextDocument(target);
        await vscode.window.showTextDocument(doc);
      }
      return {};
    }

    case "cherryPick": {
      const mode = await vscode.window.showQuickPick(
        [
          {
            label: "Cherry-pick",
            description: `Apply and commit ${short}`,
            noCommit: false,
          },
          {
            label: "Cherry-pick (No Commit)",
            description: `Apply changes from ${short} without committing`,
            noCommit: true,
          },
        ],
        { placeHolder: `Cherry-pick ${short}` },
      );
      if (!mode) return {};
      const args = mode.noCommit
        ? ["cherry-pick", "--no-commit", hash]
        : ["cherry-pick", hash];
      await git(repo, args);
      void vscode.window.showInformationMessage(
        mode.noCommit
          ? `Cherry-picked ${short} (staged without commit).`
          : `Cherry-picked ${short}.`,
      );
      return { refresh: true };
    }

    case "checkout": {
      await git(repo, ["checkout", hash]);
      void vscode.window.showInformationMessage(`Checked out ${short}.`);
      return { refresh: true };
    }

    case "compareWithLocal": {
      const out = await git(repo, ["diff", "--name-status", hash]);
      const entries = out
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.split("\t");
          const status = parts[0];
          const oldPath = parts[1];
          const newPath = parts[2] ?? parts[1];
          return { status, oldPath, newPath };
        });

      if (!entries.length) {
        void vscode.window.showInformationMessage(
          `No differences between ${short} and local working tree.`,
        );
        return {};
      }

      let chosen = entries[0];
      if (entries.length > 1) {
        const pick = await vscode.window.showQuickPick(
          entries.map((entry) => ({
            label: entry.newPath,
            description: entry.status,
            entry,
          })),
          {
            placeHolder: `Compare ${short} with Local (${entries.length} changed files)`,
          },
        );
        if (!pick) return {};
        chosen = pick.entry;
      }

      const leftText = chosen.status.startsWith("A")
        ? ""
        : await git(repo, ["show", `${hash}:${chosen.oldPath}`]).catch(
            () => "",
          );
      const leftUri = vscode.Uri.from({
        scheme: "better-git-graph",
        path: `/${short}/${chosen.oldPath}`,
        query: randomUUID(),
      });
      snapshots.set(leftUri.toString(), leftText);

      let rightUri: vscode.Uri;
      if (chosen.status.startsWith("D")) {
        rightUri = vscode.Uri.from({
          scheme: "better-git-graph",
          path: `/local-deleted/${chosen.newPath}`,
          query: randomUUID(),
        });
        snapshots.set(rightUri.toString(), "");
      } else {
        rightUri = vscode.Uri.file(join(repo, chosen.newPath));
      }

      const title = `${basename(chosen.newPath)} (${short} ↔ Local)`;
      await vscode.commands.executeCommand(
        "vscode.diff",
        leftUri,
        rightUri,
        title,
        { preview: true },
      );
      return {};
    }

    case "interactiveRebase": {
      const target = parents.length > 0 ? `${hash}^` : "--root";
      const terminal = vscode.window.createTerminal({
        name: `Git Rebase (${short})`,
        cwd: repo,
      });
      terminal.show();
      terminal.sendText(`git rebase -i ${target}`);
      return {};
    }

    case "reset": {
      const mode = await vscode.window.showQuickPick(
        [
          {
            label: "Soft",
            description: "Keep all changes staged (--soft)",
            flag: "--soft",
          },
          {
            label: "Mixed",
            description: "Keep changes unstaged in working tree (--mixed)",
            flag: "--mixed",
          },
          {
            label: "Hard",
            description: "Discard all local changes (--hard)",
            flag: "--hard",
          },
        ],
        { placeHolder: `Reset current branch to ${short}` },
      );
      if (!mode) return {};
      if (mode.flag === "--hard") {
        const confirm = await vscode.window.showWarningMessage(
          `Hard reset current branch to ${short}? All uncommitted changes will be permanently lost.`,
          { modal: true },
          "Hard Reset",
        );
        if (confirm !== "Hard Reset") return {};
      }
      await git(repo, ["reset", mode.flag, hash]);
      void vscode.window.showInformationMessage(
        `Reset current branch to ${short} (${mode.label.toLowerCase()}).`,
      );
      return { refresh: true };
    }

    case "revert": {
      const args =
        parents.length > 1
          ? ["revert", "--no-edit", "-m", "1", hash]
          : ["revert", "--no-edit", hash];
      await git(repo, args);
      void vscode.window.showInformationMessage(`Reverted commit ${short}.`);
      return { refresh: true };
    }

    case "newBranch": {
      const name = await vscode.window.showInputBox({
        prompt: `Create new branch at ${short}`,
        placeHolder: "feature/my-branch",
        validateInput: (v) =>
          v.trim() ? null : "Branch name cannot be empty.",
      });
      if (!name?.trim()) return {};
      await git(repo, ["checkout", "-b", name.trim(), hash]);
      void vscode.window.showInformationMessage(
        `Created and checked out branch ${name.trim()} at ${short}.`,
      );
      return { refresh: true };
    }

    case "newTag": {
      const name = await vscode.window.showInputBox({
        prompt: `Create new tag at ${short}`,
        placeHolder: "v1.0.0",
        validateInput: (v) => (v.trim() ? null : "Tag name cannot be empty."),
      });
      if (!name?.trim()) return {};
      const message = await vscode.window.showInputBox({
        prompt: "Optional tag message (leave empty for lightweight tag)",
        placeHolder: "Release notes...",
      });
      if (message === undefined) return {};
      const args = message.trim()
        ? ["tag", "-a", name.trim(), hash, "-m", message.trim()]
        : ["tag", name.trim(), hash];
      await git(repo, args);
      void vscode.window.showInformationMessage(
        `Created tag ${name.trim()} at ${short}.`,
      );
      return { refresh: true };
    }

    case "openRemote": {
      let remoteUrl = "";
      try {
        remoteUrl = await git(repo, ["remote", "get-url", "origin"]);
      } catch {
        const remotes = (await git(repo, ["remote"]))
          .split(/\r?\n/)
          .map((r) => r.trim())
          .filter(Boolean);
        if (!remotes.length) {
          throw new Error("No Git remote configured for this repository.");
        }
        remoteUrl = await git(repo, ["remote", "get-url", remotes[0]]);
      }
      const url = parseRemoteCommitUrl(remoteUrl, hash);
      if (!url) {
        throw new Error(`Unsupported remote URL: ${remoteUrl.trim()}`);
      }
      await vscode.env.openExternal(vscode.Uri.parse(url));
      return {};
    }
  }
}
