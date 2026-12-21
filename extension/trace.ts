import { basename } from "node:path";
import type { GitEntry } from "./types";

function clean(value: string) {
  return value
    .replace(/[\x00-\x1f\x7f\u2028\u2029]/g, " ")
    .replace(/(https?:\/\/)[^/\s]+@/gi, "$1[hidden]@")
    .replace(/(token|password|api[_-]?key)=\S+/gi, "$1=[hidden]")
    .replace(/(?:sk-|gh[pousr]_|github_pat_)[\w-]{12,}/g, "[hidden]");
}
function quote(value: string) {
  const arg = clean(value);
  return /^[a-zA-Z0-9_@%+=:,./-]+$/.test(arg)
    ? arg
    : "'" + arg.replaceAll("'", "'\\''") + "'";
}

export function traceEntry(
  line: string,
  operation: string,
  cwd: string,
): GitEntry | undefined {
  try {
    const { args, dir, exit, duration } = JSON.parse(line);
    if (!Array.isArray(args) || !args.every((a) => typeof a === "string"))
      return;
    const argv = args.map(quote);
    const first = args.findIndex((a) => !a.startsWith("-") && !a.includes("="));
    return {
      time: Date.now(),
      operation,
      repo: clean(basename(dir ?? cwd)),
      command: "git " + argv.slice(Math.max(0, first)).join(" "),
      fullCommand: "git " + argv.join(" "),
      duration,
      exit,
    };
  } catch {
    return;
  }
}
