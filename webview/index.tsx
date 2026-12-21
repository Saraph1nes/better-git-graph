import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Check,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ListRestart,
  GitBranch,
} from "lucide-react";
import { request, state, persist, initial } from "./api";
import type { History, Info, Repo, Filters } from "../extension/types";
import { HistoryList } from "./History";
import { SearchSelect } from "./SearchSelect";
import { Logs } from "./Logs";
import { Details } from "./Details";
import "./style.css";

function App() {
  const [logs, setLogs] = useState(false);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [current, setCurrent] = useState(state.current);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let ignore = false;
    const rescan = () => setRefresh((r) => r + 1);
    window.addEventListener("rescan", rescan);
    setScanning(true);
    setError("");
    request<Repo[]>({ method: "scan" })
      .then((results) => {
        if (ignore) return;
        setRepos(results);
        if (!results.some((r) => r.id === state.current)) {
          setCurrent((state.current = results[0]?.id ?? ""));
          persist();
        }
        setVersion((v) => v + 1);
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      })
      .finally(() => {
        if (!ignore) setScanning(false);
      });
    return () => {
      ignore = true;
      window.removeEventListener("rescan", rescan);
    };
  }, [refresh]);
  const reload = () => setRefresh((r) => r + 1);
  if (!repos.length || error)
    return (
      <div className="empty">
        <GitBranch size={24} />
        <span>
          {error ||
            (scanning
              ? "Finding Git repositories…"
              : "Open a trusted folder containing a Git repository.")}
        </span>
        {!scanning && (
          <button className="outline" onClick={reload}>
            <RefreshCw />
            Refresh repositories
          </button>
        )}
      </div>
    );
  return (
    <Workspace
      key={current + ":" + version}
      repos={repos}
      repo={current}
      switchRepo={(id) => {
        setCurrent((state.current = id));
        persist();
      }}
      scanning={scanning}
      refresh={reload}
      logs={logs}
      setLogs={setLogs}
    />
  );
}

