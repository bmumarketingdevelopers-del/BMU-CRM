"use client";

/**
 * v54 redesign: our frosted-glass calendar (the browser's own date picker can't be styled). Used two ways:
 * - DesignDate: a date field (Tasks page). Look only: same value ("YYYY-MM-DD", or "" for none) and same change as the
 *   <input type="date"> it replaces, so the flow is unchanged. Clear empties it, like deleting the date in the old field.
 *   With rangeStart/rangeEnd it shades the days between them (Due from … to).
 * - DesignDatePicker: mounted once in the app frame, new design only. Every plain <input type="date"> on the page then
 *   opens this same calendar instead of the browser's one. The field, its value, its min / max and the page's own
 *   change handler stay exactly as they are: the picked day is written into the field as if it was typed.
 * Keys: arrows move a day/week, PageUp/PageDown a month, Home/End the week's start/end, Enter picks, Escape closes.
 * In a plain date field, Alt+Down (or F4) opens the calendar, and typing a date still works as before.
 *
 *   <DesignDate value={filters.from} onChange={(v) => set({ from: v })} aria-label="Due from" className={designField} />
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { designFont } from "./task-design";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** "2026-11-27" → { y: 2026, m: 10, d: 27 } (month from 0), read as a calendar day with no time zone shift. */
function parse(iso: string | undefined): { y: number; m: number; d: number } | null {
  const hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return hit ? { y: Number(hit[1]), m: Number(hit[2]) - 1, d: Number(hit[3]) } : null;
}
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
/** Monday = 0 … Sunday = 6. */
const weekday = (y: number, m: number, d: number) => (new Date(y, m, d).getDay() + 6) % 7;
function todayParts() {
  const t = new Date();
  return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() };
}
/** Moves a day by n days (crosses months and years). */
function shift(p: { y: number; m: number; d: number }, n: number) {
  const t = new Date(p.y, p.m, p.d + n);
  return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() };
}
function shiftMonth(p: { y: number; m: number; d: number }, n: number) {
  const first = new Date(p.y, p.m + n, 1);
  const y = first.getFullYear();
  const m = first.getMonth();
  return { y, m, d: Math.min(p.d, daysIn(y, m)) };
}

type Day = { y: number; m: number; d: number };
type Place = { left: number; width: number; top: number; maxHeight: number };

