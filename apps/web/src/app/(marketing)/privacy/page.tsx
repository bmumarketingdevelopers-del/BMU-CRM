import { DATA_REQUEST_DAYS, PRIVACY_NOTICE, PRIVACY_NOTICE_VERSION } from "@bmu/shared";
import { Database, PaperPlaneTilt, ShieldCheck } from "@phosphor-icons/react/dist/ssr";
import { GlassWaves } from "@/components/home/glass-waves";
import { outfit } from "@/lib/design-font";
import { PrivacyRequestForm } from "./request-form";

export const metadata = { title: "Privacy notice | BMU Marketing" };

export default function PrivacyPage() {
  return (
    // v55 (Hari, 1 Dec 2026): the Services page's glossy look (design only; globals.css section 31, svc-*). Same text.
    <main className={`svc-page mx-auto w-full max-w-4xl flex-1 px-4 py-12 ${outfit.variable} ${outfit.className}`} style={{ "--font-albert-sans": "var(--font-outfit)" } as React.CSSProperties}>
      <GlassWaves />
      <h1 className="svc-title font-display text-3xl">Privacy notice</h1>
      <p className="mt-2 text-ink-muted">
        How BMU Marketing uses your personal data, under India&apos;s Digital Personal Data Protection Act, 2023. Version {PRIVACY_NOTICE_VERSION}.
      </p>

      <section className="svc-card mt-8">
      <h2 className="svc-card-title text-xl font-semibold">
        <span aria-hidden className="svc-card-icon">
          <Database size={20} weight="duotone" />
        </span>
        What we keep, why, and for how long
      </h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              <th className="px-3 py-2">Data</th>
              <th className="px-3 py-2">Why</th>
              <th className="px-3 py-2">How long</th>
            </tr>
          </thead>
          <tbody>
            {PRIVACY_NOTICE.map((r) => (
              <tr key={r.data} className="border-b border-border align-top">
                <td className="px-3 py-3 font-medium">{r.data}</td>
                <td className="px-3 py-3">{r.purpose}</td>
                <td className="px-3 py-3 text-ink-muted">{r.kept}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </section>

      <section className="svc-card mt-6 pb-6">
      <h2 className="svc-card-title text-xl font-semibold">
        <span aria-hidden className="svc-card-icon">
          <ShieldCheck size={20} weight="duotone" />
        </span>
        Your rights
      </h2>
      <ul className="privacy-rights-list mt-4 space-y-2 text-sm">
        <li>Ask for a copy of the personal data we hold about you.</li>
        <li>Ask us to correct or complete it.</li>
        <li>Ask us to delete it, unless the law makes us keep it (for example invoices for GST).</li>
        <li>Withdraw consent for marketing or WhatsApp updates at any time. Withdrawing is as easy as giving it.</li>
        <li>Complain to the Data Protection Board of India if you are not happy with our answer.</li>
      </ul>
      <p className="mt-4 text-sm text-ink-muted">We answer every request within {DATA_REQUEST_DAYS} days.</p>
      </section>

      <section className="svc-card mt-6 pb-6">
      <h2 className="svc-card-title text-xl font-semibold">
        <span aria-hidden className="svc-card-icon">
          <PaperPlaneTilt size={20} weight="duotone" />
        </span>
        Make a request
      </h2>
      <div className="mt-4">
        <PrivacyRequestForm />
      </div>
      </section>
    </main>
  );
}
