# Better Git Graph

[中文](#中文) · [Build a VSIX](#build-a-vsix) · [MIT](LICENSE)

Explore Git history in the bottom panel of VS Code. Follow a branch to a merge, choose a parent, and open a file diff without losing your place in the graph. Inspired by the Git Log in JetBrains IDEs.

![Better Git Graph in VS Code with a sample repository, a merge and a changed-file tree](docs/panel.png)

## Try the MVP

1. Install a VSIX built for the machine running the extension. Use **Extensions: Install from VSIX...** in the Command Palette.
2. Open a trusted folder containing a Git repository. Git must be on your PATH. Use VS Code 1.95 or later.
3. Run **Better Git Graph: Open Git Log**. Use the repository picker immediately after the search field to switch between the parent, nested repositories and initialized submodules.
4. Select a commit with a click or the arrow keys. For a merge, choose **Compare with** to change parents. Click a file to open the native diff editor.

The panel searches commit messages and unambiguous hash prefixes of at least four characters. Combine branch, author email, time and repository-relative path filters. Click the current branch to toggle its filter. Drag the dividers to resize the panes. Each repository keeps its own filters, selection and scroll position while you switch. Use **Refresh** to rescan after a fetch or a checkout.

## Build a VSIX

Use Node.js 22.12 or later, npm, stable Rust with Cargo, and Git. Build on the target platform. The MVP has been exercised on Apple Silicon macOS.

```sh
git clone https://github.com/Saraph1nes/better-git-graph.git
cd better-git-graph
npm ci
npm run package
```

The package is written to the project root, for example `better-git-graph-darwin-arm64.vsix`. For development, run `npm run build` and press **F5** in VS Code. Rebuild and restart the extension host after changes.

`npm run typecheck` checks the TypeScript interfaces. After building, `node tests/smoke.mjs` creates temporary repositories and checks discovery, search, merge parents, renames, deletions and snapshots.

## How it works

- The TypeScript extension launches the Rust executable for each request and exchanges JSON over standard input and output. Only discovered repositories can be selected in the webview.
- Rust invokes the local Git CLI with argument arrays, parses history and file changes, and assigns lanes to the visible commit graph.
- React renders only the visible rows and a small margin. The VS Code diff editor receives read-only snapshots from Git, including the old path for a renamed file.

## Scope and privacy

This is a read-only history browser. Switching repositories does not check out a branch. It does not stage, commit, fetch or push changes.

- The scanner walks workspace folders without following directory symlinks. It skips Git internals and common dependency, build and cache directories such as `node_modules`, `target` and `dist`. A repository inside a skipped directory can be opened as a separate workspace folder.
- The first page contains up to 300 commits. Load more up to 10,000 per view or narrow the search. A filtered graph omits connections to hidden parents.
- File comparison is for UTF-8 text up to 5 MiB per side. Binary previews are unavailable.
- **Explain with AI** is optional. It requires an available VS Code language model. Only after confirmation, the chosen provider receives up to 4,000 characters of the commit message and up to 100 file paths with statuses. These may be sensitive. File contents are excluded, so the explanation can only infer intent.

## 中文

Better Git Graph 把提交历史、分支图和文件变更放在 VS Code 底部面板。当前版本是只读 MVP，已在 Apple Silicon Mac 上验证。

打开命令面板，执行 **Extensions: Install from VSIX...** 安装对应平台的扩展包。在受信任的 Git 工作区执行 **Better Git Graph: Open Git Log** 即可打开面板。需要 VS Code 1.95 或更高版本，并确保能在命令行运行 Git。

- 搜索框右侧的下拉菜单会列出父仓库、嵌套的独立仓库和已初始化的子模块。切换时保留每个仓库的筛选条件、选中提交和滚动位置，不会切换分支或修改文件。
- 可以用提交说明、哈希前缀、分支、作者邮箱、时间和相对路径筛选。拉取代码或新增仓库后，点击刷新按钮重新扫描。
- 点击提交查看文件树，点击文件打开原生差异编辑器。合并提交支持选择要对比的父提交。单侧文件限 5 MiB，暂不提供二进制预览。
- 可选的 **Explain with AI** 需要 VS Code 提供可用模型。确认后才会发送提交说明和变更路径等元数据，不会发送文件内容。

[Report an issue / 反馈问题](https://github.com/Saraph1nes/better-git-graph/issues/new)
