import { getServices } from "@/lib/api";
import { GlassWaves } from "@/components/home/glass-waves";
import { outfit } from "@/lib/design-font";
import { PackageBuilder } from "./package-builder";

export const metadata = { title: "Package builder | BMU Marketing" };
export const revalidate = 60;

export default async function PackageBuilderPage() {
  const { data } = await getServices();
  return (
    // v55 (Hari, 1 Dec 2026): the Services page's glossy look (design only; globals.css section 31, svc-* and pkg-*).
    <main className={`svc-page pkg-page mx-auto w-full max-w-6xl flex-1 px-4 py-12 ${outfit.variable} ${outfit.className}`} style={{ "--font-albert-sans": "var(--font-outfit)" } as React.CSSProperties}>
      <GlassWaves />
      <h1 className="svc-title font-display text-3xl">Build your package</h1>
      <p className="mt-2 text-ink-muted">
        Pick services and a tier for each. Choose a full bundle and you save 10% automatically. GST (18%) is shown separately.
      </p>
      <PackageBuilder services={data} />
    </main>
  );
}
