"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ArrowRight, List, MagnifyingGlass, Moon, SignIn, SquaresFour, Sun, X } from "@phosphor-icons/react";
import { groupServicesByTrack } from "@bmu/shared";
import { outfit } from "@/lib/design-font";
import { applyTheme, readTheme } from "@/lib/theme";
import { EnquiryPopup } from "./home/enquiry-popup";
import { Logo } from "./logo";
import { SignInLink } from "./sign-in-link";

// v55 (Hari, 30 Nov 2026): the public header in the Team app's new look: a glass pill of links in the middle; search, the
// light / dark switch and "Book a call" on the right; on phones a menu button opens the same links. Styles: globals.css
// section 31 (site-*).
const nav = [
  // Services live on the main BMU Marketing website (opens in a new tab).
  { href: "https://bmumarketing.in/services", label: "Services", external: true },
  { href: "/#industries", label: "Industries" },
];

// The theme lives on <html data-theme>; the moon button and anything else that changes it stay in step.
const subscribeTheme = (onChange: () => void) => {
  const watcher = new MutationObserver(onChange);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watcher.disconnect();
};

function ThemeButton() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as const);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="site-icon-button site-tooltip-anchor inline-flex"
      onClick={() => applyTheme(readTheme() === "dark" ? "light" : "dark")}
      aria-label={next === "dark" ? "Switch to the dark theme" : "Switch to the light theme"}
      data-tooltip={next === "dark" ? "Dark theme" : "Light theme"}
      data-testid="site-theme-switch"
    >
      {theme === "dark" ? <Sun size={18} weight="bold" aria-hidden /> : <Moon size={18} weight="bold" aria-hidden />}
    </button>
  );
}

type Hit = { label: string; hint: string; href: string };

