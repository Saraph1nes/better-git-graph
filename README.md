# Better Git Graph

[中文](#中文) · [Build a VSIX](#build-a-vsix) · [MIT](LICENSE)

Explore Git history in the bottom panel of VS Code. Follow a branch to a merge, choose a parent, and open a file diff without losing your place in the graph. Inspired by the Git Log in JetBrains IDEs.

[Website](https://saraph1nes.github.io/better-git-graph/)

![Better Git Graph in VS Code with a sample repository, a merge and a changed-file tree](docs/panel.png)

## Try the MVP

1. Install a VSIX built for the machine running the extension. Use **Extensions: Install from VSIX...** in the Command Palette.
2. Open a trusted folder containing a Git repository. Git must be on your PATH. Use VS Code 1.95 or later.
3. Run **Better Git Graph: Open Git Log**. Use the repository picker immediately after the search field to switch between the parent, nested repositories and initialized submodules.
4. Select a commit with a click or the arrow keys. For a merge, choose **Compare with** to change parents. Click a file to open the native diff editor.

Right-click in the editor and choose **Better Git Graph → View File Git History** to follow a file across renames. Select text to enable **View Selection Git History**. The bar above the filters shows the active history mode, path and selected lines. Clear the line range to see the whole file, or choose **Back to repository** to restore your previous filters and position.

The **Better Git Graph** editor menu also compares the open file, including unsaved changes, with a commit, HEAD or another local file. Right-click a commit in file or selection history, or a file in **Commit Details**, to compare that revision with a commit, HEAD or the working tree copy. Choose from the most recent 300 file commits or enter a full or abbreviated commit hash.

The panel searches commit messages and unambiguous hash prefixes of at least four characters. Combine branch, author email, time and repository-relative path filters. Click the current branch to toggle its filter. Drag the dividers to resize the panes. Each repository keeps its own filters, selection and scroll position while you switch. Use **Refresh** to rescan after a fetch or a checkout.

Open any filter dropdown or the merge parent picker and type to narrow the list. Use ↑ and ↓ to move, Enter to select, or Esc to cancel. Typing in a picker does not run a Git query.

## Explain with AI

Click the model button next to **Explain with AI**, or run **Better Git Graph: Configure AI**. Choose VS Code, OpenAI, Anthropic Claude, Google Gemini, DeepSeek or an OpenAI-compatible endpoint. Check the model ID against your account, then enter the API key in the masked VS Code prompt. The model and destination are shown before each send.

- For a compatible gateway enter its API base URL, including the version path if needed. For example, use `http://127.0.0.1:11434/v1` for a local OpenAI-compatible server. The extension appends `/chat/completions`. HTTPS is required outside loopback.
- Provider settings are local to the extension. Keys are stored in VS Code SecretStorage and never passed to the webview. Leave the key blank to reuse a saved key for the same endpoint or access a compatible server without authentication.
- Use **Better Git Graph: Delete API Key** to remove a saved key and its provider profile. Changing the custom endpoint replaces its previous profile.

## Git command log

Open **Better Git Graph Logs** beside **Git Log** to see the last 300 Git invocations in this panel, newest first. Match an operation number across commands to follow a single action such as opening a diff. Each entry shows the repository, time, arguments, duration and exit code. Hover to see global Git options or choose **Output** to view the full commands in VS Code. **Clear** resets only the panel buffer.

![Git commands captured while refreshing a sample workspace](docs/logs.png)

Search terms and author filters are masked. The log excludes command output, prompts, API keys and file contents. Repository names, branch names, revisions and paths may be visible. Review logs before sharing.

## Build a VSIX

Use Node.js 22.12 or later, npm, stable Rust with Cargo, and Git. Build on the target platform. The MVP has been exercised on Apple Silicon macOS.

```sh
git clone https://github.com/Saraph1nes/better-git-graph.git
cd better-git-graph
npm ci
npm run package
```

The package is written to the project root, for example `better-git-graph-darwin-arm64.vsix`. For development, run `npm run build` and press **F5** in VS Code. Rebuild and restart the extension host after changes.

The release workflow builds both macOS packages on one Intel Mac. To package for Apple Silicon from an Intel Mac, use the Rust toolchain managed by rustup. The VSIX target follows the architecture of the compiled Rust binary.

```sh
export PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$PATH"
rustup target add aarch64-apple-darwin
CARGO_BUILD_TARGET=aarch64-apple-darwin npm run package
```

`npm run typecheck` checks the TypeScript interfaces. After building, `node tests/smoke.mjs` creates temporary repositories and checks discovery, search, merge parents, renames, deletions and snapshots.

Run `node --experimental-strip-types tests/ai-logs.mjs` after building to exercise mocked API adapters and real Git traces without a provider account.

## How it works

- The TypeScript extension launches the Rust executable for each request and exchanges JSON over standard input and output. Only discovered repositories can be selected in the webview.
- Rust invokes the local Git CLI with argument arrays, parses history and file changes, and assigns lanes to the visible commit graph.
- React renders only the visible rows and a small margin. The VS Code diff editor receives read-only snapshots from Git, including the old path for a renamed file.

## Scope and privacy

This is a read-only history browser. Switching repositories does not check out a branch. It does not stage, commit, fetch or push changes.

- The scanner walks workspace folders without following directory symlinks. It skips Git internals and common dependency, build and cache directories such as `node_modules`, `target` and `dist`. A repository inside a skipped directory can be opened as a separate workspace folder.
- The first page contains up to 300 commits. Load more up to 10,000 per view or narrow the search. A filtered graph omits connections to hidden parents.
- File comparison is for UTF-8 text up to 5 MiB per side. Binary previews are unavailable.
- **Explain with AI** is optional. Only after confirmation, the chosen provider receives up to 4,000 characters of the commit message and up to 100 file paths with statuses. These may be sensitive. File contents are excluded, so the explanation can only infer intent.

## 中文

Better Git Graph 把提交历史、分支图和文件变更放在 VS Code 底部面板。当前版本是只读 MVP，已在 Apple Silicon Mac 上验证。

[介绍页](https://saraph1nes.github.io/better-git-graph/)

打开命令面板，执行 **Extensions: Install from VSIX...** 安装对应平台的扩展包。在受信任的 Git 工作区执行 **Better Git Graph: Open Git Log** 即可打开面板。需要 VS Code 1.95 或更高版本，并确保能在命令行运行 Git。

- 搜索框右侧的下拉菜单会列出父仓库、嵌套的独立仓库和已初始化的子模块。切换时保留每个仓库的筛选条件、选中提交和滚动位置，不会切换分支或修改文件。
- 在编辑器中右键选择 **Better Git Graph → 查看文件 Git 历史记录**，可追踪重命名前的提交。选中文字后还可选择 **查看选区 Git 历史记录**，按行追踪变更。扩展会尝试把本地编辑后的选区映射到当前提交；纯新增的行还没有提交历史。筛选栏上方会显示当前历史类型、文件路径和选区行号。点击行号旁的 × 可查看整个文件，点击 **返回仓库历史** 可恢复之前的筛选和位置。
- 在编辑器的 **Better Git Graph** 菜单中，可将当前文件（含未保存修改）与指定提交、HEAD 或另一个本地文件对比。在文件或选区历史中右键提交，或在 **提交详情** 中右键文件，可将该提交的文件版本与指定提交、HEAD 或工作区中的同一文件对比。可从最近 300 条文件提交中选择，也可输入完整或缩写的提交哈希。
- 可以用提交说明、哈希前缀、分支、作者邮箱、时间和相对路径筛选。拉取代码或新增仓库后，点击刷新按钮重新扫描。
- 点击下拉菜单即可输入关键词搜索仓库、分支、作者邮箱、时间范围或合并父版本。用 ↑ ↓ 移动，Enter 选中，Esc 取消。
- 点击提交查看文件树，点击文件打开原生差异编辑器。合并提交支持选择要对比的父提交。单侧文件限 5 MiB，暂不提供二进制预览。
- 点击 **Explain with AI** 旁的模型按钮，或运行 **Better Git Graph: Configure AI**。可选择 VS Code、OpenAI、Claude、Gemini、DeepSeek 或 OpenAI 兼容接口。确认模型 ID 后，在密码框中输入 API Key。自定义地址需包含版本路径，例如 `https://example.com/v1`。
- 密钥保存在 VS Code SecretStorage，可用 **Better Git Graph: Delete API Key** 删除。每次确认后才发送提交说明和变更路径等元数据，不发送文件内容。
- 点击 **Better Git Graph Logs**，可按操作编号查看最近 300 条 Git 命令、仓库、时间、耗时和退出码。点击 **Output** 查看带全局选项的完整命令。**Clear** 只清空面板。日志隐藏搜索词和作者筛选值，分享前请留意路径和分支名。

[Report an issue / 反馈问题](https://github.com/Saraph1nes/better-git-graph/issues/new)
