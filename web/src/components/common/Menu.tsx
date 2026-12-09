import { useEffect, useRef, type ReactNode } from 'react';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  /** Shown on the right, e.g. a state like 開／關. */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
}

/** Small drop-down built on <details>; closes after a choice, on outside click and on Esc. */
export function Menu({ label, trigger, items, align = 'right' }: { label: string; trigger: ReactNode; items: MenuItem[]; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute('open');

  useEffect(() => {
    const onDown = (e: Event) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <details ref={ref} className="relative">
      <summary
        aria-label={label}
        title={label}
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink [&::-webkit-details-marker]:hidden"
      >
        {trigger}
      </summary>
      <div
        role="menu"
        className={`rise absolute z-30 mt-1 min-w-48 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-[0_12px_30px_-12px_rgb(0_0_0/0.25)] ${align === 'right' ? 'right-0' : 'left-0'}`}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              close();
              item.onSelect();
            }}
            className={`flex min-h-11 w-full items-center justify-between gap-4 px-4 text-left text-sm hover:bg-surface-2 disabled:opacity-50 ${item.danger ? 'text-danger' : 'text-ink'}`}
          >
            <span>{item.label}</span>
            {item.hint && <span className="text-xs text-muted">{item.hint}</span>}
          </button>
        ))}
      </div>
    </details>
  );
}
