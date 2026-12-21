import type { Request, Filters } from "../extension/types";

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
const pending = new Map<
  number,
  { resolve: (v: any) => void; reject: (error: Error) => void }
>();
let serial = 0;
export function request<T>(request: Request): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    pending.set(id, { resolve, reject });
    host.postMessage({ id, request });
  });
}
window.addEventListener("message", ({ data }) => {
  if (data.refresh) {
    window.dispatchEvent(new Event("rescan"));
    return;
  }
  if (data.scanProgress) {
    window.dispatchEvent(
      new CustomEvent("scanProgress", { detail: data.scanProgress }),
    );
    return;
  }
  const callback = pending.get(data.id);
  if (!callback) return;
  pending.delete(data.id);
  if (data.error) callback.reject(new Error(data.error));
  else callback.resolve(data.result);
});