/** Quick search over the public site: every service (opens its group on the Services page) and the main pages. */
function SiteSearch({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const index = useMemo(() => {
    const hits: Hit[] = [];
    for (const [track, list] of groupServicesByTrack().entries()) {
      const href = `/services#${encodeURIComponent(track)}`;
      hits.push({ label: track, hint: "Services", href });
      for (const s of list) hits.push({ label: s.name, hint: track, href });
    }
    hits.push(
      { label: "Industries", hint: "Page", href: "/#industries" },
      { label: "Products", hint: "Page", href: "/#products" },
      { label: "Pricing", hint: "Page", href: "/package-builder" },
      { label: "Book a call", hint: "Page", href: "/enquiry" },
      { label: "Sign in", hint: "Page", href: "/sign-in" },
      { label: "Privacy", hint: "Page", href: "/privacy" },
    );
    return hits;
  }, []);
  const q = query.trim().toLowerCase();
  const hits = q ? index.filter((h) => h.label.toLowerCase().includes(q) || h.hint.toLowerCase().includes(q)).slice(0, 8) : index.filter((h) => h.hint === "Services" || h.label === "Pricing" || h.label === "Book a call");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="site-search-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="site-search-panel" role="dialog" aria-modal="true" aria-label="Search the site">
        <div className="site-search-field">
          <MagnifyingGlass size={18} weight="bold" aria-hidden className="site-search-field-icon" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hits[0]) {
                onClose();
                router.push(hits[0].href);
              }
            }}
            placeholder="Search services and pages"
            aria-label="Search services and pages"
            className="site-search-input"
          />
          <kbd className="site-search-key">Esc</kbd>
        </div>
        {hits.length ? (
          <ul className="site-search-results">
            {hits.map((h, i) => (
              <li key={`${h.href}-${h.label}-${i}`}>
                <Link href={h.href} onClick={onClose} className="site-search-result">
                  <span className="min-w-0 flex-1 truncate">{h.label}</span>
                  <span className="site-search-result-hint">{h.hint}</span>
                  <ArrowRight size={14} weight="bold" aria-hidden className="site-search-result-arrow" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="site-search-empty">Nothing found for “{query.trim()}”.</p>
        )}
      </div>
    </div>
  );
}

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  // At the top of the page there is no bar; once you scroll, a glossy glass bar fades in behind the menu.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    const first = requestAnimationFrame(onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Ctrl+K / ⌘K opens search (like the Team app); Escape closes the phone menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setMenuOpen(false);
        setSearchOpen(true);
      } else if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className={`site-header ${scrolled ? "site-header-scrolled" : ""} ${outfit.variable} ${outfit.className}`}>
      <div className="mx-auto flex max-w-[82rem] items-center justify-between gap-3 px-5 py-3 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <Logo size={40} seeThrough />
        <nav aria-label="Main" className="site-nav-pill hidden lg:flex">
          {nav.map((n) =>
            n.external ? (
              <a key={n.href} href={n.href} target="_blank" rel="noopener noreferrer" className="site-nav-link">
                {n.label}
              </a>
            ) : (
              <Link key={n.href} href={n.href} className="site-nav-link">
                {n.label}
              </Link>
            ),
          )}
          <SignInLink className="site-nav-link" icon={<SignIn size={15} weight="bold" aria-hidden />} signedInIcon={<SquaresFour size={15} weight="duotone" aria-hidden />} signedInLabel="CRM" signedInClassName="site-nav-link site-tooltip-anchor" />
        </nav>
        <div className="flex items-center gap-2 lg:justify-self-end">
          <SignInLink className="site-sign-in-compact lg:hidden" signedInIcon={<SquaresFour size={18} weight="duotone" aria-hidden />} signedInClassName="site-icon-button site-tooltip-anchor inline-flex lg:hidden" />
          <button
            type="button"
            className="site-icon-button site-tooltip-anchor inline-flex"
            onClick={() => {
              setMenuOpen(false);
              setSearchOpen(true);
            }}
            aria-label="Search"
            data-tooltip="Search (Ctrl K)"
          >
            <MagnifyingGlass size={18} weight="bold" aria-hidden />
          </button>
          <ThemeButton />
          <button type="button" className="site-book-button hidden sm:inline-flex" onClick={() => setBookOpen(true)} aria-haspopup="dialog">
            Book a call
            <ArrowRight size={15} weight="bold" aria-hidden />
          </button>
          <button type="button" className="site-icon-button site-tooltip-anchor inline-flex lg:hidden" onClick={() => setMenuOpen((o) => !o)} aria-label={menuOpen ? "Close the menu" : "Open the menu"} data-tooltip={menuOpen ? "Close menu" : "Menu"} aria-expanded={menuOpen} aria-controls="site-mobile-menu">
            {menuOpen ? <X size={18} weight="bold" aria-hidden /> : <List size={18} weight="bold" aria-hidden />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <div id="site-mobile-menu" className="site-mobile-menu lg:hidden">
          <nav aria-label="Main" className="grid">
            {nav.map((n) =>
              n.external ? (
                <a key={n.href} href={n.href} target="_blank" rel="noopener noreferrer" className="site-mobile-link" onClick={() => setMenuOpen(false)}>
                  {n.label}
                  <ArrowRight size={14} weight="bold" aria-hidden />
                </a>
              ) : (
                <Link key={n.href} href={n.href} className="site-mobile-link" onClick={() => setMenuOpen(false)}>
                  {n.label}
                  <ArrowRight size={14} weight="bold" aria-hidden />
                </Link>
              ),
            )}
          </nav>
          <button
            type="button"
            className="site-book-button mt-3 flex w-full justify-center"
            onClick={() => {
              setMenuOpen(false);
              setBookOpen(true);
            }}
            aria-haspopup="dialog"
          >
            Book a call
            <ArrowRight size={15} weight="bold" aria-hidden />
          </button>
        </div>
      )}
      {searchOpen && <SiteSearch onClose={() => setSearchOpen(false)} />}
      <EnquiryPopup open={bookOpen} onClose={() => setBookOpen(false)} />
    </header>
  );
}
