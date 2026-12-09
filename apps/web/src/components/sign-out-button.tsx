"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SignOut } from "@phosphor-icons/react";
import { api, setSigningOut } from "@/lib/api";
import { outfit } from "@/lib/design-font";
import { clearSignedIn } from "@/lib/signed-in";
import { forgetBrowserAlerts } from "@/lib/web-push";

async function signOutNow() {
  // This browser stops getting this person's pop-up alerts once they sign out.
  await forgetBrowserAlerts();
  // From here a background check being refused is expected, not an ended session.
  setSigningOut(true);
  try {
    await api.auth.logout();
  } catch (e) {
    setSigningOut(false);
    throw e;
  }
  clearSignedIn();
  // A full page load, replacing this page: nothing of theirs stays in memory, and Back does not bring it back.
  window.location.replace(new URL("/sign-in", window.location.origin).href);
}

/**
 * className: v54 redesign preview passes its own look; the sign-out itself is the same.
 * confirm (Hari, 8 Dec, new-look sidebar): first a glossy pop-up in the middle of the screen asks "Are you sure you want
 * to sign out?"; Sign out there signs out, Cancel (or Esc, or a click outside) closes it.
 */
export function SignOutButton({ className = "py-2 text-xs md:mt-2 md:py-0 text-ink-muted underline hover:text-ink", children = "Sign out", title, confirm = false }: { className?: string; children?: React.ReactNode; title?: string; confirm?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!asking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && setAsking(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking, busy]);

  const confirmSignOut = async () => {
    setBusy(true);
    try {
      await signOutNow();
    } catch (e) {
      setBusy(false);
      throw e;
    }
  };

  return (
    <>
      <button className={className} title={title} aria-label={title} onClick={confirm ? () => setAsking(true) : signOutNow}>
        {children}
      </button>
      {asking &&
        createPortal(
          <div className={`sign-out-confirm-overlay fixed inset-0 z-[90] flex items-center justify-center px-4 ${outfit.className}`} onMouseDown={() => !busy && setAsking(false)} data-testid="sign-out-confirm">
            <div role="alertdialog" aria-modal="true" aria-labelledby="sign-out-confirm-title" onMouseDown={(e) => e.stopPropagation()} className="sign-out-confirm-card w-full max-w-sm rounded-[28px] p-6 text-center">
              <span className="sign-out-confirm-icon mx-auto flex h-14 w-14 items-center justify-center rounded-full" aria-hidden>
                <SignOut size={26} weight="duotone" />
              </span>
              <p id="sign-out-confirm-title" className="sign-out-confirm-title mt-4 text-lg font-semibold">
                Are you sure you want to sign out?
              </p>
              <div className="mt-6 flex gap-3">
                <button type="button" autoFocus onClick={() => setAsking(false)} disabled={busy} className="sign-out-confirm-cancel h-11 flex-1 rounded-full text-sm font-medium disabled:opacity-60">
                  Cancel
                </button>
                <button type="button" onClick={confirmSignOut} disabled={busy} className="sign-out-confirm-yes h-11 flex-1 rounded-full text-sm font-semibold disabled:opacity-60">
                  {busy ? "Signing out…" : "Sign out"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
