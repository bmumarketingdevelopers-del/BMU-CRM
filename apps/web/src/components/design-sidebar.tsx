"use client";

/**
 * v54 redesign sidebar menu (preview only; the classic one is side-nav.tsx). Same links, same order, same sections as
 * the classic menu: only the look changes. Hari's pick: the "glow bar" design, glass in light and dark.
 * - WORK / PLAN / YOU (/ ADMIN) open and close like an accordion, one at a time; v81: the group holding the page you
 *   are on opens by itself on each page (also after landing from search), and clicking still opens or closes any group. Small capitals with a coloured round icon, no
 *   arrow; the open group is a BMU navy pill.
 * - Every page has a two-tone icon in its group colour (Work green, Plan sky blue, You peach).
 * - The current page: a full oval that glows green all round (a fine green edge and a soft green glow, like the dark
 *   "Mine" pill), the same width as the other items.
 * - Phone (Hari, 8 Dec): a slim top bar (menu button; search / + New / bell / light-dark on its right) and a menu
 *   drawer that slides in from the left.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ComponentType, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  ArrowsClockwise,
  ArrowsCounterClockwise,
  ArrowsLeftRight,
  Bank,
  BellRinging,
  BookOpenText,
  Books,
  Brain,
  Briefcase,
  Bug,
  Buildings,
  Calendar,
  CalendarBlank,
  CalendarCheck,
  CalendarDots,
  CashRegister,
  ChartBar,
  ChartBarHorizontal,
  ChartLineUp,
  ChartPieSlice,
  ChatCircleDots,
  ChatsCircle,
  CheckSquareOffset,
  Circle,
  ClipboardText,
  Clock,
  ClockCountdown,
  CloudArrowUp,
  Code,
  Coins,
  CreditCard,
  CurrencyInr,
  Database,
  DoorOpen,
  EnvelopeSimple,
  Export,
  Eye,
  FileDoc,
  FileText,
  Fingerprint,
  Flag,
  FlowArrow,
  FolderSimple,
  Funnel,
  Gauge,
  Gear,
  GitBranch,
  HandCoins,
  Handshake,
  HardDrives,
  Heartbeat,
  House,
  IdentificationBadge,
  Images,
  Kanban,
  Lifebuoy,
  Lightbulb,
  List,
  Lightning,
  ListBullets,
  ListChecks,
  ListMagnifyingGlass,
  LockKey,
  MapPin,
  Notebook,
  Package,
  PaintBrush,
  Palette,
  PaperPlaneTilt,
  Path,
  Percent,
  PlugsConnected,
  PlusCircle,
  PresentationChart,
  Pulse,
  Receipt,
  ReceiptX,
  Robot,
  RocketLaunch,
  Scales,
  Scroll,
  SealCheck,
  ShieldCheck,
  ShieldStar,
  SidebarSimple,
  SignOut,
  SlidersHorizontal,
  Sparkle,
  SquaresFour,
  Stack,
  Stop,
  SunHorizon,
  Swap,
  Target,
  Textbox,
  Timer,
  Tray,
  TreeStructure,
  TrendUp,
  UserCircle,
  UserGear,
  UserList,
  UserPlus,
  UsersFour,
  UsersThree,
  VideoCamera,
  Wallet,
  X,
  type IconProps,
} from "@phosphor-icons/react";
import { outfit } from "@/lib/design-font";
import { Logo } from "./logo";
import { InstallAppButton } from "./service/install-app-button";
import { SignOutButton } from "./sign-out-button";
import { InitialsAvatar } from "./tasks/task-design";
import { UnreadBadge } from "./service/unread-badge";
import type { NavSection } from "./side-nav";

type Icon = ComponentType<IconProps>;

/** One icon per page (by its link); anything new falls back to a dot. */
const ITEM_ICONS: Record<string, Icon> = {
  "/team": House,
  "/team/manager": UsersThree,
  "/team/reports": ClipboardText,
  "/team/weekly-reports": CalendarCheck,
  "/team/dashboards": ChartPieSlice,
  "/team/leads": Target,
  "/team/proposals": FileText,
  "/team/approvals": SealCheck,
  "/team/renewals": ArrowsClockwise,
  "/team/clients": Buildings,
  "/team/timeline": CalendarDots,
  "/team/client-data": Database,
  "/team/privacy": LockKey,
  "/team/tasks": CheckSquareOffset,
  "/team/qc": ListChecks,
  "/team/reviews": Eye,
  "/team/projects": Kanban,
  "/team/requests": Tray,
  "/team/messages": ChatCircleDots,
  "/team/inbox": EnvelopeSimple,
  "/team/meetings": VideoCamera,
  "/team/invoices": Receipt,
  "/team/quotes": Scroll,
  "/team/goals": Flag,
  "/team/docs": BookOpenText,
  "/team/creators": Sparkle,
  "/team/files": FolderSimple,
  "/team/assets": Images,
  "/team/brand-kits": Palette,
  "/team/discussions": ChatsCircle,
  "/team/calendar": CalendarBlank,
  "/team/content-calendar": CalendarCheck,
  "/team/capacity": Gauge,
  "/team/workload": Stack,
  "/team/specialists": IdentificationBadge,
  "/team/sops": Books,
  "/team/performance": ChartLineUp,
  "/team/timesheet": Clock,
  "/team/expenses": Wallet,
  "/team/agent-inbox": Robot,
  "/team/onboarding": RocketLaunch,
  "/team/profile": UserCircle,
  "/team/hr-issues": Lifebuoy,
  "/admin": SquaresFour,
  "/admin/dashboards": PresentationChart,
  // Command Centre (Hari, 1 Dec 2026: the whole CRM in the new look).
  "/admin/pipeline": Funnel,
  "/admin/approvals": SealCheck,
  "/admin/revenue": TrendUp,
  "/admin/collections": HandCoins,
  "/admin/capacity": Gauge,
  "/admin/quality": ShieldStar,
  "/admin/client-health": Heartbeat,
  "/admin/intelligence": Lightbulb,
  "/admin/intelligence/metrics": Pulse,
  "/admin/intelligence/alerts": BellRinging,
  "/admin/intelligence/reports": PaperPlaneTilt,
  "/admin/intelligence/goals": Target,
  "/admin/analytics": ChartBar,
  "/admin/analytics/funnel": Funnel,
  "/admin/analytics/forecast": ChartLineUp,
  "/admin/analytics/retention": ArrowsCounterClockwise,
  "/admin/analytics/profitability": Coins,
  "/admin/analytics/team": UsersFour,
  "/admin/analytics/delivery": Timer,
  "/admin/analytics/sla": ClockCountdown,
  "/admin/analytics/explore": ChartBarHorizontal,
  "/admin/flow": Path,
  "/admin/workflows": FlowArrow,
  "/admin/workflows/runs": ListMagnifyingGlass,
  "/admin/automations": Lightning,
  "/admin/automations/runs": ListBullets,
  "/admin/agents": Robot,
  "/admin/agents/runs": ListChecks,
  "/admin/custom-fields": Textbox,
  "/admin/forms": ClipboardText,
  "/admin/pipelines": SlidersHorizontal,
  "/admin/hierarchy": TreeStructure,
  "/admin/users": UserList,
  "/admin/roles": UserGear,
  "/admin/departments": UsersThree,
  "/admin/branches": MapPin,
  "/admin/attendance": CalendarCheck,
  "/admin/holidays": SunHorizon,
  "/admin/people": UserPlus,
  "/admin/timesheets": Clock,
  "/admin/clients": Buildings,
  "/admin/engagements": Handshake,
  "/admin/am-assignment": Swap,
  "/admin/requests": Tray,
  "/admin/offboarding": DoorOpen,
  "/admin/timeline": CalendarDots,
  "/admin/catalogue": Package,
  "/admin/bundles": Stack,
  "/admin/add-ons": PlusCircle,
  "/admin/discount-limits": Percent,
  "/admin/document-templates": FileDoc,
  "/admin/quote-templates": Notebook,
  "/admin/sops": Books,
  "/admin/requirement-checklists": ListChecks,
  "/admin/templates": GitBranch,
  "/admin/qc-checklists": SealCheck,
  "/admin/gate-rules": Stop,
  "/admin/sla-rules": Timer,
  "/admin/error-log": Bug,
  "/admin/finance/invoices": Receipt,
  "/admin/finance/schedules": Calendar,
  "/admin/finance/billing-run": CashRegister,
  "/admin/finance/payments": CreditCard,
  "/admin/finance/reconcile": Scales,
  "/admin/finance/expenses": Wallet,
  "/admin/finance/credit-notes": ReceiptX,
  "/admin/finance/payouts": HandCoins,
  "/admin/finance/profit": Coins,
  "/admin/finance/cashflow": Bank,
  "/admin/finance/gst": CurrencyInr,
  "/admin/finance/accounting": CloudArrowUp,
  "/admin/system": HardDrives,
  "/admin/ai": Brain,
  "/admin/notification-templates": BellRinging,
  "/admin/outbox": PaperPlaneTilt,
  "/admin/integrations": PlugsConnected,
  "/admin/developer": Code,
  "/admin/branding": PaintBrush,
  "/admin/security": Fingerprint,
  "/admin/audit": ListMagnifyingGlass,
  "/admin/privacy": LockKey,
  "/admin/data": Export,
  "/admin/tenant": Gear,
  // Creator portal (Hari, 7 Dec 2026)
  "/creator": FileText,
  "/creator/revisions": ArrowsClockwise,
  "/creator/payouts": Wallet,
  "/creator/profile": UserCircle,
  // Client portal (Hari, 7 Dec 2026)
  "/client": House,
  "/client/journey": Path,
  "/client/progress": ChartLineUp,
  "/client/onboarding": ListChecks,
  "/client/approvals": SealCheck,
  "/client/reviews": Eye,
  "/client/calendar": CalendarBlank,
  "/client/requests": ChatCircleDots,
  "/client/files": FolderSimple,
  "/client/assets": Images,
  "/client/brand-kit": Palette,
  "/client/quotes": FileText,
  "/client/billing": Receipt,
  "/client/reports": PresentationChart,
  "/client/insights": Lightbulb,
  "/client/messages": ChatsCircle,
  "/client/meetings": VideoCamera,
  "/client/docs": FileDoc,
  "/client/settings": Gear,
  "/client/team": UsersThree,
  "/client/profile": UserCircle,
};

