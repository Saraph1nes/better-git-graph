import { createContext, useContext } from "react";

export type Lang = "zh" | "en";

const zh = {
  // Empty / scan
  findingRepos: "正在扫描 Git 仓库…",
  scanningRepo: "正在扫描",
  foundRepos: "已发现",
  openTrustedFolder: "请打开一个包含 Git 仓库的受信任文件夹。",
  refreshRepos: "刷新仓库",
  noMatchingCommits: "没有匹配的提交。",
  noCommitsYet: "暂无提交记录。",
  clearFilters: "清除筛选",
  selectCommit: "请选择一条提交",

  // Headers & tabs
  gitLog: "Git 日志",
  bggLogs: "命令日志",
  commitDetails: "提交详情",
  collapseGitLog: "折叠 Git 日志",
  expandGitLog: "展开 Git 日志",
  collapseDetails: "折叠提交详情",
  expandDetails: "展开提交详情",
  refreshTooltip: "刷新仓库与提交历史",
  openSettings: "打开 Better Git Graph 设置",

  // Filters
  textOrHash: "搜索提交信息或哈希",
  searchMessageOrHash: "搜索提交信息或哈希",
  repository: "仓库",
  searchRepos: "搜索仓库...",
  branch: "分支",
  searchBranches: "搜索分支...",
  allBranches: "全部分支",
  author: "作者",
  searchUsers: "搜索作者...",
  allUsers: "全部作者",
  time: "时间",
  searchTimeRanges: "搜索时间范围...",
  anyTime: "全部时间",
  last24h: "最近 24 小时",
  lastWeek: "最近一周",
  lastMonth: "最近一个月",
  lastYear: "最近一年",
  pathTitle: "相对于仓库的文件或目录路径",
  pathLabel: "路径",
  fileHistory: "文件 Git 历史",
  selectionHistory: "选区 Git 历史",
  showFileHistory: "清除选区，查看整个文件的历史记录",
  closeFileHistory: "返回仓库历史",
  filterCurrentBranch: "筛选当前分支",
  resetFilters: "重置筛选",

  // History
  commitsLabel: "提交列表",
  noSubject: "（无提交说明）",
  mergeTitle: "合并提交",
  loadMoreCommits: "加载更多提交",
  maxCommitsHint: "当前已显示 10,000 条提交，请缩小筛选范围查看更早历史。",

  // Context menu
  copyRevisionNumber: "复制提交哈希",
  createPatch: "创建补丁...",
  cherryPick: "遴选提交 (Cherry-pick)...",
  checkoutRevision: "检出此提交",
  compareWithLocal: "与本地工作区对比",
  compareFileWithCommit: "文件与指定提交对比…",
  compareFileWithHead: "文件与 HEAD 对比",
  compareFileWithLocal: "与本地文件对比",
  interactiveRebase: "交互式变基 (Rebase)...",
  resetCurrentBranch: "重置当前分支到此处...",
  revertCommit: "撤销此提交 (Revert)",
  newBranch: "新建分支...",
  newTag: "新建标签...",
  goToChildCommit: "跳转到子提交",
  goToParentCommit: "跳转到父提交",
  openCommitOnRemote: "在远程仓库中打开",

  // Details
  loadingCommit: "正在加载提交详情…",
  compareWith: "对比父提交",
  compareWithParent: "对比父提交",
  searchParents: "搜索父提交...",
  parentLabel: "父提交",
  noFilesChanged: "没有文件变更。",
  fileCountOne: "1 个文件",
  fileCount: "{count} 个文件",
  openDiff: "打开差异对比",
  copyCommitHash: "复制提交哈希",
  copied: "已复制",
  copyHashFailed: "无法复制提交哈希。",
  explainWith: "使用以下模型解释：",
  explainWithAI: "AI 解释提交",
  waitingForModel: "正在等待模型响应…",
  configureAI: "打开设置",
  explainConfirmTitle: "发送提交信息给 AI？",
  explainConfirmDetail:
    "将发送最多 4000 字的提交说明，以及最多 100 个变更路径和状态。这些内容可能包含隐私信息，不会发送文件内容。",
  explainRemember: "同意，且不再弹出",
  explainSend: "发送",
  explainCancel: "取消",
  copyRelativePath: "复制相对路径",
  copyAbsolutePath: "复制绝对路径",
  copyPathFailed: "无法复制路径。",
  containedInOneBranch: "在 1 个分支中",
  containedInBranches: "在 {count} 个分支中",
  showAllBranches: "全部显示",
  hideBranches: "隐藏",

  // Logs
  recentCommands: "最近执行的命令",
  openOutput: "打开 VS Code 输出面板",
  output: "输出",
  clearPanelLogs: "清空面板日志",
  clear: "清空",
  gitCommandsLabel: "Git 命令日志",
  noLogsYet: "刷新或选择一条提交即可查看执行的 Git 命令。",
};

