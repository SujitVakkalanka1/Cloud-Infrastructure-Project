import { useState, type MouseEvent } from 'react';
import { Command, LogOut, Moon, Sun, Waves } from 'lucide-react';

export interface DockItem {
  id: string;
  label: string;
  href: string;
}

interface FloatingDockProps {
  items: DockItem[];
  activeId: string;
  darkMode: boolean;
  motionEnabled: boolean;
  onSelect: (id: string, href: string) => void;
  onOpenPalette: () => void;
  onToggleTheme: (origin: { x: number; y: number }) => void;
  onToggleMotion: () => void;
  onSignOut: () => void;
}

export function FloatingDock({
  items,
  activeId,
  darkMode,
  motionEnabled,
  onSelect,
  onOpenPalette,
  onToggleTheme,
  onToggleMotion,
  onSignOut,
}: FloatingDockProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const currentHighlight = hoveredId || activeId;

  const handleThemeClick = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onToggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };

  return (
    <nav
      aria-label="Primary dock navigation"
      className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2"
    >
      <div className="flex items-center gap-1 rounded-full border border-black/12 bg-[#FAF9F6]/92 px-2 py-1.5 shadow-lg backdrop-blur-md dark:border-white/15 dark:bg-[#141418]/92">
        {items.map((item) => {
          const isHighlighted = currentHighlight === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => setHoveredId(item.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSelect(item.id, item.href)}
              className={`relative rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                isHighlighted
                  ? 'bg-[#111111] text-[#F4F3EF] dark:bg-[#F4F3EF] dark:text-[#111111]'
                  : 'text-[#5A5955] hover:text-[#111111] dark:text-[#9E9C94] dark:hover:text-[#F4F3EF]'
              }`}
            >
              {item.label}
            </button>
          );
        })}

        <span
          aria-hidden="true"
          className="mx-1 h-4 w-px bg-black/12 dark:bg-white/15"
        />

        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Open command palette"
          title="Command palette (Ctrl+K)"
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-mono text-[11px] text-[#5A5955] transition-colors hover:bg-black/5 hover:text-[#111111] dark:text-[#9E9C94] dark:hover:bg-white/10 dark:hover:text-[#F4F3EF]"
        >
          <Command className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">K</span>
        </button>

        <button
          type="button"
          onClick={handleThemeClick}
          aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          title="Toggle theme"
          className="inline-flex items-center justify-center rounded-full p-1.5 text-[#5A5955] transition-colors hover:bg-black/5 hover:text-[#111111] dark:text-[#9E9C94] dark:hover:bg-white/10 dark:hover:text-[#F4F3EF]"
        >
          {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleMotion}
          aria-label={motionEnabled ? 'Disable animations' : 'Enable animations'}
          aria-pressed={motionEnabled}
          title={motionEnabled ? 'Motion: On' : 'Motion: Off'}
          className={`inline-flex items-center justify-center rounded-full p-1.5 transition-colors ${
            motionEnabled
              ? 'text-[#2563EB] hover:bg-black/5 dark:text-[#3B82F6] dark:hover:bg-white/10'
              : 'text-[#5A5955] opacity-60 hover:opacity-100 dark:text-[#9E9C94]'
          }`}
        >
          <Waves className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          title="Sign out"
          className="inline-flex items-center justify-center rounded-full p-1.5 text-[#5A5955] transition-colors hover:bg-red-500/10 hover:text-red-600 dark:text-[#9E9C94] dark:hover:text-red-400"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </nav>
  );
}