type Props = {
  repo: string;
  repos: Repo[];
  switchRepo: (repo: string) => void;
  scanning: boolean;
  refresh: () => void;
  logs: boolean;
  setLogs: (value: boolean) => void;
};
function Workspace({
  repo,
  repos,
  switchRepo,
  scanning,
  refresh,
  logs,
  setLogs,
}: Props) {
  const view = (state.views[repo] ??= {
    filters: initial,
    selected: "",
    scroll: 0,
    limit: 300,
  });
  const [filters, setFilters] = useState(view.filters);
  const [limit, setLimit] = useState(view.limit);
  const [selected, setSelected] = useState(view.selected);
  const [info, setInfo] = useState<Info>();
  const [infoError, setInfoError] = useState("");
  const [data, setData] = useState<History>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(true);
  const [split, setSplit] = useState(state.split);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);

  function select(hash: string) {
    setSelected((view.selected = hash));
    persist();
  }
  function update(patch: Partial<Filters>) {
    setFilters((view.filters = { ...filters, ...patch }));
    view.scroll = 0;
    setLimit((view.limit = 300));
    select("");
    setData(undefined);
    setPending(true);
  }
  useEffect(() => {
    let ignore = false;
    request<Info>({ method: "info", repo })
      .then((meta) => {
        if (ignore) return;
        setInfo(meta);
        if (
          view.filters.branch &&
          !meta.branches.includes(view.filters.branch)
        ) {
          setFilters((view.filters = { ...view.filters, branch: "" }));
          persist();
        }
      })
      .catch((e) => {
        if (!ignore) setInfoError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [repo, view]);
  useEffect(() => {
    let ignore = false;
    setPending(true);
    setError("");
    const timer = setTimeout(
      () => {
        request<History>({ method: "log", repo, filters, limit })
          .then((result) => {
            if (ignore) return;
            if (!result.rows.some((row) => row.hash === view.selected))
              select(result.rows[0]?.hash ?? "");
            setData(result);
          })
          .catch((e) => {
            if (!ignore) setError(e.message);
          })
          .finally(() => {
            if (!ignore) setPending(false);
          });
      },
      filters.query || filters.path ? 240 : 0,
    );
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [repo, filters, limit, view]);

  const active = Object.values(filters).some(Boolean);
  const currentBranch = "refs/heads/" + info?.current;
  const leftWidth = !left ? "34px" : !right ? "calc(100% - 34px)" : split + "%";
  return (
    <main style={{ gridTemplateColumns: leftWidth + " 1fr" }}>
      <section className={left ? "log" : "collapsed"}>
        <header>
          <button
            onClick={() => {
              setLeft(!left);
              setRight(true);
            }}
            title={left ? "Collapse Git Log" : "Expand Git Log"}
          >
            {left ? <ChevronDown /> : <ChevronRight />}
            {left && "Git Log"}
          </button>
          {left && (
            <button
              title="Refresh repositories and history"
              disabled={scanning}
              onClick={refresh}
            >
              <RefreshCw className={scanning ? "spin" : ""} />
            </button>
          )}
        </header>
        {left && (
          <>
            <nav>
              <button aria-pressed={!logs} onClick={() => setLogs(false)}>
                Git Log
              </button>
              <button aria-pressed={logs} onClick={() => setLogs(true)}>
                Better Git Graph Logs
              </button>
            </nav>
            {logs ? (
              <Logs />
            ) : (
              <>
                <div className="filters">
                  <input
                    type="search"
                    placeholder="Text or hash"
                    aria-label="Search message or hash"
                    value={filters.query}
                    onChange={(e) => update({ query: e.target.value })}
                  />
                  <SearchSelect
                    className="repo"
                    label="Repository"
                    placeholder="Search repositories..."
                    value={repo}
                    options={repos.map((r) => ({
                      value: r.id,
                      label: r.label,
                    }))}
                    onChange={switchRepo}
                  />
                  <SearchSelect
                    label="Branch"
                    placeholder="Search branches..."
                    value={filters.branch}
                    options={[
                      { value: "", label: "All branches" },
                      ...(info?.branches ?? []).map((value) => ({
                        value,
                        label: value.replace(/^refs\/(heads|remotes)\//, ""),
                      })),
                    ]}
                    onChange={(branch) => update({ branch })}
                  />
                  <SearchSelect
                    label="Author"
                    placeholder="Search users..."
                    value={filters.author}
                    options={[
                      { value: "", label: "All users" },
                      ...(info?.authors ?? []).map((value) => ({
                        value,
                        label: value,
                      })),
                    ]}
                    onChange={(author) => update({ author })}
                  />
                  <SearchSelect
                    label="Time"
                    placeholder="Search time ranges..."
                    value={String(filters.days)}
                    options={[
                      { value: "0", label: "Any time" },
                      { value: "1", label: "Last 24h" },
                      { value: "7", label: "Last week" },
                      { value: "30", label: "Last month" },
                      { value: "365", label: "Last year" },
                    ]}
                    onChange={(days) => update({ days: Number(days) })}
                  />
                  <input
                    type="search"
                    placeholder="src/"
                    title="File or directory relative to repository"
                    aria-label="Path"
                    value={filters.path}
                    onChange={(e) => update({ path: e.target.value })}
                  />
                  {info && (
                    <button
                      className="branch"
                      title={"Filter current branch · " + info.current}
                      aria-pressed={filters.branch === currentBranch}
                      disabled={!info.branches.includes(currentBranch)}
                      onClick={() =>
                        update({
                          branch:
                            filters.branch === currentBranch
                              ? ""
                              : currentBranch,
                        })
                      }
                    >
                      <Check />
                      <span className="truncate">{info.current}</span>
                    </button>
                  )}
                  <button
                    title="Reset filters"
                    className="reset"
                    disabled={!active}
                    onClick={() => update(initial)}
                  >
                    <ListRestart />
                  </button>
                </div>
                {pending && <div className="progress" />}
                {(error || infoError) && (
                  <p className="error" role="alert">
                    {error || infoError}
                  </p>
                )}
                {data?.rows.length ? (
                  <HistoryList
                    view={view}
                    data={data}
                    selected={selected}
                    select={select}
                    more={() => {
                      if (!pending)
                        setLimit((view.limit = Math.min(limit + 500, 10000)));
                    }}
                  />
                ) : (
                  !pending &&
                  !error && (
                    <div className="empty">
                      {active ? "No matching commits." : "No commits yet."}
                      {active && (
                        <button
                          className="outline"
                          onClick={() => update(initial)}
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  )
                )}
              </>
            )}
          </>
        )}
      </section>
      {left && right && (
        <div
          className="resize vertical"
          style={{ left: split + "%" }}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setSplit(
                (state.split = Math.max(
                  25,
                  Math.min(82, (e.clientX / innerWidth) * 100),
                )),
              );
          }}
          onPointerUp={persist}
        />
      )}
      <section className={right ? "details" : "collapsed"}>
        <header>
          <button
            onClick={() => {
              setRight(!right);
              setLeft(true);
            }}
            title={right ? "Collapse Commit Details" : "Expand Commit Details"}
          >
            {right ? <ChevronDown /> : <ChevronRight />}
            {right && "Commit Details"}
          </button>
        </header>
        {right &&
          (selected ? (
            <Details key={selected} hash={selected} repo={repo} />
          ) : (
            <div className="empty">Select a commit</div>
          ))}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
