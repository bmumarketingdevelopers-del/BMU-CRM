import Link from "next/link";
import type { ComponentType } from "react";
import { formatINR, groupServicesByTrack, rupeesToPaise } from "@bmu/shared";
import {
  ArrowRight,
  Barbell,
  Bed,
  Buildings,
  Car,
  ChartBar,
  Code,
  FirstAidKit,
  ForkKnife,
  GraduationCap,
  MagicWand,
  MapPin,
  PenNib,
  Play,
  Plus,
  QrCode,
  Rocket,
  ShoppingBag,
  Sparkle,
  Star,
  TrendUp,
  UsersFour,
  UsersThree,
} from "@phosphor-icons/react/dist/ssr";
import type { IconProps } from "@phosphor-icons/react";
import { ChromeGlassHero } from "@/components/home/chrome-glass-hero";
import { outfit } from "@/lib/design-font";
import { EnquiryPopupButton } from "@/components/home/enquiry-popup";

// Copy and structure follow bmumarketing.in. Look (v55, Hari, 30 Nov 2026): the Team app's new design (navy, green,
// sky blue, glossy glass, Outfit), light and dark; layout after Hari's sample. Styles: globals.css section 31 (home-*).
type Icon = ComponentType<IconProps>;

const stats: { value: string; label: string; icon: Icon }[] = [
  { value: "140+", label: "Brands launched", icon: Rocket },
  { value: "₹38Cr", label: "Ad spend managed", icon: ChartBar },
  { value: "909", label: "Cities served", icon: MapPin },
  { value: "4.9", label: "Average client rating", icon: Star },
];

const products: { name: string; text: string; icon: Icon }[] = [
  { name: "Smart Review", text: "Collect and answer reviews from one place, with QR at the counter.", icon: Star },
  { name: "BMU Creators", text: "Brief, book and pay creators, with every post tracked.", icon: UsersThree },
  { name: "BMU AI Studio", text: "On-brand creative and copy, drafted fast and checked by people.", icon: MagicWand },
  { name: "Real Estate Suite", text: "Launch pages, lead capture and site-visit follow-up for projects.", icon: Buildings },
  { name: "BMU QR", text: "Order the hardware, unlock the software: menus, reviews, offers.", icon: QrCode },
];

const industries: { name: string; icon: Icon }[] = [
  { name: "Real Estate", icon: Buildings },
  { name: "Restaurants & Cafes", icon: ForkKnife },
  { name: "Hotels & Resorts", icon: Bed },
  { name: "Hospitals & Clinics", icon: FirstAidKit },
  { name: "Schools & Colleges", icon: GraduationCap },
  { name: "Ecommerce & D2C", icon: ShoppingBag },
  { name: "Automobile", icon: Car },
  { name: "Fitness & Beauty", icon: Barbell },
];

const faqs = [
  { q: "How does a project run?", a: "Five clear milestones: requirements, plan approval, production, your review, and final delivery. You see where things are at any time in the client app." },
  { q: "How do approvals work?", a: "You approve the plan and every draft in writing inside the app. Comments can be pinned to the exact spot on a design or the exact second of a video." },
  { q: "What if I need something extra?", a: "Raise an extra request. We send a clear quote, and nothing starts until you approve it." },
  { q: "How is billing handled?", a: "Monthly services are billed in advance; projects are 50% to start and 50% before handover. GST at 18% is always shown separately." },
];

/** An icon for each service group (by its name), so the grid reads at a glance. */
function trackIcon(track: string): Icon {
  if (/marketing|visibility/i.test(track)) return TrendUp;
  if (/web/i.test(track)) return Code;
  if (/social/i.test(track)) return UsersThree;
  if (/ugc|creator/i.test(track)) return UsersFour;
  if (/content|production|video/i.test(track)) return Play;
  if (/brand|design/i.test(track)) return PenNib;
  return Sparkle;
}

