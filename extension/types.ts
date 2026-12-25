export type Repo = { id: string; label: string };
export type Info = { branches: string[]; authors: string[]; current: string };
export type LineRange = { start: number; end: number };
export type EditorHistory = {
  repo: string;
  path: string;
  lines?: LineRange & { revision: string };
};
export type Filters = {
  query: string;
  branch: string;
  author: string;
  days: number;
  path: string;
  fileHistory?: Pick<EditorHistory, "lines">;
};
export type Commit = {
  hash: string;
  subject: string;
  author: string;
  date: string;
  refs: string;
  parents: string[];
};
export type Lane = {
  column: number;
  color: number;
  incoming: boolean;
  edges: [number, number, number][];
};
export type History = { rows: Commit[]; graph: Lane[]; more: boolean };
export type Change = { path: string; before: string; status: string };
export type CompareTarget = "commit" | "head" | "local";
export type Detail = Omit<Commit, "subject"> & {
  message: string;
  email: string;
  files: Change[];
  branches: string[];
};
export type CommitAction =
  | "copyHash"
  | "createPatch"
  | "cherryPick"
  | "checkout"
  | "compareWithLocal"
  | "interactiveRebase"
  | "reset"
  | "revert"
  | "newBranch"
  | "newTag"
  | "openRemote";

export type Request =
  | { method: "scan" | "output" | "aiLabel" | "getLang" | "openSettings" }
  | { method: "info"; repo: string }
  | { method: "log"; repo: string; filters: Filters; limit: number }
  | { method: "detail"; repo: string; hash: string; parent: number }
  | {
      method: "explain";
      repo: string;
      hash: string;
      parent: number;
      confirmed?: boolean;
      remember?: boolean;
    }
  | {
      method: "diff";
      repo: string;
      hash: string;
      parent: number;
      index: number;
      target?: CompareTarget;
    }
  | {
      method: "compareHistoryFile";
      repo: string;
      path: string;
      hash: string;
      target: CompareTarget;
    }
  | {
      method: "commitAction";
      repo: string;
      hash: string;
      action: CommitAction;
      parents?: string[];
    };

export type GitEntry = {
  time: number;
  operation: string;
  repo: string;
  command: string;
  fullCommand: string;
  duration: number;
  exit: number | null;
};
