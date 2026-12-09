import { useEffect, useRef, type ReactNode } from 'react';

/** Native <dialog> shell used by every in-page dialog (focus trap and Esc for free). */
export function Modal({
  open,
  onClose,
  title,
  lead,
  width = 560,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  lead?: ReactNode;
  width?: number;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      style={{ width: `min(${width}px, calc(100vw - 32px))` }}
      className="m-auto max-h-[calc(100dvh-48px)] rounded-lg border border-line bg-surface p-0 text-ink backdrop:bg-black/30 backdrop:backdrop-blur-[2px]"
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-50px)] flex-col">
          <div className="px-6 pt-6">
            <h2 className="font-serif text-lg font-semibold">{title}</h2>
            {lead && <div className="mt-2 text-sm leading-relaxed text-muted">{lead}</div>}
          </div>
          <div className="scroll-soft min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
