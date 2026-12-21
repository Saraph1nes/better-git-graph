import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

type Option = { value: string; label: string };
type Props = {
  label: string;
  placeholder: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
};
const rowHeight = 26;
const maxRows = 7;
const chrome = 44;

export function SearchSelect({
  label,
  placeholder,
  options,
  value,
  onChange,
  className = "",
  disabled,
}: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState(0);
  const [scroll, setScroll] = useState(0);
  const selected = options.find((o) => o.value === value);
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term
      ? options.filter((o) => o.label.toLowerCase().includes(term))
      : options;
  }, [search, options]);
  const index = Math.min(cursor, matches.length - 1);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  function choose(option: Option) {
    close();
    if (option.value !== value) onChange(option.value);
  }
  function show() {
    setSearch("");
    setCursor(selected ? options.indexOf(selected) : 0);
    setScroll(0);
    setOpen(true);
  }

  // Render outside the scrollable toolbar. Fit above or below the trigger
  // and keep the search box reachable in a short VS Code bottom panel.
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current!,
      popup = menu.current!;
    function position() {
      const box = anchor.getBoundingClientRect();
      const width = Math.min(innerWidth - 8, Math.max(222, box.width));
      const above = box.top - 8,
        below = innerHeight - box.bottom - 8;
      const desired =
        chrome + Math.min(maxRows, Math.max(1, matches.length)) * rowHeight;
      const flip =
        below < Math.min(desired, chrome + 3 * rowHeight) && above > below;
      const height = Math.min(
        desired,
        innerHeight - 8,
        Math.max(chrome + 2 * rowHeight, flip ? above : below),
      );
      const top = flip ? box.top - height - 4 : box.bottom + 4;
      Object.assign(popup.style, {
        width: width + "px",
        maxHeight: height + "px",
        left: Math.max(4, Math.min(box.left, innerWidth - width - 4)) + "px",
        top: Math.max(4, Math.min(top, innerHeight - height - 4)) + "px",
      });
    }
    function outside(e: Event) {
      if (
        !popup.contains(e.target as Node) &&
        !anchor.contains(e.target as Node)
      )
        setOpen(false);
    }
    position();
    input.current?.focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    window.addEventListener("resize", position);
    anchor.parentElement?.addEventListener("scroll", position);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      anchor.parentElement?.removeEventListener("scroll", position);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
    };
  }, [open, matches.length]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el || index < 0) return;
    const top = index * rowHeight;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + rowHeight > el.scrollTop + el.clientHeight)
      el.scrollTop = top + rowHeight - el.clientHeight;
    setScroll(el.scrollTop);
  }, [index, open, search]);

  const first = Math.max(0, Math.floor(scroll / rowHeight) - 2);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={"picker " + className}
        disabled={disabled}
        aria-label={label}
        title={className === "repo" ? value : selected?.label || label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
      >
        <span className="truncate">{selected?.label || value || label}</span>
        <ChevronDown />
      </button>
      {open &&
        createPortal(
          <div ref={menu} className="pickerMenu">
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label={placeholder}
              aria-controls={id}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-activedescendant={index >= 0 ? id + "-" + index : undefined}
              placeholder={placeholder}
              autoComplete="off"
              spellCheck={false}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCursor(0);
                setScroll(0);
                if (list.current) list.current.scrollTop = 0;
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Tab") {
                  close();
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  close();
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (index >= 0) choose(matches[index]);
                }
                if (
                  (e.key === "ArrowDown" || e.key === "ArrowUp") &&
                  matches.length
                ) {
                  e.preventDefault();
                  setCursor(
                    (index +
                      (e.key === "ArrowDown" ? 1 : -1) +
                      matches.length) %
                      matches.length,
                  );
                }
              }}
            />
            <div
              ref={list}
              className="pickerList"
              id={id}
              role="listbox"
              aria-label={label}
              onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
            >
              <div
                style={{
                  height: matches.length * rowHeight,
                  position: "relative",
                }}
              >
                {matches.slice(first, first + maxRows + 5).map((o, i) => {
                  const n = first + i;
                  return (
                    <div
                      key={o.value}
                      id={id + "-" + n}
                      role="option"
                      aria-selected={value === o.value}
                      aria-setsize={matches.length}
                      aria-posinset={n + 1}
                      title={o.label}
                      className={n === index ? "highlight" : ""}
                      style={{ top: n * rowHeight, height: rowHeight }}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(o)}
                    >
                      <span className="truncate">{o.label}</span>
                      {o.value === value && <Check />}
                    </div>
                  );
                })}
              </div>
            </div>
            {!matches.length && (
              <div className="noMatch" role="status">
                No matches
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
