"use client";

/**
 * v80: "Back" that returns to the page you came from (e.g. Client 360 → Work → a task → Back lands on Work again).
 * Opened from outside the app (a notification email, a new tab), there is no page to go back to: it opens `href`.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

export function BackLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // new tab / window: follow the link
        // In-app moves don't change document.referrer: it is empty or this site unless the visit began on another site.
        const ref = document.referrer;
        const fromApp = window.history.length > 1 && (!ref || ref.startsWith(window.location.origin));
        if (!fromApp) return;
        e.preventDefault();
        router.back();
      }}
    >
      {children}
    </Link>
  );
}
