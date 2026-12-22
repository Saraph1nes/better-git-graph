import { useState, useLayoutEffect, useRef } from "react";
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

function RefLabels({ refs, branch }: { refs: string; branch: string }) {
  const names = refs.split(", ");
  const selected = branch.replace(/^refs\/(heads|remotes)\//, "");
  const index = selected
    ? names.findIndex((name) => name.replace(/^HEAD -> /, "") === selected)
    : -1;
  if (index > 0) names.unshift(...names.splice(index, 1));
  const visible = names.length > 3 ? names.slice(0, 1) : names;
  return (
    <span className="refs">
      {visible.map((ref) => (
        <span
          key={ref}
          title={ref}
          className={ref.startsWith("tag:") ? "tag" : ""}
        >
          {ref.replace(/^HEAD -> /, "✓ ")}
        </span>
      ))}
      {names.length > visible.length && (
        <span
          className="refCount"
          title={names.slice(visible.length).join("\n")}
        >
          +{names.length - visible.length}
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
}
export function HistoryList({
  data,
  view,
  selected,
  select,
  more,
  onCommitAction,
  onCompareFile,
}: Props) {
  const { t } = useI18n();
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
          return (
            <div
              key={c.hash}
              role="option"
              aria-selected={selected === c.hash}
              className={"commit " + (i % 2 ? "stripe" : "")}
              style={{ top: i * height, height }}
              title={
                c.subject +
                "\n" +
                c.author +
                " · " +
                new Date(c.date).toLocaleString() +
                " · " +
                c.hash
              }
              onClick={() => select(c.hash)}
              onContextMenu={(e) => {
                e.preventDefault();
                select(c.hash);
                setMenu({ x: e.clientX, y: e.clientY, commit: c });
              }}
            >
              <Graph row={graph[i]} />
              {c.refs && (
                <RefLabels refs={c.refs} branch={view.filters.branch} />
              )}
              {c.parents.length > 1 && (
                <span className="merge" title={t.mergeTitle}>
                  M
                </span>
              )}
              <span className="truncate">{c.subject || t.noSubject}</span>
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
