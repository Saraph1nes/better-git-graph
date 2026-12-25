import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ListRestart,
  GitBranch,
  FileText,
  Settings2,
  TextSelect,
  X,
} from "lucide-react";
import { request, state, persist, initial, type ViewState } from "./api";
import { dictionaries, LangContext, useI18n, type Lang } from "./i18n";
import type {
  Commit,
  CommitAction,
  EditorHistory,
  History,
  Info,
  Repo,
  Filters,
} from "../extension/types";
import { HistoryList } from "./History";
import { SearchSelect } from "./SearchSelect";
import { Logs } from "./Logs";
import { Details } from "./Details";
import { remoteNames } from "./refs";
import "./style.css";

function defaultLang(): Lang {
  if (state.lang === "zh" || state.lang === "en") return state.lang;
  return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

function newView(filters: Filters): ViewState {
  return { filters, selected: "", scroll: 0, limit: 300 };
}

function App() {
  const [lang, setLangState] = useState<Lang>(defaultLang);
  // Keep editor history separate from the repository's saved filters and scroll.
  const [editorView, setEditorView] = useState<{
    repo: string;
    view: ViewState;
  }>();
  const setLang = (next: Lang) => {
    setLangState((state.lang = next));
    persist();
  };
  useEffect(() => {
    let active = true;
    const onMsg = ({ data }: MessageEvent) => {
      if (data?.editorHistory) {
        const { repo, path, lines }: EditorHistory = data.editorHistory;
        setEditorView({
          repo,
          view: newView({ ...initial, path, fileHistory: { lines } }),
        });
        setCurrent((state.current = repo));
        setLogs(false);
        setVersion((v) => v + 1);
        persist();
      }
      if (data?.lang === "zh" || data?.lang === "en") {
        setLangState((state.lang = data.lang));
        persist();
      }
    };
    window.addEventListener("message", onMsg);
    request<Lang>({ method: "getLang" })
      .then((value) => {
        if (!active) return;
        if (value === "zh" || value === "en") {
          setLangState((state.lang = value));
          persist();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      window.removeEventListener("message", onMsg);
    };
  }, []);
  const t = dictionaries[lang];
  const [logs, setLogs] = useState(false);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [current, setCurrent] = useState(state.current);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(true);
  const [scanName, setScanName] = useState("");
  const [scanFound, setScanFound] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let ignore = false;
    const discovered: Repo[] = [];
    let hasCurrent = false;
    let displayedCount = 0;
    let pendingFrame = 0;
    const rescan = () => setRefresh((r) => r + 1);
    window.addEventListener("rescan", rescan);
    setScanning(true);
    setScanName("");
    setScanFound(0);
    setError("");
    request<Repo[]>({ method: "scan" }, ({ name, found, repo }) => {
      if (ignore) return;
      // Keep the existing picker during refresh. On first open, wait for the
      // saved repo (if any) instead of briefly loading another repo's history.
      if (repo && refresh === 0) {
        discovered.push(repo);
        if (!state.current) {
          setCurrent((state.current = repo.id));
          persist();
        }
        hasCurrent ||= repo.id === state.current;
      }
      cancelAnimationFrame(pendingFrame);
      pendingFrame = requestAnimationFrame(() => {
        setScanName(name);
        setScanFound(found);
        if (hasCurrent && discovered.length !== displayedCount) {
          displayedCount = discovered.length;
          setRepos(discovered.slice());
        }
      });
    })
      .then((results) => {
        if (ignore) return;
        setRepos(results);
        if (!results.some((r) => r.id === state.current)) {
          setCurrent((state.current = results[0]?.id ?? ""));
          persist();
        }
        if (refresh !== 0) setVersion((v) => v + 1);
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      })
      .finally(() => {
        cancelAnimationFrame(pendingFrame);
        if (!ignore) setScanning(false);
      });
    return () => {
      ignore = true;
      cancelAnimationFrame(pendingFrame);
      window.removeEventListener("rescan", rescan);
    };
  }, [refresh]);
  const reload = () => setRefresh((r) => r + 1);
  if (!repos.length || error)
    return (
      <LangContext.Provider value={{ lang, setLang, t }}>
        <div className="empty">
          <GitBranch size={24} />
          <span>
            {error || (scanning ? t.findingRepos : t.openTrustedFolder)}
          </span>
          {scanning && !error && scanName && (
            <span className="scan-progress" title={scanName}>
              {t.scanningRepo} {scanName}
              {scanFound > 0 ? ` · ${t.foundRepos} ${scanFound}` : ""}
            </span>
          )}
          {!scanning && (
            <button className="outline" onClick={reload}>
              <RefreshCw />
              {t.refreshRepos}
            </button>
          )}
        </div>
      </LangContext.Provider>
    );
  const scoped = editorView?.repo === current ? editorView.view : undefined;
  return (
    <LangContext.Provider value={{ lang, setLang, t }}>
      <Workspace
        key={`${current}:${version}:${!!scoped}`}
        view={scoped ?? (state.views[current] ??= newView(initial))}
        closeFileHistory={() => setEditorView(undefined)}
        repos={repos}
        repo={current}
        switchRepo={(id) => {
          setEditorView(undefined);
          setCurrent((state.current = id));
          persist();
        }}
        scanning={scanning}
        scanName={scanName}
        refresh={reload}
        logs={logs}
        setLogs={setLogs}
      />
    </LangContext.Provider>
  );
}

type Props = {
  view: ViewState;
  closeFileHistory: () => void;
  repo: string;
  repos: Repo[];
  switchRepo: (repo: string) => void;
  scanning: boolean;
  scanName: string;
  refresh: () => void;
  logs: boolean;
  setLogs: (value: boolean) => void;
};
function Workspace({
  view,
  closeFileHistory,
  repo,
  repos,
  switchRepo,
  scanning,
  scanName,
  refresh,
  logs,
  setLogs,
}: Props) {
  const { t } = useI18n();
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
      filters.query || (filters.path && !filters.fileHistory) ? 240 : 0,
    );
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [repo, filters, limit, view]);

  const { fileHistory } = filters;
  const active = fileHistory
    ? !!(filters.query || filters.author || filters.days)
    : Object.values(filters).some(Boolean);
  const resetFilters = () =>
    update(fileHistory ? { query: "", author: "", days: 0 } : initial);
  const lines = fileHistory?.lines;
  const currentBranch = "refs/heads/" + info?.current;
  const remotes = remoteNames(info?.branches);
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
            title={left ? t.collapseGitLog : t.expandGitLog}
          >
            {left ? <ChevronDown /> : <ChevronRight />}
            {left && t.gitLog}
          </button>
          {left && (
            <div className="header-actions">
              {scanning && scanName && (
                <span className="scan-live truncate" title={scanName}>
                  {scanName}
                </span>
              )}
              <button
                title={t.openSettings}
                onClick={() => request({ method: "openSettings" })}
              >
                <Settings2 />
              </button>
              <button
                title={t.refreshTooltip}
                disabled={scanning}
                onClick={refresh}
              >
                <RefreshCw className={scanning ? "spin" : ""} />
              </button>
            </div>
          )}
        </header>
        {left && (
          <>
            <nav>
              <button aria-pressed={!logs} onClick={() => setLogs(false)}>
                {t.gitLog}
              </button>
              <button aria-pressed={logs} onClick={() => setLogs(true)}>
                {t.bggLogs}
              </button>
            </nav>
            {logs ? (
              <Logs />
            ) : (
              <>
                {fileHistory && (
                  <div
                    className="history-scope"
                    data-scope={lines ? "selection" : "file"}
                  >
                    <strong role="status">
                      {lines ? <TextSelect /> : <FileText />}
                      {lines ? t.selectionHistory : t.fileHistory}
                    </strong>
                    <span className="truncate" title={filters.path}>
                      <bdi dir="ltr">{filters.path}</bdi>
                    </span>
                    {lines && (
                      <button
                        className="scope-lines"
                        title={`${t.showFileHistory} · ${lines.revision.slice(0, 8)}`}
                        aria-label={`${t.showFileHistory} · L${lines.start}–${lines.end}`}
                        onClick={() => update({ fileHistory: {} })}
                      >
                        L{lines.start}
                        {lines.end !== lines.start && `–${lines.end}`}
                        <X />
                      </button>
                    )}
                    <button
                      className="scope-back"
                      title={t.closeFileHistory}
                      aria-label={t.closeFileHistory}
                      onClick={closeFileHistory}
                    >
                      <ArrowLeft />
                      <span>{t.closeFileHistory}</span>
                    </button>
                  </div>
                )}
                <div
                  className={fileHistory ? "filters file-filters" : "filters"}
                >
                  <input
                    type="search"
                    placeholder={t.textOrHash}
                    aria-label={t.searchMessageOrHash}
                    value={filters.query}
                    onChange={(e) => update({ query: e.target.value })}
                  />
                  <SearchSelect
                    className="repo"
                    label={t.repository}
                    placeholder={t.searchRepos}
                    value={repo}
                    options={repos.map((r) => ({
                      value: r.id,
                      label: r.label,
                    }))}
                    onChange={switchRepo}
                  />
                  {!fileHistory && (
                    <SearchSelect
                      label={t.branch}
                      placeholder={t.searchBranches}
                      value={filters.branch}
                      options={[
                        { value: "", label: t.allBranches },
                        ...(info?.branches ?? []).map((value) => ({
                          value,
                          label: value.replace(/^refs\/(heads|remotes)\//, ""),
                        })),
                      ]}
                      onChange={(branch) => update({ branch })}
                    />
                  )}
                  <SearchSelect
                    label={t.author}
                    placeholder={t.searchUsers}
                    value={filters.author}
                    options={[
                      { value: "", label: t.allUsers },
                      ...(info?.authors ?? []).map((value) => ({
                        value,
                        label: value,
                      })),
                    ]}
                    onChange={(author) => update({ author })}
                  />
                  <SearchSelect
                    label={t.time}
                    placeholder={t.searchTimeRanges}
                    value={String(filters.days)}
                    options={[
                      { value: "0", label: t.anyTime },
                      { value: "1", label: t.last24h },
                      { value: "7", label: t.lastWeek },
                      { value: "30", label: t.lastMonth },
                      { value: "365", label: t.lastYear },
                    ]}
                    onChange={(days) => update({ days: Number(days) })}
                  />
                  {!fileHistory && (
                    <input
                      type="search"
                      placeholder="src/"
                      title={t.pathTitle}
                      aria-label={t.pathLabel}
                      value={filters.path}
                      onChange={(e) => update({ path: e.target.value })}
                    />
                  )}
                  {!fileHistory && info && (
                    <button
                      className="branch"
                      title={t.filterCurrentBranch + " · " + info.current}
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
                    title={t.resetFilters}
                    className="reset"
                    disabled={!active}
                    onClick={resetFilters}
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
                    onCommitAction={(commit: Commit, action: CommitAction) => {
                      setError("");
                      request({
                        method: "commitAction",
                        repo,
                        hash: commit.hash,
                        action,
                        parents: commit.parents,
                      }).catch((e) => setError(e.message));
                    }}
                    onCompareFile={(hash, target) => {
                      setError("");
                      request({
                        method: "compareHistoryFile",
                        repo,
                        hash,
                        path: filters.path,
                        target,
                      }).catch((e) => setError(e.message));
                    }}
                    remotes={remotes}
                  />
                ) : (
                  !pending &&
                  !error && (
                    <div className="empty">
                      {active || fileHistory
                        ? t.noMatchingCommits
                        : t.noCommitsYet}
                      {active && (
                        <button className="outline" onClick={resetFilters}>
                          {t.clearFilters}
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
            title={right ? t.collapseDetails : t.expandDetails}
          >
            {right ? <ChevronDown /> : <ChevronRight />}
            {right && t.commitDetails}
          </button>
        </header>
        {right &&
          (selected ? (
            <Details
              key={selected}
              hash={selected}
              repo={repo}
              remotes={remotes}
            />
          ) : (
            <div className="empty">{t.selectCommit}</div>
          ))}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