/** Each group's icon and colour (the colours live in globals.css: --ui-tint-*). */
const GROUPS: Record<string, { icon: Icon; tint: "work" | "plan" | "you" | "admin" }> = {
  Work: { icon: Briefcase, tint: "work" },
  Plan: { icon: CalendarDots, tint: "plan" },
  You: { icon: UserCircle, tint: "you" },
  Admin: { icon: ShieldCheck, tint: "admin" },
  // Command Centre groups, in the same four colours.
  Switch: { icon: ArrowsLeftRight, tint: "plan" },
  Command: { icon: SquaresFour, tint: "work" },
  Dashboards: { icon: PresentationChart, tint: "plan" },
  Intelligence: { icon: Lightbulb, tint: "you" },
  Analytics: { icon: ChartBar, tint: "plan" },
  Flow: { icon: FlowArrow, tint: "work" },
  Agents: { icon: Robot, tint: "you" },
  Customise: { icon: SlidersHorizontal, tint: "plan" },
  Organisation: { icon: TreeStructure, tint: "work" },
  Clients: { icon: Buildings, tint: "you" },
  Catalogue: { icon: Package, tint: "plan" },
  Operations: { icon: Gear, tint: "work" },
  Finance: { icon: CurrencyInr, tint: "you" },
  Platform: { icon: HardDrives, tint: "admin" },
  // Creator portal
  "Your work": { icon: Briefcase, tint: "work" },
  // Client portal
  "Your account": { icon: House, tint: "work" },
  Settings: { icon: Gear, tint: "plan" },
};
const groupOf = (section: string) => GROUPS[section] ?? { icon: Circle, tint: "admin" as const };
const tintStyle = (tint: string) => ({ "--tile-bg": `var(--ui-tint-${tint}-bg)`, "--tile-ink": `var(--ui-tint-${tint}-ink)` }) as CSSProperties;

