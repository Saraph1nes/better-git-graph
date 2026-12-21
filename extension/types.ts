export type Repo = { id: string; label: string };
export type Info = { branches: string[]; authors: string[]; current: string };
export type Filters = {
  query: string;
  branch: string;
  author: string;
  days: number;
  path: string;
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
export type Detail = Omit<Commit, "subject" | "refs"> & {
  message: string;
  email: string;
  files: Change[];
};
export type Request =
  | { method: "scan" | "output" | "configureAI" | "aiLabel" }
  | { method: "info"; repo: string }
  | { method: "log"; repo: string; filters: Filters; limit: number }
  | { method: "detail" | "explain"; repo: string; hash: string; parent: number }
  | {
      method: "diff";
      repo: string;
      hash: string;
      parent: number;
      index: number;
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
