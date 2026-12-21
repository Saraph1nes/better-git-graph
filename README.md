# Git Railmap

[中文](#中文) · [Roadmap](#first-milestone) · [MIT](LICENSE)

Git Railmap is a planned VS Code extension inspired by the Git Log in JetBrains IDEs. The goal is to follow a change from a branch to a commit to a file diff without losing your place in the graph.

**Status** — Design stage. No extension build is available yet.

## Panel concept

```text
Git Railmap   [ Search message or hash ]   [ Branch ▾ ]   [ Author ▾ ]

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

## First milestone

- [ ] Draw the commit graph with branch names, tags, and a marker for `HEAD`.
- [ ] Search by message or hash and filter by branch, author, date, and path.
- [ ] Show commit details and a file tree with added, modified, deleted, and renamed files.
- [ ] Open a file diff and let the reviewer choose a parent for merge commits.

## 中文

Git Railmap 是一款规划中的 VS Code Git 插件，灵感来自 JetBrains IDE 的 Git 日志视图。项目目前处于设计阶段，尚无可安装版本。

假设你想查清一次合并为什么改动了某个文件。你可以在底部面板按路径筛选提交，沿左侧分支图找到合并点，在右侧文件树中选择文件，再指定要与哪个父提交对比。查看差异时，面板会保留筛选条件和选中位置。

首版计划先支持只读的历史浏览、提交筛选、变更文件树和文件差异对比。

## Feedback / 反馈

[Open an issue](https://github.com/Saraph1nes/git-railmap/issues/new) to describe a Git history task you would like to see supported. 欢迎用中文或英文分享你希望在 VS Code 里完成的 Git 操作。
