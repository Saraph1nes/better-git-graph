import {
  useMemo,
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Copy,
  File,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  Sparkles,
  Settings2,
  Tag,
  UserRound,
} from "lucide-react";
import type { Detail, Change, CompareTarget } from "../extension/types";
import { FileCompareItems } from "./FileCompareItems";
import { SearchSelect } from "./SearchSelect";
import { request } from "./api";
import { useI18n } from "./i18n";
import { parseRefs } from "./refs";

type Tree = {
  folders: Map<string, Tree>;
  files: { name: string; file: Change; index: number }[];
};
function tree(files: Change[]) {
  const empty = (): Tree => ({ folders: new Map(), files: [] });
  const root = empty();
  files.forEach((file, index) => {
    const parts = file.path.split("/");
    const name = parts.pop()!;
    let node = root;
    for (const dir of parts) {
      if (!node.folders.has(dir)) node.folders.set(dir, empty());
      node = node.folders.get(dir)!;
    }
    node.files.push({ name, file, index });
  });
  return root;
}
function FileIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "json") return <FileJson color="#d5b04a" />;
  if (ext === "md") return <FileText color="#6da2e3" />;
  if (
    ext &&
    ["rs", "ts", "js", "tsx", "jsx", "py", "go", "vue", "css", "html"].includes(
      ext,
    )
  )
    return (
      <FileCode2
        color={
          (
            {
              rs: "#de8e65",
              js: "#dcca43",
              vue: "#43bd89",
              py: "#e2ba36",
            } as Record<string, string>
          )[ext] || "#509edc"
        }
      />
    );
  return <File />;
}
const measureCanvas = document.createElement("canvas");

function textWidth(text: string, font: string) {
  const ctx = measureCanvas.getContext("2d");
  if (!ctx) return text.length * 7;
  ctx.font = font;
  return ctx.measureText(text).width;
}

function ellipsizePath(path: string, maxWidth: number, font: string) {
  if (maxWidth <= 0 || textWidth(path, font) <= maxWidth) return path;
  const parts = path.split("/").filter(Boolean);
  if (parts.length <= 2) return path;
  const render = (head: number, tail: number) =>
    head + tail >= parts.length
      ? parts.join("/")
      : [
          ...parts.slice(0, head),
          "...",
          ...parts.slice(parts.length - tail),
        ].join("/");
  let head = 1;
  let tail = 1;
  let best = render(head, tail);
  while (head + tail < parts.length) {
    const grownTail = render(head, tail + 1);
    if (textWidth(grownTail, font) <= maxWidth) {
      tail += 1;
      best = grownTail;
      continue;
    }
    const grownHead = render(head + 1, tail);
    if (
      head + 1 + tail < parts.length &&
      textWidth(grownHead, font) <= maxWidth
    ) {
      head += 1;
      best = grownHead;
      continue;
    }
    break;
  }
  return best;
}

function MiddlePath({ path }: { path: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState(path);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const style = getComputedStyle(el);
      const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      setText(ellipsizePath(path, el.clientWidth, font));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [path]);
  return (
    <span ref={ref} className="middle-path">
      {text}
    </span>
  );
}

