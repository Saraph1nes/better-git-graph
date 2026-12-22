import { diffArrays } from "diff";
import type { Selection } from "vscode";
import type { LineRange } from "./types";

export function selectedLines({
  start,
  end,
}: Pick<Selection, "start" | "end">): LineRange {
  // VS Code's end is exclusive; git log -L uses inclusive, 1-based lines.
  return { start: start.line + 1, end: end.line + (end.character ? 1 : 0) };
}

function lines(text: string) {
  return text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
}

// Map the live buffer (including unsaved edits) to the exact commit used by -L.
export function committedLines(head: string, buffer: string, range: LineRange) {
  if (!head) return;
  if (head === buffer) return range;
  const changes = diffArrays(lines(head), lines(buffer), { timeout: 100 });
  if (!changes) return;
  let oldLine = 1;
  let newLine = 1;
  let result: LineRange | undefined;
  for (const [i, change] of changes.entries()) {
    if (newLine > range.end) break;
    if (change.removed) {
      oldLine += change.count;
      continue;
    }
    const next = newLine + change.count;
    if (next > range.start) {
      const previous = changes[i - 1];
      // Replacements refer to the original hunk. Pure insertions have no history.
      if (!change.added || previous?.removed) {
        const start = change.added
          ? oldLine - previous.count
          : oldLine + Math.max(0, range.start - newLine);
        const end = change.added
          ? oldLine - 1
          : oldLine + Math.min(next - 1, range.end) - newLine;
        result = { start: result?.start ?? start, end };
      }
    }
    newLine = next;
    if (!change.added) oldLine += change.count;
  }
  return result;
}
