"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NotificationView } from "@bmu/shared";
import { api } from "@/lib/api";
import { browserAlertsSupported, syncBrowserAlerts } from "@/lib/web-push";
import { when } from "@/components/request-bits";
import { useLiveChanges } from "@/lib/live";

/**
 * In-app notifications. v13: new ones appear at once (live updates); still checks every 30 seconds as a fallback. Every
 * item deep-links to the exact screen. v44: also keeps this browser's notifications (Web Push) linked to who is signed in,
 * and offers to turn them on until the person has decided.
 */
/** look "top" (v54 redesign preview): a round glass button in the top bar; the list opens at the right as a glass card. */
export function NotificationBell({ look = "sidebar" }: { look?: "sidebar" | "top" }) {
  const top = look === "top";
  const [data, setData] = useState<{ unread: number; items: NotificationView[] }>();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname() ?? "";
  const [askPush, setAskPush] = useState(false);

  const refresh = useCallback(() => {
    api.notifications.list().then(setData, () => {});
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30_000);
    return () => clearInterval(t);
  }, [refresh]);
  useLiveChanges(refresh, ["Notification"]);

  useEffect(() => {
    void syncBrowserAlerts().finally(() => setAskPush(browserAlertsSupported() && Notification.permission === "default"));
  }, []);
  const profile = path.startsWith("/client") ? "/client/profile" : path.startsWith("/creator") ? "/creator/profile" : "/team/profile";

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const unread = data?.unread ?? 0;
  // v63: "Mark all read" clears the list too; ✕ or a swipe clears one. They leave at once and the server catches up.
  const clearAll = () => {
    setData({ unread: 0, items: [] });
    api.notifications.dismiss("all").then(setData, refresh);
  };
  const dismissOne = (id: string) => {
    setData((d) => (d ? { unread: Math.max(0, d.unread - (d.items.some((n) => n.id === id && !n.read) ? 1 : 0)), items: d.items.filter((n) => n.id !== id) } : d));
    api.notifications.dismiss([id]).then(setData, refresh);
  };
  const markOne = (id: string) => api.notifications.read([id]).then(setData, () => {});

  return (
    <div ref={box} className="relative">
      <button
        aria-label={unread ? `${unread} unread notifications` : "Notifications"}
        onClick={() => (setOpen((o) => !o), refresh())}
        className={top ? "top-bell-button relative flex h-9 w-9 items-center justify-center rounded-full border border-[var(--ui-glass-border)] bg-[var(--ui-glass)] text-ui-pill-ink shadow-[var(--ui-glass-shadow)] backdrop-blur-xl hover:bg-ui-accent-soft" : "relative flex h-9 w-9 items-center justify-center text-ink-muted hover:bg-canvas hover:text-ink"}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red px-1 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className={top ? "top-bell-list design-glass-menu fixed left-4 right-4 top-16 z-50 text-ink sm:left-auto sm:right-6 sm:w-80" : "fixed left-4 right-4 top-16 z-50 border border-border bg-surface-raised text-ink shadow-xl sm:left-auto sm:right-4 sm:w-80 md:left-[15.5rem] md:right-auto md:top-4"}>
          <div className="flex items-center justify-between border-b border-border px-3 py-2 text-sm">
            <span className="font-semibold">Notifications</span>
            {!!data?.items.length && (
              <button className="text-xs underline" onClick={clearAll} data-testid="notifications-clear-all">
                {unread > 0 ? "Mark all read" : "Clear all"}
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-border overflow-x-hidden overflow-y-auto text-sm">
            {data?.items.map((n) => (
              <NotificationRow key={n.id} n={n} onOpen={() => (markOne(n.id), setOpen(false))} onDismiss={() => dismissOne(n.id)} />
            ))}
            {data && data.items.length === 0 && <li className="px-3 py-6 text-center text-ink-muted">You&apos;re all caught up.</li>}
          </ul>
          {askPush && (
            <Link href={profile} onClick={() => setOpen(false)} className="block border-t border-border px-3 py-2 text-xs text-ink-muted hover:bg-canvas/50 hover:text-ink link-arrow">
              Get these as pop-ups even when BMU Hub is closed. Turn on browser notifications<span className="classic-only"> →</span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** v63: how far (px) a finger must swipe a notification left or right to clear it. */
const SWIPE_CLEAR_PX = 80;

/**
 * v63: one notification. Tap opens it (and marks it read); ✕ clears it; on a touch screen, swiping it left or right
 * past SWIPE_CLEAR_PX slides it away and clears it (a shorter swipe springs back). Up/down still scrolls the list.
 */
function NotificationRow({ n, onOpen, onDismiss }: { n: NotificationView; onOpen: () => void; onDismiss: () => void }) {
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState<0 | 1 | -1>(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; id: number; horizontal: boolean | null } | null>(null);
  const swiped = useRef(false);

  const leave = (dir: 1 | -1) => {
    setLeaving(dir);
    setTimeout(onDismiss, 180);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, horizontal: null };
    swiped.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    // Decide once whether this is a sideways swipe or the list scrolling.
    if (d.horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
      d.horizontal = Math.abs(mx) > Math.abs(my);
      if (d.horizontal) {
        // Keep following the finger even if it slides off the row.
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setDragging(true);
      }
    }
    if (!d.horizontal) return;
    swiped.current = true;
    setDx(mx);
  };
  const onPointerEnd = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d?.horizontal) return;
    if (Math.abs(dx) >= SWIPE_CLEAR_PX) leave(dx > 0 ? 1 : -1);
    else setDx(0);
  };

  const inner = (
    <>
      <p className={`${n.read ? "" : "font-semibold"} ${n.critical && !n.read ? "text-red" : ""}`}>{n.title}</p>
      {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{n.body}</p>}
      <p className="mt-0.5 text-[11px] text-ink-muted">{when.format(new Date(n.at))}</p>
    </>
  );
  const offset = leaving ? `${leaving * 110}%` : `${dx}px`;
  return (
    <li
      className={`relative touch-pan-y select-none ${n.read ? "" : "bg-green/5"}`}
      style={{ transform: `translateX(${offset})`, opacity: leaving ? 0 : 1 - Math.min(0.6, Math.abs(dx) / 300), transition: dragging ? "none" : "transform 180ms ease, opacity 180ms ease" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      // A swipe is not a tap: don't open the notification at the end of one.
      onClickCapture={(e) => {
        if (swiped.current) {
          e.preventDefault();
          e.stopPropagation();
          swiped.current = false;
        }
      }}
      data-testid="notification-row"
    >
      {n.link ? (
        <Link href={n.link} className="block py-2 pr-9 pl-3 hover:bg-canvas/50" onClick={onOpen} draggable={false}>
          {inner}
        </Link>
      ) : (
        <div className="py-2 pr-9 pl-3">{inner}</div>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          leave(1);
        }}
        className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-canvas hover:text-ink"
        aria-label={`Clear notification: ${n.title}`}
        title="Clear"
        data-testid="notification-dismiss"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </li>
  );
}
