import Link from "next/link";
import type { ComponentType } from "react";
import { ArrowRight, Code, PenNib, Play, Sparkle, TrendUp, UsersFour, UsersThree } from "@phosphor-icons/react/dist/ssr";
import type { IconProps } from "@phosphor-icons/react";
import { outfit } from "@/lib/design-font";
import { formatINR } from "@bmu/shared";
import { getServices } from "@/lib/api";
import { GlassWaves } from "@/components/home/glass-waves";

export const metadata = { title: "Services | BMU Marketing" };

// Re-read the catalogue from the API at most once a minute.
export const revalidate = 60;

/** An icon for each service group (by its name), in the dashboard's icon style. */
function trackIcon(track: string): ComponentType<IconProps> {
  if (/marketing|visibility/i.test(track)) return TrendUp;
  if (/web/i.test(track)) return Code;
  if (/social/i.test(track)) return UsersThree;
  if (/ugc|creator/i.test(track)) return UsersFour;
  if (/content|production|video/i.test(track)) return Play;
  if (/brand|design/i.test(track)) return PenNib;
  return Sparkle;
}

const billingLabel: Record<string, string> = { monthly: "/ month", one_time: "one time", per_unit: "per unit" };

export default async function ServicesPage() {
  const { data, live } = await getServices();
  const tracks = Map.groupBy(data, (s) => s.track);

  return (
    // v55 (Hari, 1 Dec 2026): the dashboard's glossy look (design only; globals.css section 31, svc-*).
    <main className={`svc-page mx-auto w-full max-w-6xl flex-1 px-4 py-12 ${outfit.variable} ${outfit.className}`} style={{ "--font-albert-sans": "var(--font-outfit)" } as React.CSSProperties}>
      <GlassWaves />
      <h1 className="svc-title font-display text-3xl">Services</h1>
      <p className="mt-2 text-ink-muted">All prices exclude GST (18%), which is shown separately on every invoice.</p>
      {!live && (
        <p className="mt-4 border border-amber bg-amber/20 px-4 py-2 text-sm">
          Showing the built-in 2026 catalogue because the API isn&apos;t running. Start it with{" "}
          <code>pnpm dev</code>.
        </p>
      )}

      {[...tracks.entries()].map(([track, list]) => {
        const Icon = trackIcon(track);
        return (
        <section key={track} id={encodeURIComponent(track)} className="svc-card mt-8">
          <h2 className="svc-card-title text-xl font-semibold">
            <span aria-hidden className="svc-card-icon">
              <Icon size={20} weight="duotone" />
            </span>
            {track}
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse bg-surface-raised text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                  <th className="px-4 py-2">Service</th>
                  <th className="px-4 py-2">Starter</th>
                  <th className="px-4 py-2">Growth</th>
                  <th className="px-4 py-2">Premium</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} className="border-b border-border">
                    <td className="px-4 py-3 font-medium">{s.name}</td>
                    {["starter", "growth", "premium"].map((tier) => {
                      const t = s.tiers.find((x) => x.tier === tier);
                      return (
                        <td key={tier} className="px-4 py-3">
                          {t ? formatINR(t.pricePaise) : "-"}{" "}
                          <span className="text-ink-muted">{billingLabel[s.billingType]}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        );
      })}

      <Link href="/enquiry" className="home-button home-button-green mt-10">
        Get a proposal
        <ArrowRight size={16} weight="bold" aria-hidden />
      </Link>
    </main>
  );
}
