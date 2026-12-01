"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { signedInHint } from "@/lib/signed-in";

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener("pageshow", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("pageshow", onChange);
  };
};

/** Public header: "Sign in", or, for someone still signed in (they came here with Back, for example), the CRM icon
 *  (with the word "CRM" when `signedInLabel` is given) that opens the app, and a glossy "CRM Workspace" tag on hover. */
export function SignInLink({ className, icon, signedInIcon, signedInClassName, signedInLabel }: { className?: string; icon?: ReactNode; signedInIcon?: ReactNode; signedInClassName?: string; signedInLabel?: string }) {
  const signedIn = useSyncExternalStore(subscribe, signedInHint, () => false);
  if (signedIn && signedInIcon)
    return (
      <Link href="/start" prefetch={false} className={signedInClassName ?? className} aria-label="CRM Workspace" data-tooltip="CRM Workspace">
        {signedInIcon}
        {signedInLabel}
      </Link>
    );
  return (
    <Link href={signedIn ? "/start" : "/sign-in"} prefetch={false} className={className}>
      {icon}
      {signedIn ? "CRM" : "Sign in"}
    </Link>
  );
}
