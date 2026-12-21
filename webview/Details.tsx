import { useMemo, useState, useEffect, useRef } from "react";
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
  GitCommitHorizontal,
  Sparkles,
  Settings2,
  UserRound,
} from "lucide-react";
import type { Detail, Change } from "../extension/types";
import { SearchSelect } from "./SearchSelect";
import { request } from "./api";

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
function FileTree({ node, open }: { node: Tree; open: (i: number) => void }) {
  return (
    <>
      {[...node.folders].map(([dir, sub]) => (
        <details key={dir} open>
          <summary>
            <ChevronRight className="closed" />
            <ChevronDown className="opened" />
            <Folder className="closed" />
            <FolderOpen className="opened" />
            {dir}
          </summary>
          <div className="indent">
            <FileTree node={sub} open={open} />
          </div>
        </details>
      ))}
      {node.files.map(({ file, name, index }) => (
        <button
          key={index}
          className={"file " + file.status}
          onClick={() => open(index)}
          title={
            "Open diff · " +
            (file.before === file.path
              ? file.path
              : file.before + " → " + file.path)
          }
        >
          <FileIcon name={name} />
          <span className="truncate">
            {name}
            {file.status === "R" && <small> ← {file.before}</small>}
          </span>
          <small>{file.status}</small>
        </button>
      ))}
    </>
  );
}

export function Details({ repo, hash }: { repo: string; hash: string }) {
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
  const root = useMemo(() => tree(detail?.files ?? []), [detail]);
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
    return <p className={error ? "error" : ""}>{error || "Loading commit…"}</p>;
  const [title, ...body] = detail.message.split("\n");
  const params = { repo, hash, parent };
  return (
    <div className="detail">
      {detail.parents.length > 1 && (
        <label className="parents">
          Compare with
          <SearchSelect
            label="Compare with parent"
            placeholder="Search parents..."
            disabled={busy}
            value={String(parent)}
            onChange={(v) => setParent(Number(v))}
            options={detail.parents.map((id, i) => ({
              value: String(i),
              label: "Parent " + (i + 1) + " · " + id.slice(0, 9),
            }))}
          />
        </label>
      )}
      <div className="files" style={{ flexBasis: treeSize + "%" }}>
        {detail.files.length ? (
          <FileTree
            node={root}
            open={(index) => {
              setError("");
              request({ method: "diff", ...params, index }).catch((e) =>
                setError(e.message),
              );
            }}
          />
        ) : (
          <p>No files changed.</p>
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
          {title || "(no subject)"}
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
        <button
          className="meta hash"
          title="Copy commit hash"
          onClick={() =>
            navigator.clipboard
              .writeText(hash)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => setError("Could not copy hash."))
          }
        >
          <GitCommitHorizontal />
          <code className="truncate">{copied ? "Copied" : hash}</code>
          <Copy size={13} />
        </button>
        <div className="aiBar">
          <button
            title={"Explain with " + model}
            className="ai"
            disabled={busy}
            onClick={async () => {
              setError("");
              setBusy(true);
              setAnswer("");
              try {
                setAnswer(
                  await request<string>({ method: "explain", ...params }),
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Sparkles />
            {busy ? "Waiting for model…" : "Explain with AI"}
          </button>
          <button
            className="config"
            aria-label="Configure AI"
            title={"Configure AI · " + model}
            disabled={busy}
            onClick={() => {
              setError("");
              request({ method: "configureAI" }).catch((e) =>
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