export default function Home() {
  const tracks = [...groupServicesByTrack().entries()].map(([track, list]) => {
    const from = Math.min(...list.flatMap((s) => Object.values(s.tiers as Record<string, number>)));
    return { track, list, from };
  });

  return (
    <main className={`home-page flex-1 ${outfit.variable} ${outfit.className}`} style={{ "--font-albert-sans": "var(--font-outfit)" } as React.CSSProperties}>
      {/* 1. Hero: the headline on the left (two lines), the glass and chrome scene on the right, behind it. */}
      <section className="home-hero">
        <HeroStreaks />
        <div className="relative mx-auto max-w-[82rem] px-5 sm:px-8">
          <div className="home-hero-copy relative z-10">
            <p className="home-hero-eyebrow">
              Performance marketing <span aria-hidden className="home-hero-eyebrow-dot" /> Bengaluru
            </p>
            <h1 className="home-hero-title font-display">
              <span className="lg:block">Building smarter growth systems </span>
              <span className="lg:block">
                for performance marketing<span className="home-hero-title-dot">.</span>
              </span>
            </h1>
            <p className="home-hero-lead">Strategy, creative, AI, technology and performance together to turn attention into meaningful business growth.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <EnquiryPopupButton className="home-button home-button-navy">
                Book a free consultation
                <ArrowRight size={16} weight="bold" aria-hidden />
              </EnquiryPopupButton>
              <Link href="/services" className="home-button home-button-glass">
                See the work
                <span aria-hidden className="home-play-bubble">
                  <Play size={11} weight="fill" />
                </span>
              </Link>
            </div>
          </div>
          <ChromeGlassHero />
        </div>

        {/* 2. Figures: one glass bar over the bottom of the hero. */}
        <div className="relative z-10 mx-auto max-w-[82rem] px-5 sm:px-8">
          <dl className="home-stats-bar">
            {stats.map((s) => (
              <div key={s.label} className="home-stat">
                <span aria-hidden className="home-stat-icon home-duo-icon">
                  <s.icon size={30} weight="duotone" />
                </span>
                <div className="min-w-0">
                  <dt className="home-stat-label">{s.label}</dt>
                  <dd className="home-stat-value">
                    {s.value}
                  </dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 3. Services: the heading on the left, a 3 x 2 grid of glass cards on the right. */}
      <section className="mx-auto grid max-w-[82rem] gap-8 px-5 pt-16 pb-14 sm:px-8 lg:grid-cols-[19rem_1fr] lg:items-center lg:gap-10">
        <div>
          <SectionEyebrow>Services</SectionEyebrow>
          <h2 className="home-section-title font-display">Everything growth needs, under one roof</h2>
          <Link href="/services" className="home-text-link">
            Explore all services
            <ArrowRight size={16} weight="bold" aria-hidden />
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tracks.map(({ track, list, from }) => {
            const TrackIcon = trackIcon(track);
            return (
              <Link key={track} href={`/services#${encodeURIComponent(track)}`} className="home-service-card group">
                <span aria-hidden className="home-service-icon home-duo-icon">
                  <TrackIcon size={26} weight="duotone" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="home-service-title">{track}</span>
                  <span className="home-service-list">{list.map((s) => s.name).join(" · ")}</span>
                  {Number.isFinite(from) && <span className="home-service-price">From {formatINR(rupeesToPaise(from))}</span>}
                </span>
                <span aria-hidden className="home-round-arrow">
                  <ArrowRight size={15} weight="bold" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 4. Products: a glossy navy band with a green glow, the five products side by side. */}
      <section id="products" className="mx-auto max-w-[82rem] scroll-mt-24 px-5 sm:px-8">
        <div className="home-products-band">
          <BandStreaks />
          <div className="relative">
            <div>
              <SectionEyebrow dark>Products</SectionEyebrow>
              <h2 className="home-products-title font-display">Tools built to keep growth moving, even after the campaign ends</h2>
            </div>
            <div className="home-products-grid">
              {products.map((p) => (
                <div key={p.name} className="home-product">
                  <span aria-hidden className="home-product-icon">
                    <p.icon size={22} weight="duotone" />
                  </span>
                  <h3 className="home-product-name">{p.name}</h3>
                  <p className="home-product-text">{p.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Industries: the heading on the left, glass tiles with an icon each on the right. */}
      <section id="industries" className="mx-auto grid max-w-[82rem] scroll-mt-24 gap-8 px-5 py-20 sm:px-8 lg:grid-cols-[19rem_1fr] lg:items-center lg:gap-10">
        <div>
          <SectionEyebrow>Industries</SectionEyebrow>
          <h2 className="home-section-title font-display">We already know your funnel</h2>
        </div>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {industries.map((ind) => (
            <li key={ind.name} className="home-industry-tile">
              <span aria-hidden className="home-industry-icon home-duo-icon">
                <ind.icon size={24} weight="duotone" />
              </span>
              <span className="home-industry-name">{ind.name}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* 6 + 7. Pricing (a glossy green card) beside the FAQ (glass cards). */}
      <section className="mx-auto grid max-w-[82rem] gap-6 px-5 pb-20 sm:px-8 lg:grid-cols-[1fr_1.4fr] lg:gap-10">
        <div className="home-pricing-card">
          <GlassPanelStack id="pricing" className="home-pricing-panels" />
          <div className="relative flex h-full flex-col">
            <SectionEyebrow light>Pricing</SectionEyebrow>
            <h2 className="home-pricing-title font-display">Clear monthly pricing</h2>
            <p className="home-pricing-text">Pick the services you need and see the exact monthly price, bundle savings and GST before you talk to anyone.</p>
            <Link href="/package-builder" className="home-button home-button-navy mt-8 self-start lg:mt-auto">
              Build your package
              <ArrowRight size={16} weight="bold" aria-hidden />
            </Link>
          </div>
        </div>
        <div>
          <SectionEyebrow>FAQ</SectionEyebrow>
          <h2 className="home-section-title font-display">Clear answers for complex operations</h2>
          <div className="mt-6 grid gap-3">
            {faqs.map((f) => (
              <details key={f.q} className="home-faq">
                <summary className="home-faq-question">
                  {f.q}
                  <span aria-hidden className="home-faq-toggle">
                    <Plus size={14} weight="bold" />
                  </span>
                </summary>
                <p className="home-faq-answer">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Closing band: a glossy glass panel, the question on the left and the green button on the right. */}
      <section className="mx-auto max-w-[82rem] px-5 pb-16 sm:px-8">
        <div className="home-cta-band">
          <BandStreaks />
          <GlassPanelStack id="cta" className="home-cta-panels" />
          <h2 className="home-cta-title font-display">Tell us what you&apos;re trying to grow</h2>
          <EnquiryPopupButton className="home-button home-button-green relative">
            Book a call
            <ArrowRight size={16} weight="bold" aria-hidden />
          </EnquiryPopupButton>
        </div>
      </section>
    </main>
  );
}

function SectionEyebrow({ children, dark = false, light = false }: { children: React.ReactNode; dark?: boolean; light?: boolean }) {
  return <p className={`home-eyebrow ${dark ? "home-eyebrow-on-navy" : ""} ${light ? "home-eyebrow-on-green" : ""}`}>{children}</p>;
}

/** Soft white light streaks across the hero (behind everything). */
function HeroStreaks() {
  return (
    <svg aria-hidden className="home-hero-streaks" viewBox="0 0 1440 760" preserveAspectRatio="none" fill="none">
      <path className="home-streak-wide" d="M-80 520 C 260 300, 620 700, 1520 260" />
      <path className="home-streak" d="M-80 470 C 300 250, 640 650, 1520 200" />
      <path className="home-streak home-streak-faint" d="M-80 610 C 380 420, 760 760, 1520 380" />
      <path className="home-streak home-streak-faint" d="M520 -40 C 700 160, 980 120, 1520 40" />
    </svg>
  );
}

/** Thin light streaks for the navy band and the closing band. */
function BandStreaks() {
  return (
    <svg aria-hidden className="home-band-streaks" viewBox="0 0 1200 240" preserveAspectRatio="none" fill="none">
      <path className="home-band-streak" d="M-40 200 C 300 60, 640 260, 1240 40" />
      <path className="home-band-streak home-band-streak-faint" d="M-40 240 C 360 120, 720 300, 1240 110" />
    </svg>
  );
}

/** "Glass 3D panels" from the design guide: four vertical glass panels, growing left to right, with a little
 *  perspective. Decorative; `id` keeps the gradient names unique when it is used more than once on the page. */
function GlassPanelStack({ id, className = "" }: { id: string; className?: string }) {
  const panels = [
    { d: "M14 206 L14 118 Q14 102 30 100 L74 94 Q90 92 90 108 L90 200 Z", line: "M20 196 L20 120 Q20 108 32 106", tint: "green" },
    { d: "M76 210 L76 90 Q76 72 94 70 L146 64 Q164 62 164 80 L164 202 Z", line: "M83 200 L83 92 Q83 78 96 77", tint: "mint" },
    { d: "M150 214 L150 62 Q150 42 170 40 L228 34 Q248 32 248 52 L248 204 Z", line: "M157 204 L157 64 Q157 48 172 47", tint: "sky" },
    { d: "M234 218 L234 36 Q234 14 256 12 L294 9 Q316 7 316 30 L316 206 Z", line: "M241 208 L241 38 Q241 20 258 19", tint: "sky" },
  ];
  return (
    <svg aria-hidden viewBox="0 0 330 224" className={`home-glass-stack ${className}`} fill="none">
      <defs>
        {panels.map((p, i) => (
          <linearGradient key={i} id={`${id}-glass-panel-${i}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="hs2-gp-1" />
            <stop offset="0.45" className={`hs2-gp-tint hs2-gp-${p.tint}`} />
            <stop offset="1" className="hs2-gp-3" />
          </linearGradient>
        ))}
      </defs>
      {panels.map((p, i) => (
        <g key={i}>
          <path d={p.d} fill={`url(#${id}-glass-panel-${i})`} className="hs2-gp-edge" strokeWidth="1.4" />
          <path d={p.line} className="hs2-gp-line" strokeWidth="1.6" />
        </g>
      ))}
    </svg>
  );
}
