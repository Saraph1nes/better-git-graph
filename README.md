# Git Railmap

[中文](#中文) · [Roadmap](#first-milestone) · [MIT](LICENSE)

Git Railmap is a planned VS Code extension inspired by the Git Log in JetBrains IDEs. The goal is to follow a change from a branch to a commit to a file diff without losing your place in the graph.

**Status** — Design stage. No extension build is available yet.

## Panel concept

```text
[ Search message or hash ] [ Repo: workspace ▾ ] [ Branch ▾ ] [ Author ▾ ]

  History                                   │  Changed files
  ●   main   Merge search shortcuts         │  ▾ src
  │╲                                        │    M  search.ts
  │ ● fix    Keep focus after filtering  ◀  │  ▾ test
  │ │                                       │    A  focus.test.ts
  ● │        Update key bindings            ├─────────────────────────
  │╱                                        │  83ca91d · Alex
  ●          Add search panel               │  Keep focus after filtering
```

Select a commit to see its files on the right. Open a file to compare it with its parent revision in VS Code’s diff editor. The bottom panel keeps the same selection and filters while you review the change.

### Repository switcher

Open the dropdown immediately to the right of search to switch repositories without opening another VS Code window. The picker shows paths relative to the workspace so folders with the same name are easy to distinguish.

```text
✓ workspace           Parent repository
  apps/web            Nested repository
  services/web        Nested repository
  vendor/shared       Git submodule
```

Git Railmap will discover independent repositories inside the parent folder even when they are not listed in `.gitmodules`. Initialized submodules will also appear. Ordinary folders stay part of their containing repository.

Switching updates the branch list, graph, commit details, and file tree together. Each repository remembers its search, filters, selected commit, and scroll position. Switching only changes the view and leaves all working trees untouched.

## First milestone

- [ ] Discover the parent repository, nested repositories, and initialized submodules.
- [ ] Add the repository picker next to search and restore each repository’s view when switching back.

- [ ] Draw the commit graph with branch names, tags, and a marker for `HEAD`.
- [ ] Search by message or hash and filter by branch, author, date, and path.
- [ ] Show commit details and a file tree with added, modified, deleted, and renamed files.
- [ ] Open a file diff and let the reviewer choose a parent for merge commits.

## 中文

Git Railmap 是一款规划中的 VS Code Git 插件，灵感来自 JetBrains IDE 的 Git 日志视图。项目目前处于设计阶段，尚无可安装版本。

假设你想查清一次合并为什么改动了某个文件。你可以在底部面板按路径筛选提交，沿左侧分支图找到合并点，在右侧文件树中选择文件，再指定要与哪个父提交对比。查看差异时，面板会保留筛选条件和选中位置。

### 仓库切换

搜索框右侧的仓库下拉菜单会列出父仓库、目录下的独立 Git 仓库和已初始化的子模块。即使子仓库没有登记在 `.gitmodules` 中，也会自动识别。菜单会用相对路径区分同名仓库，例如 `apps/web` 和 `services/web`。

切换仓库时，分支列表、提交图、提交详情和文件树会一起更新。切回原仓库时，面板会恢复之前的搜索词、筛选条件、选中的提交和滚动位置。整个过程只切换视图，不会检出分支或修改工作区。

## Feedback / 反馈

[Open an issue](https://github.com/Saraph1nes/git-railmap/issues/new) to describe a Git history task you would like to see supported. 欢迎用中文或英文分享你希望在 VS Code 里完成的 Git 操作。