/** The calendar card, placed next to its field. Shown while open (each opening starts fresh). */
function CalendarCard({
  anchor,
  value,
  min,
  max,
  rangeStart,
  rangeEnd,
  label,
  onPick,
  onDismiss,
}: {
  /** The field it opens next to; a click on the field doesn't count as a click elsewhere. */
  anchor: RefObject<HTMLElement | null>;
  value: string;
  /** First / last day that can be picked ("YYYY-MM-DD"), like a date field's min and max. */
  min?: string;
  max?: string;
  rangeStart?: string;
  rangeEnd?: string;
  label: string;
  /** A day ("YYYY-MM-DD"), or "" for Clear. */
  onPick: (iso: string) => void;
  /** Closed without picking: Escape (true: the keyboard focus goes back to the field) or a click elsewhere (false). */
  onDismiss: (backToField: boolean) => void;
}) {
  const picked = parse(value);
  const today = todayParts();
  const [focus, setFocus] = useState<Day>(() => picked ?? today);
  const [place, setPlace] = useState<Place>();
  const card = useRef<HTMLDivElement>(null);
  const id = useId();
  // The latest onDismiss, for the click listener below (added once).
  const dismiss = useRef(onDismiss);
  useLayoutEffect(() => {
    dismiss.current = onDismiss;
  });

  // Hari's rule: the calendar opens to the LEFT of the field, centred on it, so the field (and its icon) stays in view;
  // kept fully on screen. Where there is no room on the left (a phone), it opens under the field if it fits, else
  // above, else slid just enough to stay on screen. Uses the calendar's real height; very short screens scroll inside.
  useLayoutEffect(() => {
    const measure = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const gap = 12;
      const width = Math.min(320, window.innerWidth - gap * 2);
      const maxHeight = window.innerHeight - gap * 2;
      const h = Math.min(card.current?.scrollHeight ?? 400, maxHeight);
      const fitTop = (t: number) => Math.max(gap, Math.min(t, window.innerHeight - gap - h));
      if (r.left - 10 - width >= gap) {
        setPlace({ left: r.left - 10 - width, width, top: fitTop(r.top + r.height / 2 - h / 2), maxHeight });
        return;
      }
      const left = Math.max(gap, Math.min(r.left, window.innerWidth - width - gap));
      let top: number;
      if (r.bottom + 6 + h <= window.innerHeight - gap) top = r.bottom + 6;
      else if (r.top - 6 - h >= gap) top = r.top - 6 - h;
      else if (r.height + 6 + h <= window.innerHeight - gap * 2) {
        // Fits neither way (a phone, field mid-screen): scroll the field to the top; the scroll re-places it below.
        window.scrollBy({ top: r.top - gap });
        top = gap + r.height + 6;
      } else top = Math.max(gap, window.innerHeight - gap - h);
      setPlace({ left, width, top, maxHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [anchor]);

  // A click anywhere else closes it.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!anchor.current?.contains(t) && !card.current?.contains(t)) dismiss.current(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [anchor]);

  // The highlighted day takes the keyboard focus (after opening and after every arrow key).
  useEffect(() => {
    if (place) card.current?.querySelector<HTMLButtonElement>(`[data-day="${toIso(focus.y, focus.m, focus.d)}"]`)?.focus({ preventScroll: true });
  }, [place, focus]);

  const onGridKey = (e: React.KeyboardEvent) => {
    const moves: Record<string, () => Day> = {
      ArrowLeft: () => shift(focus, -1),
      ArrowRight: () => shift(focus, 1),
      ArrowUp: () => shift(focus, -7),
      ArrowDown: () => shift(focus, 7),
      PageUp: () => shiftMonth(focus, -1),
      PageDown: () => shiftMonth(focus, 1),
      Home: () => shift(focus, -weekday(focus.y, focus.m, focus.d)),
      End: () => shift(focus, 6 - weekday(focus.y, focus.m, focus.d)),
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      setFocus(move());
    }
  };
  const onCardKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      // Close only the calendar, not the dialog it sits in.
      e.preventDefault();
      e.stopPropagation();
      onDismiss(true);
    }
  };

  const range = rangeStart && rangeEnd && rangeStart < rangeEnd ? [rangeStart, rangeEnd] : null;
  /** Outside the field's min / max: shown faded and can't be picked (like the browser's calendar). */
  const blocked = (iso: string) => (!!min && iso < min) || (!!max && iso > max);
  const lead = weekday(focus.y, focus.m, 1);
  const count = daysIn(focus.y, focus.m);
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const todayIso = toIso(today.y, today.m, today.d);

  return createPortal(
    <div
      ref={card}
      role="dialog"
      aria-label={`${label}: choose a date`}
      onKeyDown={onCardKey}
      className={`design-date-calendar design-glass-menu fixed z-[90] overflow-y-auto p-4! text-sm text-ink ${designFont}`}
      // First drawn hidden so its height can be measured, then placed.
      style={place ? { left: place.left, width: place.width, top: place.top, maxHeight: place.maxHeight, borderRadius: 24 } : { left: 0, top: 0, width: 320, visibility: "hidden", borderRadius: 24 }}
    >
      <div className="design-date-header mb-3 flex items-center justify-between gap-2">
        <p className="text-lg font-semibold tracking-tight" id={`${id}-month`} aria-live="polite">
          {MONTHS[focus.m]} {focus.y}
        </p>
        <div className="flex gap-1.5">
          <button type="button" aria-label="Previous month" onClick={() => setFocus(shiftMonth(focus, -1))} className="design-date-nav flex h-8 w-8 items-center justify-center rounded-full bg-ui-accent-soft hover:bg-ui-accent hover:text-ui-accent-ink">
            <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 4L6 8l4 4" />
            </svg>
          </button>
          <button type="button" aria-label="Next month" onClick={() => setFocus(shiftMonth(focus, 1))} className="design-date-nav flex h-8 w-8 items-center justify-center rounded-full bg-ui-accent-soft hover:bg-ui-accent hover:text-ui-accent-ink">
            <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 4l4 4-4 4" />
            </svg>
          </button>
        </div>
      </div>
      <div role="grid" aria-labelledby={`${id}-month`} onKeyDown={onGridKey} className="design-date-grid grid grid-cols-7 gap-y-1 text-center">
        {WEEKDAYS.map((w) => (
          <span key={w} role="columnheader" className="pb-1 text-xs font-medium text-ink-muted">
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (d == null) return <span key={`blank-${i}`} aria-hidden />;
          const iso = toIso(focus.y, focus.m, d);
          const col = i % 7;
          const isPicked = iso === value;
          const off = blocked(iso);
          const inRange = range ? iso >= range[0] && iso <= range[1] : false;
          const bandStart = inRange && (iso === range![0] || col === 0 || d === 1);
          const bandEnd = inRange && (iso === range![1] || col === 6 || d === count);
          return (
            <span key={iso} role="gridcell" className={`design-date-cell flex justify-center py-0.5 ${inRange ? "bg-[var(--ui-status-todo)]" : ""} ${bandStart ? "rounded-l-full" : ""} ${bandEnd ? "rounded-r-full" : ""}`}>
              <button
                type="button"
                data-day={iso}
                tabIndex={d === focus.d ? 0 : -1}
                aria-pressed={isPicked}
                aria-disabled={off || undefined}
                aria-label={`${WEEKDAY_NAMES[col]} ${d} ${MONTHS[focus.m]} ${focus.y}`}
                onClick={() => !off && onPick(iso)}
                className={`design-date-day flex h-9 w-9 items-center justify-center rounded-full tabular-nums transition-colors ${
                  isPicked
                    ? "bg-ui-accent font-semibold text-ui-accent-ink shadow-[0_6px_16px_-6px_rgba(140,198,63,0.7)]"
                    : off
                      ? "cursor-not-allowed text-ink-muted opacity-40"
                      : iso === todayIso
                        ? "font-semibold ring-1 ring-ui-accent hover:bg-ui-accent-soft"
                        : "hover:bg-ui-accent-soft"
                }`}
              >
                {d}
              </button>
            </span>
          );
        })}
      </div>
      <div className="design-date-footer mt-3 flex items-center justify-between border-t border-[var(--ui-glass-edge)] pt-3 text-sm">
        <button type="button" onClick={() => onPick("")} className="rounded-full px-3 py-1 text-ink-muted hover:bg-ui-accent-soft hover:text-ink">
          Clear
        </button>
        <button type="button" disabled={blocked(todayIso)} onClick={() => onPick(todayIso)} className="rounded-full px-3 py-1 font-medium hover:bg-ui-accent-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent">
          Today
        </button>
      </div>
    </div>,
    document.body,
  );
}

export function DesignDate({
  value,
  onChange,
  className = "",
  title,
  rangeStart,
  rangeEnd,
  placeholder = "Select date",
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  title?: string;
  rangeStart?: string;
  rangeEnd?: string;
  placeholder?: string;
  "aria-label": string;
}) {
  const picked = parse(value);
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);

  const close = (backToField: boolean) => {
    setOpen(false);
    if (backToField) field.current?.focus();
  };
  const pick = (iso: string) => {
    close(true);
    if (iso !== value) onChange(iso);
  };
  const label = picked ? `${pad(picked.d)} ${SHORT_MONTHS[picked.m]} ${picked.y}` : "";

  return (
    <>
      <button
        ref={field}
        type="button"
        aria-label={label ? `${ariaLabel}: ${label}` : ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`design-date-button flex items-center justify-between gap-2 text-left ${className}`}
        data-value={value}
      >
        <span className={`min-w-0 truncate ${label ? "" : "text-ink-muted"}`}>{label || placeholder}</span>
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4.5" width="14" height="12.5" rx="3" />
          <path d="M3 8.5h14M7 2.75v3.5M13 2.75v3.5" />
        </svg>
      </button>
      {open && <CalendarCard anchor={field} value={value} rangeStart={rangeStart} rangeEnd={rangeEnd} label={ariaLabel} onPick={pick} onDismiss={close} />}
    </>
  );
}

