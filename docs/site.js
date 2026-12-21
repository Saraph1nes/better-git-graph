const copy = {
  zh: {
    title: "Better Git Graph — 在 VS Code 底部看清提交图",
    skip: "跳到正文",
    lang: "English",
    navInstall: "安装",
    navSource: "源码",
    kicker: "VS Code 扩展",
    headline: "合并从哪来，顺着线就能找到。",
    lead: "Better Git Graph 把提交历史、分支线和文件变更放在 VS Code 底部面板。点开一次合并，选好父提交，差异直接进原生编辑器。",
    install: "从 Marketplace 安装",
    github: "查看 GitHub",
    shotAlt: "Better Git Graph 在 VS Code 底部面板中显示提交图和变更文件",
    shotCaption: "Git Log 与提交详情并排。筛选条件留在当前仓库里。",
    graphTitle: "提交图就在手边",
    graphBody: "面板按分支着色画线。合并提交可以切换对比的父版本。方向键选提交，点文件打开差异。",
    nestTitle: "嵌套仓库也能切",
    nestBody: "工作区里的父仓库、独立子目录和已初始化的子模块都会扫出来。每个仓库记住自己的筛选、选中项和滚动位置。",
    actTitle: "右键就能做常见操作",
    actBody: "复制哈希、导出补丁、cherry-pick、检出、对比本地、交互式 rebase、reset、revert，以及新建分支或标签。",
    aiTitle: "需要时再解释提交",
    aiBody: "Explain with AI 会先确认。确认后只发送提交说明和变更路径，不发送文件内容。密钥放在 VS Code SecretStorage。",
    logTitle: "Git 命令可以回看",
    logBody: "旁边的命令日志记下最近 300 次调用：仓库、耗时、退出码。搜索词和作者筛选会被遮住。",
    logAlt: "Better Git Graph 命令日志列出最近的 Git 调用",
    openTitle: "三个地方都能打开",
    openBody: "命令面板运行 Better Git Graph: Open Git Log。源代码管理标题栏有图标，窗口左下角状态栏有 Git Graph。",
    needTitle: "开始之前",
    needBody: "VS Code 1.95 或更新版本，命令行能运行 Git，并打开一个受信任的 Git 工作区。",
    foot: "MIT 许可。问题可以提到 GitHub Issues。",
  },
  en: {
    title: "Better Git Graph — read the commit graph in VS Code",
    skip: "Skip to content",
    lang: "中文",
    navInstall: "Install",
    navSource: "Source",
    kicker: "VS Code extension",
    headline: "Follow a merge back along the line.",
    lead: "Better Git Graph puts commit history, branch lanes, and file changes in the VS Code bottom panel. Open a merge, pick a parent, and the diff lands in the native editor.",
    install: "Install from Marketplace",
    github: "View on GitHub",
    shotAlt: "Better Git Graph showing a commit graph and changed files in the VS Code panel",
    shotCaption: "Git Log and commit details sit side by side. Filters stay with the current repository.",
    graphTitle: "The graph stays in reach",
    graphBody: "Lanes are colored by branch. A merge can compare against either parent. Arrow keys move the selection; a file click opens the diff.",
    nestTitle: "Nested repositories switch in place",
    nestBody: "The scanner finds the parent repository, nested clones, and initialized submodules. Each repository keeps its own filters, selection, and scroll position.",
    actTitle: "Common actions live on the commit",
    actBody: "Copy a hash, write a patch, cherry-pick, check out, compare with local files, rebase interactively, reset, revert, or create a branch or tag.",
    aiTitle: "Explain a commit only when you ask",
    aiBody: "Explain with AI asks first. After you confirm, it sends the commit message and changed paths, not file contents. Keys stay in VS Code SecretStorage.",
    logTitle: "Git commands stay inspectable",
    logBody: "The command log keeps the last 300 invocations: repository, duration, and exit code. Search terms and author filters are masked.",
    logAlt: "Better Git Graph command log listing recent Git invocations",
    openTitle: "Open it from three places",
    openBody: "Run Better Git Graph: Open Git Log from the Command Palette. The Source Control title bar has the icon, and the left status bar has Git Graph.",
    needTitle: "Before you start",
    needBody: "VS Code 1.95 or later, Git on your PATH, and a trusted folder that contains a Git repository.",
    foot: "MIT licensed. File issues on GitHub.",
  },
};

const nodes = document.querySelectorAll("[data-i18n]");
const langBtn = document.querySelector("[data-lang]");

function detect() {
  const saved = localStorage.getItem("bgg-lang");
  if (saved === "zh" || saved === "en") return saved;
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

function apply(lang) {
  const dict = copy[lang];
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = dict.title;
  nodes.forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key]) el.textContent = dict[key];
  });
  document.querySelectorAll("[data-i18n-alt]").forEach((el) => {
    const key = el.getAttribute("data-i18n-alt");
    if (dict[key]) el.setAttribute("alt", dict[key]);
  });
  langBtn.textContent = dict.lang;
  localStorage.setItem("bgg-lang", lang);
}

let lang = detect();
apply(lang);
langBtn.addEventListener("click", () => {
  lang = lang === "zh" ? "en" : "zh";
  apply(lang);
});
