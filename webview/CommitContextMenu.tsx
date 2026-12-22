import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Copy,
  SquarePlus,
  GitPullRequestArrow,
  FileDown,
  GitCompareArrows,
  GitCommitVertical,
  Undo2,
  History,
  GitBranch,
  Tag,
  ArrowDown,
  ArrowUp,
} from "lucide-react";
import type { Commit, CommitAction, CompareTarget } from "../extension/types";
import { FileCompareItems } from "./FileCompareItems";
import { useI18n } from "./i18n";

function RemoteDualIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="remote-dual-icon"
    >
      <path
        fill="currentColor"
        opacity="0.85"
        d="M9.5 3.2A6.3 6.3 0 0 0 7.5 15.5c.3.06.42-.14.42-.3v-1.15c-1.72.37-2.08-.83-2.08-.83-.28-.7-.68-.89-.68-.89-.56-.38.04-.37.04-.37.62.04.95.64.95.64.55.94 1.44.67 1.8.51.05-.4.21-.67.39-.82-1.37-.16-2.81-.68-2.81-3.04 0-.67.24-1.22.63-1.65-.06-.16-.27-.78.06-1.63 0 0 .52-.17 1.7.63a5.9 5.9 0 0 1 3.1 0c1.18-.8 1.7-.63 1.7-.63.33.85.12 1.47.06 1.63.39.43.63.98.63 1.65 0 2.37-1.45 2.88-2.82 3.04.22.19.42.56.42 1.13v1.67c0 .16.11.36.42.3A6.3 6.3 0 0 0 9.5 3.2Z"
      />
      <path
        fill="#fc6d26"
        d="M17.2 20.5 21.8 14a.6.6 0 0 0-.22-.84l-1.3-3.9a.35.35 0 0 0-.66 0l-1.16 3.55h-2.52l-1.16-3.55a.35.35 0 0 0-.66 0l-1.3 3.9a.6.6 0 0 0-.22.84l4.6 6.5Z"
      />
    </svg>
  );
}

interface Props {
  x: number;
  y: number;
  commit: Commit;
  hasChild: boolean;
  hasParent: boolean;
  onAction: (action: CommitAction) => void;
  onCompareFile?: (target: CompareTarget) => void;
  onGoToChild: () => void;
  onGoToParent: () => void;
  onClose: () => void;
}

export function CommitContextMenu({
  x,
  y,
  commit,
  hasChild,
  hasParent,
  onAction,
  onCompareFile,
  onGoToChild,
  onGoToParent,
  onClose,
}: Props) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 10;
    const maxHeight = Math.max(120, window.innerHeight - pad * 2);
    const height = Math.min(rect.height, maxHeight);
    const left = Math.max(
      pad,
      Math.min(x, window.innerWidth - rect.width - pad),
    );
    const top = Math.max(pad, Math.min(y, window.innerHeight - height - pad));
    setPos({ left, top });
  }, [x, y]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    const onBlur = () => onClose();
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [onClose]);

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${commit.hash.slice(0, 8)}`}
      className="context-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {onCompareFile && (
        <FileCompareItems
          onCompare={(target) => run(() => onCompareFile(target))}
        />
      )}
      <button role="menuitem" onClick={() => run(() => onAction("copyHash"))}>
        <Copy />
        <span>{t.copyRevisionNumber}</span>
      </button>
      <button
        role="menuitem"
        onClick={() => run(() => onAction("createPatch"))}
      >
        <SquarePlus />
        <span>{t.createPatch}</span>
      </button>
      <button role="menuitem" onClick={() => run(() => onAction("cherryPick"))}>
        <GitPullRequestArrow />
        <span>{t.cherryPick}</span>
      </button>

      <div className="context-menu-sep" role="separator" />

      <button role="menuitem" onClick={() => run(() => onAction("checkout"))}>
        <FileDown />
        <span>{t.checkoutRevision}</span>
      </button>
      <button
        role="menuitem"
        onClick={() => run(() => onAction("compareWithLocal"))}
      >
        <GitCompareArrows />
        <span>{t.compareWithLocal}</span>
      </button>
      <button
        role="menuitem"
        onClick={() => run(() => onAction("interactiveRebase"))}
      >
        <GitCommitVertical />
        <span>{t.interactiveRebase}</span>
      </button>

      <div className="context-menu-sep" role="separator" />

      <button
        role="menuitem"
        className="danger"
        onClick={() => run(() => onAction("reset"))}
      >
        <Undo2 />
        <span>{t.resetCurrentBranch}</span>
      </button>
      <button role="menuitem" onClick={() => run(() => onAction("revert"))}>
        <History />
        <span>{t.revertCommit}</span>
      </button>

      <div className="context-menu-sep" role="separator" />

      <button role="menuitem" onClick={() => run(() => onAction("newBranch"))}>
        <GitBranch />
        <span>{t.newBranch}</span>
      </button>
      <button role="menuitem" onClick={() => run(() => onAction("newTag"))}>
        <Tag />
        <span>{t.newTag}</span>
      </button>

      <div className="context-menu-sep" role="separator" />

      <button
        role="menuitem"
        disabled={!hasChild}
        onClick={() => run(onGoToChild)}
      >
        <ArrowDown />
        <span>{t.goToChildCommit}</span>
      </button>
      <button
        role="menuitem"
        disabled={!hasParent}
        onClick={() => run(onGoToParent)}
      >
        <ArrowUp />
        <span>{t.goToParentCommit}</span>
      </button>

      <div className="context-menu-sep" role="separator" />

      <button role="menuitem" onClick={() => run(() => onAction("openRemote"))}>
        <RemoteDualIcon />
        <span>{t.openCommitOnRemote}</span>
      </button>
    </div>
  );
}
