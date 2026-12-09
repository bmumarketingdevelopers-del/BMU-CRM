import Image from "next/image";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { GlassWaves } from "@/components/home/glass-waves";
import { Logo } from "@/components/logo";
import { outfit } from "@/lib/design-font";
import { serverApi } from "@/lib/session";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in | BMU Marketing" };

export default async function SignInPage() {
  // Still signed in (came here from the public site, a bookmark…): the form takes them straight back in, no new code.
  const me = (await cookies()).has("bmu_session") ? await (await serverApi()).auth.me().catch(() => undefined) : undefined;
  return (
    // v55 (Hari, 1 Dec 2026): one glossy card on its own (the public header and footer are hidden on this page): our
    // character on the left over a faded "CRM WORKSPACE", the sign-in form on the right. Design only; the form is
    // unchanged (globals.css section 31, signin-*).
    <main className={`signin-page flex flex-1 items-center justify-center px-4 py-8 sm:px-8 ${outfit.variable} ${outfit.className}`} style={{ "--font-albert-sans": "var(--font-outfit)" } as React.CSSProperties}>
      <GlassWaves />
      <div className="signin-shell grid w-full max-w-[72rem] lg:grid-cols-[1.05fr_1fr]">
        {/* Hari, 8 Dec: the picture shows on phone and tablet too (a compact card above the form). */}
        <div aria-hidden className="signin-art-panel flex">
          <span className="signin-art-word">CRM WORKSPACE</span>
          {/* Hari's picture (three people at a table), background removed. */}
          <Image src="/sign-in/team-scene-clean.png" alt="" width={590} height={440} className="signin-art-scene" priority />
        </div>
        <div className="signin-form-side">
          <div className="mx-auto w-full max-w-md">
            <Logo size={36} seeThrough />
            <h1 className="font-display mt-8 text-3xl sm:text-4xl">Sign in</h1>
            <p className="mt-3 mb-10 text-ink-muted">Use the email or mobile number BMU has on file. We&apos;ll send you a 6-digit code.</p>
            <Suspense>
              <SignInForm me={me} />
            </Suspense>
          </div>
        </div>
      </div>
    </main>
  );
}
