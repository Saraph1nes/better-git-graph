import type { Request, Filters, Repo } from "../extension/types";

export interface ViewState {
  filters: Filters;
  selected: string;
  scroll: number;
  limit: number;
}
interface State {
  current: string;
  split: number;
  lang?: "zh" | "en";
  views: Record<string, ViewState>;
}
declare function acquireVsCodeApi(): {
  getState(): State | undefined;
  setState(state: State): void;
  postMessage(message: unknown): void;
};
const host = acquireVsCodeApi();
export const state = host.getState() ?? { current: "", split: 57, views: {} };
export function persist() {
  host.setState(state);
}
export const initial: Filters = {
  query: "",
  branch: "",
  author: "",
  days: 0,
  path: "",
};
type ScanHandler = (progress: { name: string; found: number; repo?: Repo }) => void;
const pending = new Map<
  number,
  {
    resolve: (v: any) => void;
    reject: (error: Error) => void;
    onScan?: ScanHandler;
  }
>();
let serial = 0;
export function request<T>(request: Request, onScan?: ScanHandler): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    pending.set(id, { resolve, reject, onScan });
    host.postMessage({ id, request });
  });
}
window.addEventListener("message", ({ data }) => {
  if (data.refresh) {
    window.dispatchEvent(new Event("rescan"));
    return;
  }
  const callback = pending.get(data.id);
  if (!callback) return;
  if (data.scanProgress) {
    callback.onScan?.(data.scanProgress);
    return;
  }
  pending.delete(data.id);
  if (data.error) callback.reject(new Error(data.error));
  else callback.resolve(data.result);
});