function absolutePath(repo: string, relative: string) {
  const sep = repo.includes("\\") && !repo.includes("/") ? "\\" : "/";
  return repo.replace(/[\\/]$/, "") + sep + relative.replace(/\//g, sep);
}

function HoverPath({ path, children }: { path: string; children: ReactNode }) {
  const timer = useRef<number>(0);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const clear = () => {
    window.clearTimeout(timer.current);
    setTip(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <span
      className="hover-path"
      onMouseEnter={(e) => {
        const x = e.clientX;
        const y = e.clientY;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setTip({ x, y }), 550);
      }}
      onMouseMove={(e) => {
        if (!tip) return;
        setTip({ x: e.clientX, y: e.clientY });
      }}
      onMouseLeave={clear}
      onMouseDown={clear}
    >
      {children}
      {tip && (
        <span
          className="path-tip"
          style={{
            left: Math.min(tip.x + 12, window.innerWidth - 16),
            top: Math.min(tip.y + 16, window.innerHeight - 16),
          }}
        >
          {path}
        </span>
      )}
    </span>
  );
}

function FileMenu({
  x,
  y,
  onCompare,
  onCopyRelative,
  onCopyAbsolute,
  onClose,
}: {
  x: number;
  y: number;
  onCompare: (target: CompareTarget) => void;
  onCopyRelative: () => void;
  onCopyAbsolute: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      left: Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad)),
      top: Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad)),
    });
  }, [x, y]);
  useEffect(() => {
    const close = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node))
        onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);
  return (
    <div
      ref={menuRef}
      role="menu"
      className="context-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <FileCompareItems
        onCompare={(target) => {
          onClose();
          onCompare(target);
        }}
      />
      <button
        role="menuitem"
        onClick={() => {
          onClose();
          onCopyRelative();
        }}
      >
        <Copy />
        <span>{t.copyRelativePath}</span>
      </button>
      <button
        role="menuitem"
        onClick={() => {
          onClose();
          onCopyAbsolute();
        }}
      >
        <Copy />
        <span>{t.copyAbsolutePath}</span>
      </button>
    </div>
  );
}

function compactFolder(dir: string, node: Tree): { label: string; node: Tree } {
  let label = dir;
  let current = node;
  while (current.folders.size === 1 && current.files.length === 0) {
    const [next, child] = [...current.folders][0];
    label += "/" + next;
    current = child;
  }
  return { label, node: current };
}

function countFiles(node: Tree): number {
  return (
    node.files.length +
    [...node.folders.values()].reduce((sum, child) => sum + countFiles(child), 0)
  );
}

function repoName(repo: string) {
  return repo.replace(/[\\/]$/, "").split(/[/\\]/).pop() || repo;
}

function wrapRepoTree(repo: string, root: Tree): Tree {
  return {
    folders: new Map([[repoName(repo), root]]),
    files: [],
  };
}

