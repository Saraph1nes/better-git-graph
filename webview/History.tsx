import { useState, useLayoutEffect, useRef } from "react";
import { GitBranch, Tag } from "lucide-react";
import type {
  Commit,
  CommitAction,
  CompareTarget,
  Lane,
  History,
} from "../extension/types";
import type { ViewState } from "./api";
import { persist } from "./api";
import { CommitContextMenu } from "./CommitContextMenu";
import { useI18n } from "./i18n";
import { parseRefs } from "./refs";

const height = 28;
const colors = [
  "#008ddd",
  "#e22990",
  "#20b977",
  "#aa82f8",
  "#de8e26",
  "#38bfcb",
];
const x = (i: number) => 10 + i * 16;
const tint = (i: number) => colors[i % colors.length];

function formatCommitDate(iso: string, lang: "zh" | "en") {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(lang === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: lang === "zh",
  });
}

function Graph({ row }: { row: Lane }) {
  const width =
    x(row.edges.reduce((n, [a, b]) => Math.max(a, b, n), row.column)) + 11;
  return (
    <svg width={width} height={height} aria-hidden="true" className="graph">
      {row.incoming && (
        <path d={"M" + x(row.column) + " 0V14"} stroke={tint(row.color)} />
      )}
      {row.edges.map(([from, to, color], i) => (
        <path
          key={i}
          stroke={tint(color)}
          d={
            "M" +
            x(from) +
            " " +
            (from === row.column ? 14 : 0) +
            " V14 C" +
            x(from) +
            " 21 " +
            x(to) +
            " 21 " +
            x(to) +
            " 28"
          }
        />
      ))}
      <circle cx={x(row.column)} cy="14" r="4" fill={tint(row.color)} />
    </svg>
  );
}

function RefLabels({
  refs,
  branch,
  remotes,
}: {
  refs: string;
  branch: string;
  remotes: string[];
}) {
  const labels = parseRefs(refs, remotes);
  const selected = branch.replace(/^refs\/(heads|remotes)\//, "");
  const index = selected
    ? labels.findIndex((label) => label.name === selected)
    : -1;
  if (index > 0) labels.unshift(...labels.splice(index, 1));
  const visible = labels.length > 3 ? labels.slice(0, 3) : labels;
  return (
    <span className="refs">
      {visible.map((label) => (
        <span key={label.key} title={label.title} className={label.kind}>
          {label.kind === "tag" ? <Tag /> : <GitBranch />}
          <span className="truncate">{label.name}</span>
        </span>
      ))}
      {labels.length > visible.length && (
        <span
          className="refCount"
          title={labels
            .slice(visible.length)
            .map((label) => label.name)
            .join("\n")}
        >
          +{labels.length - visible.length}
        </span>
      )}
    </span>
  );
}

interface Props {
  data: History;
  view: ViewState;
  selected: string;
  select: (hash: string) => void;
  more: () => void;
  onCommitAction: (commit: Commit, action: CommitAction) => void;
  onCompareFile: (hash: string, target: CompareTarget) => void;
  remotes: string[];
}
export function HistoryList({
  data,
  view,
  selected,
  select,
  more,
  onCommitAction,
  onCompareFile,
  remotes,
}: Props) {
  const { t, lang } = useI18n();
  const element = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState(view.scroll);
  const [size, setSize] = useState(560);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    commit: Commit;
  } | null>(null);
  useLayoutEffect(() => {
    const el = element.current!;
    el.scrollTop = view.scroll;
    const observer = new ResizeObserver(() => setSize(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [view, data]);
  const start = Math.max(0, Math.floor(scroll / height) - 6);
  const end = Math.ceil((scroll + size) / height) + 6;
  const { rows, graph } = data;
  const scrollToIndex = (index: number) => {
    const el = element.current;
    if (!el || index < 0 || index >= rows.length) return;
    if (index * height < el.scrollTop) el.scrollTop = index * height;
    if ((index + 1) * height > el.scrollTop + size)
      el.scrollTop = (index + 1) * height - size;
  };
  const jumpToHash = (hash: string) => {
    const index = rows.findIndex((r) => r.hash === hash);
    if (index === -1) return;
    select(hash);
    scrollToIndex(index);
  };
  const childOf = (hash: string) =>
    rows.find((r) => r.parents.includes(hash))?.hash;
  const parentOf = (commit: Commit) =>
    commit.parents.find((p) => rows.some((r) => r.hash === p));
  return (
    <div
      className="history"
      tabIndex={0}
      role="listbox"
      aria-label={t.commitsLabel}
      ref={element}
      onScroll={(e) => {
        setScroll((view.scroll = e.currentTarget.scrollTop));
        persist();
      }}
      onKeyDown={(e) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const i = rows.findIndex((c) => c.hash === selected);
        const j =
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? rows.length - 1
              : Math.min(
                  rows.length - 1,
                  Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)),
                );
        select(rows[j].hash);
        const el = e.currentTarget;
        if (j * height < scroll) el.scrollTop = j * height;
        if ((j + 1) * height > scroll + size)
          el.scrollTop = (j + 1) * height - size;
      }}
    >
      <div style={{ height: rows.length * height, position: "relative" }}>
        {rows.slice(start, end).map((c, k) => {
          const i = k + start;
          const merge = c.parents.length > 1;
          const when = formatCommitDate(c.date, lang);
          return (
            <div
              key={c.hash}
              role="option"
              aria-selected={selected === c.hash}
              className={
                "commit" +
                (i % 2 ? " stripe" : "") +
                (merge ? " is-merge" : "")
              }
              style={{ top: i * height, height }}
              title={
                c.subject + "\n" + c.author + " · " + when + " · " + c.hash
              }
              onClick={() => select(c.hash)}
              onContextMenu={(e) => {
                e.preventDefault();
                select(c.hash);
                setMenu({ x: e.clientX, y: e.clientY, commit: c });
              }}
            >
              <Graph row={graph[i]} />
              <span className="commit-main">
                <span className="truncate commit-subject">
                  {c.subject || t.noSubject}
                </span>
                {c.refs && (
                  <RefLabels
                    refs={c.refs}
                    branch={view.filters.branch}
                    remotes={remotes}
                  />
                )}
              </span>
              <span className="commit-meta">
                <span className="commit-author" title={c.author}>
                  {c.author}
                </span>
                <time className="commit-date" dateTime={c.date}>
                  {when}
                </time>
              </span>
            </div>
          );
        })}
      </div>
      {data.more &&
        (view.limit < 10000 ? (
          <button className="more" onClick={more}>
            {t.loadMoreCommits}
          </button>
        ) : (
          <p>{t.maxCommitsHint}</p>
        ))}
      {menu && (
        <CommitContextMenu
          x={menu.x}
          y={menu.y}
          commit={menu.commit}
          hasChild={Boolean(childOf(menu.commit.hash))}
          hasParent={Boolean(parentOf(menu.commit))}
          onAction={(action) => onCommitAction(menu.commit, action)}
          onCompareFile={
            view.filters.fileHistory
              ? (target) => onCompareFile(menu.commit.hash, target)
              : undefined
          }
          onGoToChild={() => {
            const target = childOf(menu.commit.hash);
            if (target) jumpToHash(target);
          }}
          onGoToParent={() => {
            const target = parentOf(menu.commit);
            if (target) jumpToHash(target);
          }}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
