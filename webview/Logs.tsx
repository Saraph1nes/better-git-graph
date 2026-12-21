import { useSyncExternalStore } from "react";
import { ExternalLink, ListX } from "lucide-react";
import { request } from "./api";
import type { GitEntry } from "../extension/types";

// Buffer events while the history view is active, without rerendering the graph.
let entries: GitEntry[] = [];
const listeners = new Set<() => void>();
function update(next: GitEntry[]) {
  entries = next;
  listeners.forEach((listener) => listener());
}
window.addEventListener("message", ({ data }) => {
  if (data.gitEntry) update([data.gitEntry, ...entries.slice(0, 299)]);
});
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function Logs() {
  const rows = useSyncExternalStore(subscribe, () => entries);
  return (
    <>
      <div className="logTools">
        <span>Recent commands · {rows.length}</span>
        <button
          title="Open VS Code Output"
          onClick={() => request({ method: "output" })}
        >
          <ExternalLink />
          Output
        </button>
        <button
          title="Clear panel logs"
          disabled={!rows.length}
          onClick={() => update([])}
        >
          <ListX />
          Clear
        </button>
      </div>
      <div className="traces" tabIndex={0} aria-label="Git commands">
        {rows.length === 0 && (
          <p>Refresh or select a commit to see Git commands.</p>
        )}
        {rows.map((row, i) => (
          <article
            key={rows.length - i + "-" + row.time + "-" + row.operation}
            title={row.fullCommand}
          >
            <div>
              <time>
                {new Date(row.time).toLocaleTimeString([], { hour12: false })}
              </time>
              <b>{row.operation}</b>
              <span className="truncate">{row.repo}</span>
              <span>{row.duration} ms</span>
              <span className={row.exit === 0 ? "ok" : "failed"}>
                exit {row.exit ?? "—"}
              </span>
            </div>
            <code>{row.command}</code>
          </article>
        ))}
      </div>
    </>
  );
}
