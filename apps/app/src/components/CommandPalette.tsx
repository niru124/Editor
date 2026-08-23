import { useEffect, useMemo, useRef, useState } from "react";
import { buildCommands, filterCommands } from "../lib/commands";

export default function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo(() => (open ? filterCommands(buildCommands(), query) : []), [open, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(".cmdk-item.active");
    el?.scrollIntoView({ block: "nearest" });
  }, [index, commands]);

  if (!open) return null;

  function runAt(i: number): void {
    const cmd = commands[i];
    if (!cmd) return;
    onClose();
    cmd.run();
  }

  return (
    <div
      className="cmdk-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cmdk-panel"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIndex((i) => Math.min(commands.length - 1, i + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setIndex((i) => Math.max(0, i - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            runAt(index);
          } else if (e.key === "Escape") {
            onClose();
          }
        }}
      >
        <input
          ref={inputRef}
          className="cmdk-input"
          placeholder="Type a command… (undo, split, import, play…)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="cmdk-list" ref={listRef}>
          {commands.length === 0 ? (
            <div className="cmdk-empty">No matching commands</div>
          ) : (
            commands.map((cmd, i) => (
              <button
                key={cmd.id}
                className={`cmdk-item${i === index ? " active" : ""}`}
                onMouseEnter={() => setIndex(i)}
                onClick={() => runAt(i)}
              >
                <span className="cmdk-title">{cmd.title}</span>
                <span className="cmdk-meta">
                  {cmd.shortcut && <kbd>{cmd.shortcut}</kbd>}
                  <em>{cmd.category}</em>
                </span>
              </button>
            ))
          )}
        </div>
        <footer className="cmdk-footer">
          <span>↑↓ navigate</span>
          <span>↵ run</span>
          <span>esc close</span>
        </footer>
      </div>
    </div>
  );
}
