import * as vscode from "vscode";
import { randomUUID } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import type { CompareTarget, Detail, History } from "./types";

type Run = <T>(
  repo: string,
  request: { method: string; [key: string]: unknown },
  operation: string,
) => Promise<T>;
type Version = { hash: string; path: string; exists: boolean };
type Side = { path: string; label: string; hash?: string; uri?: vscode.Uri };

function revision(
  { path, hash, exists }: Version,
  label = hash.slice(0, 8),
): Side {
  return { path, label, hash: exists ? hash : undefined };
}

export function createFileDiff(
  run: Run,
  snapshots: Map<string, string>,
  getLang: () => "zh" | "en",
) {
  const tr = (zh: string, en: string) => (getLang() === "zh" ? zh : en);

  async function open(
    repo: string,
    left: Side,
    right: Side,
    operation: string,
  ) {
    async function load(side: Side) {
      if (side.uri) return { uri: side.uri };
      const text = side.hash
        ? await run<string>(
            repo,
            { method: "blob", hash: side.hash, path: side.path },
            operation,
          )
        : "";
      const uri = vscode.Uri.from({
        scheme: "better-git-graph",
        path: `/${side.hash?.slice(0, 8) ?? "empty"}/${side.path}`,
        query: randomUUID(),
      });
      return { uri, text };
    }
    const sides = await Promise.all([load(left), load(right)]);
    for (const { uri, text } of sides) {
      if (text !== undefined) snapshots.set(uri.toString(), text);
    }
    try {
      await vscode.commands.executeCommand(
        "vscode.diff",
        sides[0].uri,
        sides[1].uri,
        `${basename(right.path)} (${left.label} ↔ ${right.label})`,
        { preview: true },
      );
    } catch (error) {
      for (const { uri } of sides) snapshots.delete(uri.toString());
      throw error;
    }
  }

  function version(
    repo: string,
    path: string,
    from: string,
    to: string,
    operation: string,
  ) {
    return run<Version>(repo, { method: "version", path, from, to }, operation);
  }

  async function pickCommit(repo: string, path: string, operation: string) {
    const { rows } = await run<History>(
      repo,
      {
        method: "log",
        filters: {
          path,
          branch: "",
          author: "",
          query: "",
          days: 0,
          fileHistory: {},
        },
        limit: 300,
      },
      operation,
    );
    const choice = await vscode.window.showQuickPick(
      [
        {
          label: tr("$(edit) 输入提交哈希…", "$(edit) Enter commit hash…"),
          hash: "",
        },
        ...rows.map(({ hash, subject, author, date }) => ({
          label: subject || hash.slice(0, 8),
          description: `${hash.slice(0, 8)} · ${author} · ${date.slice(0, 10)}`,
          hash,
        })),
      ],
      {
        title: path,
        placeHolder: tr("选择要对比的提交", "Select a commit to compare"),
        matchOnDescription: true,
      },
    );
    if (!choice) return;
    if (choice.hash) return choice.hash;
    const input = await vscode.window.showInputBox({
      title: path,
      prompt: tr(
        "输入完整或缩写的提交哈希",
        "Enter a full or abbreviated commit hash",
      ),
      validateInput: (value) =>
        /^[a-f0-9]{4,64}$/i.test(value.trim())
          ? undefined
          : tr(
              "请输入至少 4 位十六进制提交哈希",
              "Enter at least four hexadecimal digits",
            ),
    });
    return input?.trim();
  }

  async function localFile(repo: string, path: string): Promise<Side> {
    const file = join(repo, path);
    const uri = vscode.Uri.file(file);
    const label = tr("本地文件", "Local");
    try {
      const rel = relative(repo, await realpath(file));
      if (
        isAbsolute(rel) ||
        rel === ".." ||
        rel.startsWith(`..${sep}`) ||
        !(await stat(file)).isFile()
      )
        throw Error(
          tr(
            "无法对比该工作区文件。",
            "Cannot compare this working tree file.",
          ),
        );
      return { path, uri, label };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return { path, label: tr("本地已删除", "Deleted locally") };
    }
  }

  async function compare(
    repo: string,
    source: Version,
    target: CompareTarget,
    operation: string,
    headPath = source.path,
  ) {
    const head = await version(repo, headPath, source.hash, "HEAD", operation);
    let right: Side;
    if (target === "local") {
      right = await localFile(repo, head.path);
    } else if (target === "head") {
      right = revision(head, `HEAD · ${head.hash.slice(0, 8)}`);
    } else {
      const selected = await pickCommit(repo, head.path, operation);
      if (!selected) return;
      const anchor = head.exists ? head : source;
      right = revision(
        await version(repo, anchor.path, anchor.hash, selected, operation),
      );
    }
    if (!source.exists && !right.uri && !right.hash) {
      void vscode.window.showInformationMessage(
        tr("两个版本中均不存在该文件。", "The file is absent on both sides."),
      );
      return;
    }
    return open(repo, revision(source), right, operation);
  }

  async function editor(target: CompareTarget, operation: string) {
    const uri = vscode.window.activeTextEditor?.document.uri;
    if (!uri || uri.scheme !== "file") return;
    const dir = dirname(uri.fsPath);
    if (target === "local") {
      const [other] =
        (await vscode.window.showOpenDialog({
          defaultUri: vscode.Uri.file(dir),
          canSelectMany: false,
          canSelectFolders: false,
          canSelectFiles: true,
          openLabel: tr("对比文件", "Compare Files"),
        })) ?? [];
      if (!other) return;
      return vscode.commands.executeCommand(
        "vscode.diff",
        other,
        uri,
        `${basename(other.fsPath)} ↔ ${basename(uri.fsPath)}`,
        { preview: true },
      );
    }
    const file = await run<{
      repo: string;
      path: string;
      revision: string;
    } | null>(
      dir,
      { method: "editor", name: basename(uri.fsPath), selection: false },
      operation,
    );
    if (!file)
      throw Error(
        tr("当前提交中没有该文件。", "This file does not exist in HEAD."),
      );
    const { repo, path, revision: hash } = file;
    let left = revision(
      { hash, path, exists: true },
      `HEAD · ${hash.slice(0, 8)}`,
    );
    if (target === "commit") {
      const selected = await pickCommit(repo, path, operation);
      if (!selected) return;
      left = revision(await version(repo, path, hash, selected, operation));
    }
    // Use the live editor URI so the diff includes unsaved changes.
    return open(
      repo,
      left,
      { uri, path, label: tr("本地文件", "Local") },
      operation,
    );
  }

  function detail(
    repo: string,
    data: Detail,
    parent: number,
    index: number,
    operation: string,
    target?: CompareTarget,
  ) {
    const file = data.files[index];
    if (!file) throw Error("No file at this position.");
    const source = {
      hash: data.hash,
      path: file.path,
      exists: file.status !== "D",
    };
    if (target) return compare(repo, source, target, operation);
    const base = data.parents[parent];
    return open(
      repo,
      {
        path: file.before,
        hash: file.status === "A" ? undefined : base,
        label: base?.slice(0, 8) ?? "empty",
      },
      revision(source),
      operation,
    );
  }

  async function history(
    repo: string,
    path: string,
    hash: string,
    target: CompareTarget,
    operation: string,
  ) {
    const source = await version(repo, path, "HEAD", hash, operation);
    if (!source.exists)
      throw Error(
        tr(
          "该提交中找不到此文件，请从提交详情选择文件。",
          "File not found at this commit. Select it in Commit Details.",
        ),
      );
    return compare(repo, source, target, operation, path);
  }

  return { editor, detail, history };
}