/** A plain date field this calendar can open for (not switched off or read-only). */
function dateField(t: EventTarget | null): HTMLInputElement | null {
  return t instanceof HTMLInputElement && t.type === "date" && !t.disabled && !t.readOnly ? t : null;
}

/** The field's name for screen readers: its aria-label, its <label>, its title, else "Date". */
function fieldName(input: HTMLInputElement) {
  return input.getAttribute("aria-label") || input.labels?.[0]?.textContent?.trim() || input.title || "Date";
}

/** Writes the picked day into a plain date field as if it was typed, so the page's own change handler runs as before. */
function typeInto(input: HTMLInputElement, iso: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, iso);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Mounted once in the app frame (new design only): every plain <input type="date"> on the page opens our calendar
 * instead of the browser's own. A click (or a tap) on the field opens it, and a second click closes it.
 */
export function DesignDatePicker() {
  const [target, setTarget] = useState<HTMLInputElement | null>(null);
  const [opens, setOpens] = useState(0);
  const anchor = useRef<HTMLInputElement | null>(null);
  const byTouch = useRef(false);

  useEffect(() => {
    let touchStart: { x: number; y: number } | null = null;
    let touchedAt = 0;
    const open = (input: HTMLInputElement, touch: boolean) => {
      anchor.current = input;
      byTouch.current = touch;
      setOpens((n) => n + 1);
      setTarget((current) => (current === input ? null : input));
    };
    // Mouse: no typing cursor and no browser calendar; ours opens on the click.
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0 && dateField(e.target)) e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      const input = dateField(e.target);
      if (!input) return;
      e.preventDefault();
      if (Date.now() - touchedAt > 700) open(input, false);
    };
    // Touch (phones): a tap opens ours, with no phone keyboard or date wheel; a swipe that starts on the field scrolls.
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      touchStart = dateField(e.target) && t ? { x: t.clientX, y: t.clientY } : null;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const input = dateField(e.target);
      const t = e.changedTouches[0];
      if (!input || !touchStart || !t || !e.cancelable) return;
      if (Math.abs(t.clientX - touchStart.x) > 10 || Math.abs(t.clientY - touchStart.y) > 10) return;
      e.preventDefault();
      touchedAt = Date.now();
      open(input, true);
    };
    // Keyboard: Alt+Down or F4 opens it, as they open the browser's calendar.
    const onKeyDown = (e: KeyboardEvent) => {
      const input = dateField(e.target);
      if (input && ((e.altKey && e.key === "ArrowDown") || e.key === "F4")) {
        e.preventDefault();
        open(input, false);
      }
    };
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    document.addEventListener("touchend", onTouchEnd, { capture: true, passive: false });
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("touchstart", onTouchStart, true);
      document.removeEventListener("touchend", onTouchEnd, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const close = (backToField: boolean) => {
    setTarget(null);
    // Back to the field for keyboard and mouse users (on a phone that would pop up its keyboard, so not there).
    if (backToField && !byTouch.current) anchor.current?.focus({ preventScroll: true });
  };
  const pick = (iso: string) => {
    const input = anchor.current;
    close(true);
    if (input && iso !== input.value) typeInto(input, iso);
  };

  if (!target) return null;
  return <CalendarCard key={opens} anchor={anchor} value={target.value} min={target.min || undefined} max={target.max || undefined} label={fieldName(target)} onPick={pick} onDismiss={close} />;
}