function FileRow({
  file,
  name,
  index,
  repo,
  open,
  onCopyFailed,
}: {
  file: Change;
  name: string;
  index: number;
  repo: string;
  open: (i: number, target?: CompareTarget) => void;
  onCopyFailed: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const fullPath =
    file.before === file.path ? file.path : file.before + " → " + file.path;
  const copy = (value: string) => {
    navigator.clipboard.writeText(value).catch(onCopyFailed);
  };
  return (
    <>
      <HoverPath path={fullPath}>
        <button
          className={"file " + file.status}
          onClick={() => open(index)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenu({ x: e.clientX, y: e.clientY });
          }}
        >
          <FileIcon name={file.path.split("/").pop() || name} />
          {name.includes("/") ? (
            <MiddlePath path={name} />
          ) : (
            <span className="truncate">{name}</span>
          )}
          {file.status === "R" && <small> ← {file.before}</small>}
          <small>{file.status}</small>
        </button>
      </HoverPath>
      {menu && (
        <FileMenu
          x={menu.x}
          y={menu.y}
          onCompare={(target) => open(index, target)}
          onCopyRelative={() => copy(file.path)}
          onCopyAbsolute={() => copy(absolutePath(repo, file.path))}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}

function FileTree({
  node,
  prefix = "",
  repo,
  open,
  onCopyFailed,
}: {
  node: Tree;
  prefix?: string;
  repo: string;
  open: (i: number, target?: CompareTarget) => void;
  onCopyFailed: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {[...node.folders].map(([dir, sub]) => {
        const compact = compactFolder(dir, sub);
        const full = prefix ? prefix + "/" + compact.label : compact.label;
        const count = countFiles(compact.node);
        return (
          <details key={full} open>
            <summary>
              <HoverPath path={full}>
                <ChevronRight className="closed" />
                <ChevronDown className="opened" />
                <Folder className="closed" />
                <FolderOpen className="opened" />
                <MiddlePath path={compact.label} />
                <small className="file-count">
                  {count === 1
                    ? t.fileCountOne
                    : t.fileCount.replace("{count}", String(count))}
                </small>
              </HoverPath>
            </summary>
            <div className="indent">
              <FileTree
                node={compact.node}
                prefix={full}
                repo={repo}
                open={open}
                onCopyFailed={onCopyFailed}
              />
            </div>
          </details>
        );
      })}
      {node.files.map(({ file, name, index }) => (
        <FileRow
          key={index}
          file={file}
          name={name}
          index={index}
          repo={repo}
          open={open}
          onCopyFailed={onCopyFailed}
        />
      ))}
    </>
  );
}

function ContainedBranches({ branches }: { branches: string[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const label =
    branches.length === 1
      ? t.containedInOneBranch
      : t.containedInBranches.replace("{count}", String(branches.length));
  const canToggle = branches.length > 1;
  return (
    <div className="contained-branches">
      <div className="contained-branches-head">
        <span className="truncate">
          {label}
          {!open && ": " + branches.join(", ")}
          {open && ":"}
        </span>
        {canToggle && (
          <button
            className="contained-branches-toggle"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? t.hideBranches : t.showAllBranches}
          </button>
        )}
      </div>
      {open && (
        <ul>
          {branches.map((branch) => (
            <li key={branch}>{branch}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Details({
  repo,
  hash,
  remotes,
}: {
  repo: string;
  hash: string;
  remotes: string[];
}) {
  const { t } = useI18n();
  const [model, setModel] = useState("VS Code");
  useEffect(() => {
    let active = true;
    const update = ({ data }: MessageEvent) => {
      if (data.aiLabel) {
        active = false;
        setModel(data.aiLabel);
      }
    };
    window.addEventListener("message", update);
    request<string>({ method: "aiLabel" }).then((value) => {
      if (active) setModel(value);
    });
    return () => {
      active = false;
      window.removeEventListener("message", update);
    };
  }, []);
  const [parent, setParent] = useState(0);
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const response = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (answer) response.current?.scrollIntoView({ block: "nearest" });
  }, [answer]);
  const [copied, setCopied] = useState(false);
  const [treeSize, setTreeSize] = useState(44);
  const [confirm, setConfirm] = useState(false);
  const [remember, setRemember] = useState(false);
  const root = useMemo(
    () => wrapRepoTree(repo, tree(detail?.files ?? [])),
    [detail, repo],
  );
  useEffect(() => {
    let ignore = false;
    setError("");
    setAnswer("");
    setBusy(false);
    setDetail(undefined);
    const id = setTimeout(
      () =>
        request<Detail>({ method: "detail", repo, hash, parent })
          .then((d) => {
            if (!ignore) setDetail(d);
          })
          .catch((e) => {
            if (!ignore) setError(e.message);
          }),
      50,
    );
    return () => {
      clearTimeout(id);
      ignore = true;
    };
  }, [repo, hash, parent]);
  if (!detail)
    return <p className={error ? "error" : ""}>{error || t.loadingCommit}</p>;
  const [title, ...body] = detail.message.split("\n");
  const params = { repo, hash, parent };
  return (
    <div className="detail">
      {detail.parents.length > 1 && (
        <label className="parents">
          {t.compareWith}
          <SearchSelect
            label={t.compareWithParent}
            placeholder={t.searchParents}
            disabled={busy}
            value={String(parent)}
            onChange={(v) => setParent(Number(v))}
            options={detail.parents.map((id, i) => ({
              value: String(i),
              label: t.parentLabel + " " + (i + 1) + " · " + id.slice(0, 9),
            }))}
          />
        </label>
      )}
      <div className="files" style={{ flexBasis: treeSize + "%" }}>
        {detail.files.length ? (
          <FileTree
            node={root}
            repo={repo}
            open={(index, target) => {
              setError("");
              request({ method: "diff", ...params, index, target }).catch((e) =>
                setError(e.message),
              );
            }}
            onCopyFailed={() => setError(t.copyPathFailed)}
          />
        ) : (
          <p>{t.noFilesChanged}</p>
        )}
      </div>
      <div
        className="resize horizontal"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            const box = e.currentTarget.parentElement!.getBoundingClientRect();
            setTreeSize(
              Math.min(
                80,
                Math.max(15, ((e.clientY - box.top) / box.height) * 100),
              ),
            );
          }
        }}
      />
      <div className="metadata">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <h2 title={title} className="truncate">
          {title || t.noSubject}
        </h2>
        {body.join("").trim() && (
          <div className="body">{body.join("\n").trim()}</div>
        )}
        <div className="meta">
          <UserRound />
          <span className="truncate" title={detail.email}>
            {detail.author} &lt;{detail.email}&gt;
          </span>
        </div>
        <div className="meta">
          <CalendarDays />
          {new Date(detail.date).toLocaleString()}
        </div>
        {detail.refs && (
          <div className="detail-refs">
            {parseRefs(detail.refs, remotes).map((label) => (
              <span key={label.key} title={label.title} className={label.kind}>
                {label.kind === "tag" ? <Tag /> : <GitBranch />}
                {label.name}
              </span>
            ))}
          </div>
        )}
        {detail.branches.length > 0 && (
          <ContainedBranches branches={detail.branches} />
        )}
        <button
          className="meta hash"
          title={t.copyCommitHash}
          onClick={() =>
            navigator.clipboard
              .writeText(hash)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => setError(t.copyHashFailed))
          }
        >
          <GitCommitHorizontal />
          <code className="truncate">{copied ? t.copied : hash}</code>
          <Copy size={13} />
        </button>
        {confirm &&
          createPortal(
            <div
              className="explain-overlay"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) {
                  setConfirm(false);
                  setRemember(false);
                }
              }}
            >
              <div
                className="explain-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="explain-confirm-title"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setConfirm(false);
                    setRemember(false);
                  }
                }}
              >
                <div className="explain-dialog-head">
                  <span className="explain-dialog-icon">
                    <Sparkles />
                  </span>
                  <div>
                    <strong id="explain-confirm-title">
                      {t.explainConfirmTitle}
                    </strong>
                    <p className="explain-dialog-model">{model}</p>
                  </div>
                </div>
                <p className="explain-dialog-detail">
                  {t.explainConfirmDetail}
                </p>
                <label className="explain-dialog-check">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                  <span>{t.explainRemember}</span>
                </label>
                <div className="explain-dialog-actions">
                  <button
                    className="explain-cancel"
                    onClick={() => {
                      setConfirm(false);
                      setRemember(false);
                    }}
                  >
                    {t.explainCancel}
                  </button>
                  <button
                    className="explain-send"
                    autoFocus
                    onClick={async () => {
                      setConfirm(false);
                      setError("");
                      setBusy(true);
                      setAnswer("");
                      try {
                        const result = await request<string>({
                          method: "explain",
                          ...params,
                          confirmed: true,
                          remember,
                        });
                        setAnswer(result);
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                        setRemember(false);
                      }
                    }}
                  >
                    {t.explainSend}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )}
        <div className="aiBar">
          <button
            title={t.explainWith + model}
            className="ai"
            disabled={busy}
            onClick={async () => {
              setError("");
              setBusy(true);
              setAnswer("");
              try {
                const result = await request<
                  string | { needConfirm: true; destination: string }
                >({ method: "explain", ...params });
                if (
                  result &&
                  typeof result === "object" &&
                  result.needConfirm
                ) {
                  setConfirm(true);
                  return;
                }
                setAnswer(typeof result === "string" ? result : "");
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Sparkles />
            {busy ? t.waitingForModel : t.explainWithAI}
          </button>
          <button
            className="config"
            aria-label={t.configureAI}
            title={t.configureAI + " · " + model}
            disabled={busy}
            onClick={() => {
              setError("");
              request({ method: "openSettings" }).catch((e) =>
                setError(e.message),
              );
            }}
          >
            <Settings2 />
            <span className="truncate">{model}</span>
          </button>
        </div>
        {answer && (
          <div ref={response} role="status" className="body">
            {answer}
          </div>
        )}
      </div>
    </div>
  );
}
