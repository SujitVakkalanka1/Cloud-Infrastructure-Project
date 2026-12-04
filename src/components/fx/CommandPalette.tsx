import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
}

export function CommandPalette({ open, onClose, commands }: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = commands.filter(
    (c) =>
      !q ||
      c.label.toLowerCase().includes(q) ||
      c.group.toLowerCase().includes(q)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-24 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-black/15 bg-[#FAF9F6] shadow-2xl dark:border-white/15 dark:bg-[#141418]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-black/10 px-4 py-3 dark:border-white/10">
          <Search className="h-4 w-4 text-[#5A5955] dark:text-[#9E9C94]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to section or run an AWS operation..."
            aria-label="Search commands"
            className="w-full bg-transparent text-sm text-[#111111] placeholder:text-[#5A5955] focus:outline-none dark:text-[#F4F3EF] dark:placeholder:text-[#9E9C94]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded-md p-1 text-[#5A5955] hover:bg-black/5 dark:text-[#9E9C94] dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[#5A5955] dark:text-[#9E9C94]">
              No matching commands found.
            </p>
          ) : (
            filtered.map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => {
                  cmd.action();
                  onClose();
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm text-[#111111] transition-colors hover:bg-black/5 dark:text-[#F4F3EF] dark:hover:bg-white/10"
              >
                <span>{cmd.label}</span>
                <span className="font-mono text-[11px] text-[#5A5955] dark:text-[#9E9C94]">
                  {cmd.shortcut || cmd.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