/** The page you are on: the longest menu link that matches the address (so /admin/dashboards beats /admin). */
function activeHref(sections: NavSection[], path: string) {
  let best: string | undefined;
  for (const s of sections)
    for (const i of s.items) {
      if (!i.href) continue;
      const hit = path === i.href || (i.href !== "/team" && path.startsWith(`${i.href}/`));
      if (hit && (!best || i.href.length > best.length)) best = i.href;
    }
  return best;
}

/** v81: the group holding a page (the one to open by itself). */
function sectionOf(sections: NavSection[], href: string | undefined) {
  return href ? sections.find((s) => s.items.some((i) => i.href === href))?.section : undefined;
}

/** A page icon in its group colour; a group icon sits in a soft round bubble of that colour. */
function Tile({ icon: I, bubble = false }: { icon: Icon; bubble?: boolean }) {
  return (
    <span className={`design-nav-tile flex shrink-0 items-center justify-center text-[var(--tile-ink)] ${bubble ? "h-8 w-8 rounded-full bg-[var(--tile-bg)]" : "h-7 w-7"}`} aria-hidden>
      <I size={bubble ? 17 : 18} weight="duotone" />
    </span>
  );
}

export function DesignSideNav({ sections, rail = false }: { sections: NavSection[]; rail?: boolean }) {
  const path = usePathname()!;
  const current = activeHref(sections, path);
  // One group open at a time. v81: on every page the group holding it opens by itself (also after landing from search),
  // so you can see where you are; clicking still opens or closes any group until you move to another page.
  const [pick, setPick] = useState<{ path: string; section: string | undefined }>();
  const open = pick?.path === path ? pick.section : sectionOf(sections, current);
  const setOpen = (section: string | undefined) => setPick({ path, section });

  const link = (i: { label: string; href: string }, tint: string) => {
    const on = i.href === current;
    return (
      <Link
        href={i.href}
        prefetch={false}
        aria-current={on ? "page" : undefined}
        style={tintStyle(tint)}
        className={`design-nav-link relative flex items-center gap-2.5 rounded-[14px] text-sm whitespace-nowrap transition-colors py-1.5 pr-2 pl-3 ${on ? "design-nav-current font-semibold" : "text-ink-muted hover:bg-[var(--ui-glass)] hover:text-ink"}`}
      >
        <Tile icon={ITEM_ICONS[i.href] ?? Circle} />
        <span className="min-w-0 truncate">{i.label}</span>
        {i.label === "Messages" && <UnreadBadge />}
      </Link>
    );
  };

  // The slim rail: the group bubbles, then the open group's pages as icons (names on hover).
  if (rail) {
    const openSection = sections.find((s) => s.section === open);
    const openTint = openSection ? groupOf(openSection.section).tint : "work";
    return (
      <>
        <nav className="design-side-nav design-side-rail design-sidebar-scroll hidden min-h-0 flex-1 overflow-y-auto px-2 pb-2 md:block" aria-label="Menu">
          <ul className="mt-4 flex flex-col items-center gap-2">
            {sections.map((s) => {
              const g = groupOf(s.section);
              const isOpen = open === s.section;
              return (
                <li key={s.section} style={tintStyle(g.tint)}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-label={s.section}
                    title={s.section}
                    onClick={() => setOpen(isOpen ? undefined : s.section)}
                    className={`design-nav-group flex h-12 w-12 items-center justify-center rounded-2xl transition-colors ${isOpen ? "design-nav-group-open" : "hover:bg-[var(--ui-glass)]"}`}
                  >
                    <Tile icon={g.icon} bubble />
                  </button>
                </li>
              );
            })}
          </ul>
          {openSection && (
            <ul aria-label={openSection.section} className="design-nav-items mt-3 flex flex-col items-center gap-1.5 border-t border-[var(--ui-glass-edge)] pt-3" style={tintStyle(openTint)}>
              {openSection.items
                .filter((i) => i.href)
                .map((i) => {
                  const on = i.href === current;
                  return (
                    <li key={i.label} className="relative">
                      <Link
                        href={i.href!}
                        prefetch={false}
                        aria-current={on ? "page" : undefined}
                        aria-label={i.label}
                        title={i.label}
                        className={`design-nav-link relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${on ? "design-nav-current" : "text-ink-muted hover:bg-[var(--ui-glass)] hover:text-ink"}`}
                      >
                        <Tile icon={ITEM_ICONS[i.href!] ?? Circle} />
                      </Link>
                      {i.label === "Messages" && (
                        <span className="pointer-events-none absolute -top-1 -right-1">
                          <UnreadBadge />
                        </span>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
        </nav>
      </>
    );
  }

  return (
    <>
      {/* Desktop: groups that open and close. */}
      <nav className="design-side-nav design-sidebar-scroll hidden min-h-0 flex-1 overflow-y-auto px-3 pb-2 md:block" aria-label="Menu">
        {/* A little space under the logo before the groups. */}
        <ul className="mt-5 space-y-1">
          {sections.map((s) => {
            const g = groupOf(s.section);
            const isOpen = open === s.section;
            const listId = `design-nav-${s.section.toLowerCase()}`;
            return (
              <li key={s.section} style={tintStyle(g.tint)}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={listId}
                  onClick={() => setOpen(isOpen ? undefined : s.section)}
                  className={`design-nav-group flex w-full items-center gap-2.5 rounded-2xl px-2 py-2 text-left text-[11px] font-semibold tracking-[0.14em] uppercase transition-colors ${isOpen ? "design-nav-group-open" : "text-ink-muted hover:bg-[var(--ui-glass)] hover:text-ink"}`}
                >
                  <Tile icon={g.icon} bubble />
                  <span>{s.section}</span>
                </button>
                {isOpen && (
                  <ul id={listId} className="design-nav-items mt-1 mb-2 ml-1 space-y-0.5">
                    {s.items.map((i) => (
                      <li key={i.label}>
                        {i.href ? (
                          link({ label: i.label, href: i.href }, g.tint)
                        ) : (
                          <span className="flex items-center gap-2.5 py-1.5 pr-2 pl-3 text-sm text-ink-muted/40" title="Coming in a later release">
                            <Tile icon={Circle} />
                            {i.label}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

/** Under the logo: which app, as a small chip (Live sits next to the logo; the version is not shown here). */
export function SidebarBadges({ surface }: { surface: string }) {
  const chip = "inline-flex items-center gap-1.5 rounded-full border border-[var(--ui-glass-edge)] bg-[var(--ui-glass)] px-2 py-0.5 text-[11px] font-medium text-ink-muted";
  return (
    <div className="design-sidebar-badges mt-3 flex flex-wrap items-center gap-1.5">
      <span className={chip}>
        <SquaresFour size={13} weight="duotone" className="text-[#4f8a17] dark-ink-green" aria-hidden />
        {surface}
      </span>
    </div>
  );
}

const RAIL_KEY = "bmu.sidebar";

/** The navy icon button next to Live (no circle) that shrinks the sidebar to a slim icon rail, and opens it again. */
function RailButton({ rail, onClick }: { rail: boolean; onClick: () => void }) {
  const label = rail ? "Open the menu" : "Shrink the menu";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={rail}
      title={label}
      data-testid="sidebar-rail-toggle"
      className="design-rail-button hidden h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105 md:inline-flex"
    >
      <SidebarSimple size={22} weight="duotone" className={rail ? "-scale-x-100" : ""} aria-hidden />
    </button>
  );
}

/**
 * The v54 sidebar (preview only): logo with Live and the shrink button at the top right, the chips, the menu, Install
 * app and the profile card. The shrink button turns it into a slim icon rail (desktop and tablet; remembered in this
 * browser). On a phone it is the top bar, as before.
 */
/** The sidebar logo: the client app's own logo or name (Command Centre → Branding & Theme) when set, else BMU's. */
function SidebarLogo({ homeHref, brand, size }: { homeHref: string; brand?: { name: string; logoUrl: string }; size?: number }) {
  if (!brand) return <Logo href={homeHref} seeThrough size={size} />;
  return (
    <Link href={homeHref} className="design-sidebar-brand block min-w-0" aria-label={`${brand.name} home`}>
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt={brand.name} className={`object-contain ${size ? "h-5 max-w-[48px]" : "h-7 max-w-[150px]"}`} />
      ) : size ? (
        <span className="font-display text-lg font-bold">{brand.name.slice(0, 1)}</span>
      ) : (
        <span className="font-display text-lg font-semibold" data-testid="brand-name">
          {brand.name}
          <span className="text-green">.</span>
        </span>
      )}
    </Link>
  );
}

/** The greeting at the top of the phone menu, by the time of day on this device. */
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning," : h < 17 ? "Good afternoon," : "Good evening,";
}

/**
 * Phone (Hari, 8 Dec, like his reference): a slim glass top bar with the menu button (search, + New, bell and
 * light/dark sit on its right: globals.css); the button slides in a menu drawer from the left: a greeting with the name and a close button,
 * every group with its pages (the current one highlighted), and Sign out (asks first) at the bottom. Same links.
 */
function PhoneMenu({ sections, name }: { sections: NavSection[]; name: string }) {
  const path = usePathname()!;
  const current = activeHref(sections, path);
  // Open for the page it was opened on: going to another page closes it by itself.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [hello, setHello] = useState("Hello,");
  // One group open at a time; v81: the group of the page you are on starts open (like the laptop menu).
  const [pickedGroup, setPicked] = useState<{ path: string; section: string | undefined }>();
  const group = pickedGroup?.path === path ? pickedGroup.section : sectionOf(sections, current);
  const setGroup = (section: string | undefined) => setPicked({ path, section });
  const open = openOn === path;
  const close = () => setOpenOn(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenOn(null);
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [open]);

  return (
    <>
      <div className="design-phone-bar mx-3 mt-3 flex items-center gap-3 rounded-2xl border border-[var(--ui-glass-edge)] px-2.5 py-2 md:hidden">
        <button type="button" onClick={() => (setHello(greeting()), setOpenOn(path))} aria-label="Open the menu" aria-expanded={open} className="design-phone-bar-menu flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" data-testid="phone-menu-open">
          <List size={22} weight="bold" aria-hidden />
        </button>
      </div>
      {open &&
        createPortal(
          <div className={`design-phone-drawer-overlay fixed inset-0 z-[80] md:hidden ${outfit.className}`} onMouseDown={close} data-testid="phone-menu">
            <div role="dialog" aria-modal="true" aria-label="Menu" onMouseDown={(e) => e.stopPropagation()} className="design-phone-drawer fixed inset-y-0 left-0 flex w-[min(86vw,340px)] flex-col text-ink">
              <div className="design-phone-drawer-head flex items-center gap-3 px-5 pt-5 pb-4">
                <InitialsAvatar name={name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-ink-muted">{hello}</p>
                  <p className="truncate text-base font-semibold">{name}</p>
                </div>
                <button type="button" onClick={close} aria-label="Close the menu" className="design-phone-drawer-close flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
                  <X size={18} weight="bold" aria-hidden />
                </button>
              </div>
              {/* Hari, 8 Dec: the same groups as the laptop menu (WORK / PLAN / YOU …); a tap opens that group's pages,
                  one group at a time. */}
              <nav aria-label="Menu" className="design-phone-drawer-list min-h-0 flex-1 overflow-y-auto px-3 py-3">
                {sections.map((s) => {
                  const g = groupOf(s.section);
                  const items = s.items.filter((i) => i.href);
                  if (!items.length) return null;
                  const isOpen = group === s.section;
                  const listId = `phone-nav-${s.section.toLowerCase().replace(/\s+/g, "-")}`;
                  return (
                    <div key={s.section} className="design-phone-drawer-group mb-1" style={tintStyle(g.tint)}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={listId}
                        onClick={() => setGroup(isOpen ? undefined : s.section)}
                        className={`design-nav-group flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left text-xs font-semibold tracking-[0.14em] uppercase transition-colors ${isOpen ? "design-nav-group-open" : "text-ink-muted hover:bg-[var(--ui-glass)] hover:text-ink"}`}
                      >
                        <Tile icon={g.icon} bubble />
                        <span>{s.section}</span>
                      </button>
                      {isOpen && (
                      <ul id={listId} className="design-nav-items mt-1 mb-2 ml-1 space-y-0.5">
                        {items.map((i) => {
                          const on = i.href === current;
                          return (
                            <li key={i.label}>
                              <Link
                                href={i.href!}
                                prefetch={false}
                                onClick={close}
                                aria-current={on ? "page" : undefined}
                                style={tintStyle(g.tint)}
                                className={`design-nav-link design-phone-drawer-link relative flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-[15px] transition-colors ${on ? "design-nav-current font-semibold" : "text-ink hover:bg-[var(--ui-glass)]"}`}
                              >
                                <Tile icon={ITEM_ICONS[i.href!] ?? Circle} />
                                <span className="min-w-0 flex-1 truncate">{i.label}</span>
                                {i.label === "Messages" && <UnreadBadge />}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                      )}
                    </div>
                  );
                })}
              </nav>
              <div className="design-phone-drawer-foot px-3 py-3">
                <SignOutButton confirm className="design-phone-drawer-signout flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[15px] font-semibold">
                  <SignOut size={20} weight="duotone" aria-hidden />
                  Sign out
                </SignOutButton>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function DesignAside({ sections, surface, homeHref, name, roleLine, brand }: { sections: NavSection[]; surface: string; homeHref: string; name: string; roleLine: string; brand?: { name: string; logoUrl: string } }) {
  const [rail, setRail] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(RAIL_KEY) === "rail") queueMicrotask(() => setRail(true));
    } catch {
      /* no saved choice */
    }
  }, []);
  const toggle = () =>
    setRail((r) => {
      try {
        if (r) localStorage.removeItem(RAIL_KEY);
        else localStorage.setItem(RAIL_KEY, "rail");
      } catch {
        /* the choice just isn't remembered */
      }
      return !r;
    });
  const pill = "rounded-full border border-[var(--ui-glass-edge)] bg-[var(--ui-glass)] text-ink-muted transition-colors hover:bg-ui-accent-soft hover:text-ink";
  return (
    <aside data-rail={rail || undefined} className={`design-sidebar print:hidden md:sticky md:top-0 md:h-screen md:shrink-0 md:py-3 md:pl-3 md:transition-[width] md:duration-300 ${rail ? "md:w-[92px]" : "md:w-64 lg:w-72"}`}>
      <PhoneMenu sections={sections} name={name} />
      <div className="design-sidebar-panel design-sidebar-leaves design-glass-panel hidden flex-col text-ink md:flex md:h-full md:rounded-[28px]">
        {/* Full header: logo and the shrink button at the top right, then the chips (Hari, 8 Dec: no Live pill). */}
        <div className={`px-5 pt-5 pb-4 ${rail ? "md:hidden" : ""}`}>
          <div className="flex items-start justify-between gap-2">
            <SidebarLogo homeHref={homeHref} brand={brand} />
            <div className="flex items-center gap-1.5 pt-0.5">
              <RailButton rail={false} onClick={toggle} />
            </div>
          </div>
          <SidebarBadges surface={surface} />
        </div>
        {/* Rail header: the small logo, then the open button. */}
        <div className={`hidden flex-col items-center gap-3 px-2 pt-5 pb-1 ${rail ? "md:flex" : ""}`}>
          <SidebarLogo homeHref={homeHref} brand={brand} size={20} />
          <div className="flex items-center gap-2">
            <RailButton rail onClick={toggle} />
          </div>
        </div>
        <DesignSideNav sections={sections} rail={rail} />
        {!rail && <InstallAppButton look="glass" />}
        {/* Profile: the full card, or (rail) the initials with the two buttons as icons. */}
        <div className={`design-sidebar-profile mx-3 mb-3 flex items-center gap-3 rounded-2xl border border-[var(--ui-glass-edge)] p-3 ${rail ? "md:hidden" : ""}`}>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <InitialsAvatar name={name} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{name}</p>
              <p className="truncate text-xs text-ink-muted">{roleLine}</p>
            </div>
          </div>
          {/* Hari, 8 Dec: Sign out is a round icon button at the right end of the card. */}
          <SignOutButton confirm title="Sign out" className={`design-sidebar-signout flex h-9 w-9 shrink-0 items-center justify-center ${pill}`}>
            <SignOut size={17} weight="duotone" aria-hidden />
          </SignOutButton>
        </div>
        <div className={`design-sidebar-profile mx-2 mb-3 hidden flex-col items-center gap-2 rounded-2xl border border-[var(--ui-glass-edge)] py-3 ${rail ? "md:flex" : ""}`} title={`${name} · ${roleLine}`}>
          <InitialsAvatar name={name} size="md" />
          <SignOutButton confirm title="Sign out" className={`flex h-8 w-8 items-center justify-center ${pill}`}>
            <SignOut size={16} weight="duotone" aria-hidden />
          </SignOutButton>
        </div>
      </div>
    </aside>
  );
}
