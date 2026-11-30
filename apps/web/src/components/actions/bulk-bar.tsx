"use client";

/**
 * BulkBar + useSelection: multi-select on any list (spec bulk_actions).
 *
 *   const sel = useSelection(rows.map((r) => r.id));
 *   <input type="checkbox" checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} />
 *   <BulkBar count={sel.count} onClear={sel.clear} label="tasks">
 *     <BulkButton onClick={() => openReassign({ type: "task", ids: sel.ids })}>Reassign</BulkButton>
 *   </BulkBar>
 *
 * The bar floats near the bottom of the screen while something is selected (v71). Selection drops ids that leave the list.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

export function useSelection(visibleIds: string[]) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const visible = useMemo(() => new Set(visibleIds), [visibleIds]);
  const ids = useMemo(() => [...picked].filter((id) => visible.has(id)), [picked, visible]);
  const has = useCallback((id: string) => picked.has(id) && visible.has(id), [picked, visible]);
  const toggle = useCallback(
    (id: string) =>
      setPicked((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    [],
  );
  const allSelected = visibleIds.length > 0 && ids.length === visibleIds.length;
  const toggleAll = useCallback(() => setPicked(allSelected ? new Set() : new Set(visibleIds)), [allSelected, visibleIds]);
  const clear = useCallback(() => setPicked(new Set()), []);
  return { ids, count: ids.length, has, toggle, toggleAll, allSelected, clear };
}

/**
 * v71: a floating pill centred over the page (not a full-width strip), so nothing hides its buttons: the Ask BMU robot
 * sits in the bottom-right corner, clear of it. ✕ (and Esc) clears the selection; it sits first, next to the count.
 * A spacer keeps the last rows of the list from hiding under it.
 */
export function BulkBar({ count, onClear, label = "items", children, inline }: { count: number; onClear: () => void; label?: string; children: ReactNode; /** v72: show it where it is placed (e.g. right under the row just ticked) instead of floating at the bottom. */ inline?: boolean }) {
  useEffect(() => {
    if (!count) return;
    const esc = (e: KeyboardEvent) => {
      // Esc clears the selection, unless a dialog or menu is open (it closes that instead).
      if (e.key === "Escape" && !document.querySelector('[role="dialog"], [role="menu"]')) onClear();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [count, onClear]);
  if (!count) return null;
  return (
    <>
      {!inline && <div aria-hidden className="h-20" />}
      <div
        role="region"
        aria-label="Bulk actions"
        data-testid="bulk-bar"
        className={
          inline
            ? "flex w-fit max-w-full flex-wrap items-center gap-2 rounded-2xl border border-charcoal bg-charcoal px-3 py-1.5 text-sm text-ivory shadow-lg md:rounded-full"
            : "fixed bottom-5 left-1/2 z-40 flex w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-charcoal bg-charcoal px-3 py-2 text-sm text-ivory shadow-2xl md:left-[calc(50%+7.5rem)] md:max-w-[calc(100vw-24rem)] md:rounded-full md:flex-nowrap"
        }
      >
        <button type="button" onClick={onClear} aria-label="Clear selection" title="Clear selection (Esc)" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-ivory/40 hover:bg-ivory hover:text-charcoal" data-testid="bulk-clear">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
        <span className="mr-1 whitespace-nowrap font-semibold">
          {count} {count === 1 ? label.replace(/s$/, "") : label} selected
        </span>
        <span aria-hidden className="hidden h-5 w-px bg-ivory/25 md:block" />
        {children}
      </div>
    </>
  );
}

/** v71: the look of a button on the bulk bar (light outline on the dark bar), for buttons made elsewhere (e.g. CSV export). */
export const bulkButtonCls = "rounded-full border border-ivory/40 px-3 py-1 text-xs whitespace-nowrap text-ivory hover:bg-ivory hover:text-charcoal disabled:opacity-40";

export function BulkButton({ children, onClick, disabled, title }: { children: ReactNode; onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} className={bulkButtonCls}>
      {children}
    </button>
  );
}
