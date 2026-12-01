import Image from "next/image";
import Link from "next/link";
import { APP_VERSION } from "@bmu/shared";
import { ArrowUp, EnvelopeSimple, MapPin, Phone } from "@phosphor-icons/react/dist/ssr";
import { EnquiryPopupButton } from "@/components/home/enquiry-popup";
import { SiteHeader } from "@/components/site-header";
import { outfit } from "@/lib/design-font";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
      {/* v55 (Hari, 1 Dec 2026): the footer card, navy like the Products band (light and dark).
          Contact details, links, the official website, a giant faded "CRM WORKSPACE" with a glowing line and Back to top
          (globals.css section 31, site-footer-*). */}
      <footer className={`site-footer mt-auto ${outfit.variable} ${outfit.className}`}>
        <div className="mx-auto max-w-[82rem] px-5 pb-8 sm:px-8">
          <div className="site-footer-panel">
          <div className="site-footer-inner">
            <div className="site-footer-top">
              <div className="site-footer-brand">
                <Link href="/" aria-label="BMU Marketing home" className="inline-flex">
                  <Image src="/bmu-logo-white.png" alt="BMU Marketing" width={556} height={256} style={{ height: 44, width: "auto" }} />
                </Link>
                <ul className="site-footer-contact">
                  <li>
                    <span aria-hidden className="site-footer-contact-icon">
                      <MapPin size={15} weight="duotone" />
                    </span>
                    <span>376, Phase 9, Royal Park Residency Layout, JP Nagar 9th Phase, J. P. Nagar, Bengaluru, Karnataka 560108</span>
                  </li>
                  <li>
                    <span aria-hidden className="site-footer-contact-icon">
                      <EnvelopeSimple size={15} weight="duotone" />
                    </span>
                    <a href="mailto:support@bmumarketing.in" className="site-footer-link">support@bmumarketing.in</a>
                  </li>
                  <li>
                    <span aria-hidden className="site-footer-contact-icon">
                      <Phone size={15} weight="duotone" />
                    </span>
                    <a href="tel:+918105491414" className="site-footer-link">+91 81054 91414</a>
                  </li>
                </ul>
              </div>
              <nav aria-label="Site map" className="site-footer-column">
                <p className="site-footer-heading">Site map</p>
                <Link href="/services" className="site-footer-link">Services</Link>
                <Link href="/package-builder" className="site-footer-link">Pricing</Link>
                <EnquiryPopupButton className="site-footer-link text-left">Contact us</EnquiryPopupButton>
              </nav>
              <nav aria-label="Resources" className="site-footer-column">
                <p className="site-footer-heading">Resources</p>
                <Link href="/privacy" className="site-footer-link">Privacy policy</Link>
                <a href="https://www.bmumarketing.in/" target="_blank" rel="noopener noreferrer" className="site-footer-link group inline-flex items-center gap-1.5">
                  Official website
                  {/* The dashboard's link icon (My workspace live links): a round bubble with a small arrow that hops on hover. */}
                  <span aria-hidden className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[rgba(140,198,63,0.2)] text-[#a8e05f]">
                    <svg className="h-2.5 w-2.5 transition-transform duration-150 ease-out group-hover:translate-x-px group-hover:-translate-y-px" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3.5 8.5 8.5 3.5M4.75 3.5H8.5v3.75" />
                    </svg>
                  </span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </nav>
            </div>

            <div className="site-footer-wordmark" aria-hidden>
              CRM WORKSPACE
            </div>
            <div className="site-footer-glow-line">
              <a href="#" className="site-footer-top-button">
                Back to top
                <ArrowUp size={14} weight="bold" aria-hidden />
              </a>
            </div>
            <p className="site-footer-legal">
              © {new Date().getFullYear()} BMU Marketing · Bengaluru, India · BMU Hub {APP_VERSION}
            </p>
          </div>
          </div>
        </div>
      </footer>
    </>
  );
}
