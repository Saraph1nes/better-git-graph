import { FileDiff, GitCommitHorizontal, GitCompareArrows } from "lucide-react";
import type { CompareTarget } from "../extension/types";
import { useI18n } from "./i18n";

export function FileCompareItems({
  onCompare,
}: {
  onCompare: (target: CompareTarget) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <button role="menuitem" onClick={() => onCompare("commit")}>
        <GitCompareArrows />
        <span>{t.compareFileWithCommit}</span>
      </button>
      <button role="menuitem" onClick={() => onCompare("head")}>
        <GitCommitHorizontal />
        <span>{t.compareFileWithHead}</span>
      </button>
      <button role="menuitem" onClick={() => onCompare("local")}>
        <FileDiff />
        <span>{t.compareFileWithLocal}</span>
      </button>
      <div className="context-menu-sep" role="separator" />
    </>
  );
}