const en: typeof zh = {
  // Empty / scan
  findingRepos: "Finding Git repositories…",
  scanningRepo: "Scanning",
  foundRepos: "Found",
  openTrustedFolder: "Open a trusted folder containing a Git repository.",
  refreshRepos: "Refresh repositories",
  noMatchingCommits: "No matching commits.",
  noCommitsYet: "No commits yet.",
  clearFilters: "Clear filters",
  selectCommit: "Select a commit",

  // Headers & tabs
  gitLog: "Git Log",
  bggLogs: "Better Git Graph Logs",
  commitDetails: "Commit Details",
  collapseGitLog: "Collapse Git Log",
  expandGitLog: "Expand Git Log",
  collapseDetails: "Collapse Commit Details",
  expandDetails: "Expand Commit Details",
  refreshTooltip: "Refresh repositories and history",
  openSettings: "Open Better Git Graph settings",

  // Filters
  textOrHash: "Text or hash",
  searchMessageOrHash: "Search message or hash",
  repository: "Repository",
  searchRepos: "Search repositories...",
  branch: "Branch",
  searchBranches: "Search branches...",
  allBranches: "All branches",
  author: "Author",
  searchUsers: "Search users...",
  allUsers: "All users",
  time: "Time",
  searchTimeRanges: "Search time ranges...",
  anyTime: "Any time",
  last24h: "Last 24h",
  lastWeek: "Last week",
  lastMonth: "Last month",
  lastYear: "Last year",
  pathTitle: "File or directory relative to repository",
  pathLabel: "Path",
  fileHistory: "File Git History",
  selectionHistory: "Selection Git History",
  showFileHistory: "Clear selection and show file history",
  closeFileHistory: "Back to repository",
  filterCurrentBranch: "Filter current branch",
  resetFilters: "Reset filters",

  // History
  commitsLabel: "Commits",
  noSubject: "(no subject)",
  mergeTitle: "Merge",
  loadMoreCommits: "Load more commits",
  maxCommitsHint:
    "Showing 10,000 commits. Narrow your search to see earlier history.",

  // Context menu
  copyRevisionNumber: "Copy Revision Number",
  createPatch: "Create Patch...",
  cherryPick: "Cherry-pick...",
  checkoutRevision: "Checkout Revision",
  compareWithLocal: "Compare with Local",
  compareFileWithCommit: "Compare File with Commit…",
  compareFileWithHead: "Compare File with HEAD",
  compareFileWithLocal: "Compare with Local File",
  interactiveRebase: "Interactive Rebase...",
  resetCurrentBranch: "Reset Current Branch to Here...",
  revertCommit: "Revert Commit",
  newBranch: "New Branch...",
  newTag: "New Tag...",
  goToChildCommit: "Go to Child Commit",
  goToParentCommit: "Go to Parent Commit",
  openCommitOnRemote: "Open Commit on Remote",

  // Details
  loadingCommit: "Loading commit…",
  compareWith: "Compare with",
  compareWithParent: "Compare with parent",
  searchParents: "Search parents...",
  parentLabel: "Parent",
  noFilesChanged: "No files changed.",
  fileCountOne: "1 file",
  fileCount: "{count} files",
  openDiff: "Open diff",
  copyCommitHash: "Copy commit hash",
  copied: "Copied",
  copyHashFailed: "Could not copy hash.",
  explainWith: "Explain with ",
  explainWithAI: "Explain with AI",
  waitingForModel: "Waiting for model…",
  configureAI: "Open settings",
  explainConfirmTitle: "Send commit metadata to AI?",
  explainConfirmDetail:
    "Includes up to 4,000 characters of the commit message and 100 changed paths with statuses. These may be private. File contents are excluded.",
  explainRemember: "Agree and don't ask again",
  explainSend: "Send",
  explainCancel: "Cancel",
  copyRelativePath: "Copy Relative Path",
  copyAbsolutePath: "Copy Absolute Path",
  copyPathFailed: "Could not copy path.",
  containedInOneBranch: "In 1 branch",
  containedInBranches: "In {count} branches",
  showAllBranches: "Show all",
  hideBranches: "Hide",

  // Logs
  recentCommands: "Recent commands",
  openOutput: "Open VS Code Output",
  output: "Output",
  clearPanelLogs: "Clear panel logs",
  clear: "Clear",
  gitCommandsLabel: "Git commands",
  noLogsYet: "Refresh or select a commit to see Git commands.",
};

export const dictionaries = { zh, en } as const;
export type Messages = typeof zh;

export const LangContext = createContext<{
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Messages;
}>({
  lang: "en",
  setLang: () => {},
  t: en,
});

export function useI18n() {
  return useContext(LangContext);
}
