import { canOpenCraftManager, isCraftManager, opensCraftWorkspace } from "@bmu/shared";
import { AppShell } from "@/components/app-shell";
import type { NavSection } from "@/components/side-nav";
import { inRedesignPreview, requireMe, serverApi } from "@/lib/session";

export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe(["staff"]);
  const hasLeads = (me.permissions.leads_pipeline?.scope ?? "none") !== "none";
  const isClientTeam = me.roles.some((r) => ["founder", "admin", "am_lead", "account_manager", "finance"].includes(r));
  // Client chats (Messages) are for the people the server lets in: Founder, Branch Manager, CM Lead, Client Managers.
  const canClientChat = me.roles.some((r) => ["founder", "admin", "am_lead", "account_manager"].includes(r));
  const canQc = (me.permissions.qc_pass_fail?.scope ?? "none") !== "none";
  const isAdmin = me.roles.some((r) => ["founder", "admin", "department_head", "finance", "hr_ops", "am_lead"].includes(r));
  // v12: Dashboards shows when the Studio has shared one with this person (Founder and Branch Manager always see it).
  const isStudio = me.roles.some((r) => r === "founder" || r === "admin");
  const dashboards = isStudio ? [] : await (await serverApi()).dashboards.mine().catch(() => []);
  const nav: NavSection[] = [
    {
      section: "Work",
      items: [
        { label: opensCraftWorkspace(me) || isCraftManager(me) ? "My workspace" : "My Day", href: "/team" },
        ...(canOpenCraftManager(me) && !isCraftManager(me) ? [{ label: "Manager workspace", href: "/team/manager" }] : []),
        // v50: end-of-day reports from the people who report to them (and their department, for Department Heads).
        ...(me.leadsPeople ? [{ label: "Daily reports", href: "/team/reports" }] : []),
        // v86: everyone's own week (drafted from their daily reports), their team's, and the monthly report joined from them.
        { label: "Weekly reports", href: "/team/weekly-reports" },
        ...(isStudio || dashboards.length ? [{ label: "Dashboards", href: "/team/dashboards" }] : []),
        ...(hasLeads ? [{ label: "Leads", href: "/team/leads" }, { label: "Proposals", href: "/team/proposals" }] : []),
        ...(me.roles.some((r) => ["sales_manager", "admin", "founder"].includes(r)) ? [{ label: "Discount approvals", href: "/team/approvals" }] : []),
        ...(me.permissions.leads_pipeline?.scope === "all" ? [{ label: "Renewals", href: "/team/renewals" }] : []),
        ...(isClientTeam ? [{ label: "Client 360", href: "/team/clients" }] : []),
        // Clients timeline (as the Founder has in Command Centre): Client Managers and HR record and correct payments there.
        ...(me.roles.some((r) => ["founder", "admin", "finance", "am_lead", "account_manager", "hr_ops"].includes(r)) ? [{ label: "Timeline", href: "/team/timeline" }] : []),
        // v43: Client Managers handle their own clients' data requests (export / delete, privacy).
        ...(me.roles.includes("account_manager") ? [{ label: "Client data (DPDP)", href: "/team/client-data" }, { label: "Privacy requests", href: "/team/privacy" }] : []),
        { label: "Tasks", href: "/team/tasks" },
        ...(canQc ? [{ label: "QC queue", href: "/team/qc" }] : []),
        { label: "Review Studio", href: "/team/reviews" },
        { label: "Projects", href: "/team/projects" },
        // v37: Client Managers send new project work to Department Heads, who pick their team here.
        // v41: Work hand-off is hidden; Department Heads give tasks on each project page ("Departments & progress").
        ...(isClientTeam ? [{ label: "Requests inbox", href: "/team/requests" }] : []),
        ...(canClientChat ? [{ label: "Messages", href: "/team/messages" }] : []),
        ...(me.roles.some((r) => ["founder", "admin", "am_lead", "account_manager", "sales_manager", "sales_executive"].includes(r)) ? [{ label: "Inbox", href: "/team/inbox" }] : []),
        { label: "Meetings", href: "/team/meetings" },
        // v29: Client Managers create and sign invoices for their own clients.
        ...(me.roles.some((r) => ["am_lead", "account_manager"].includes(r)) ? [{ label: "Invoices", href: "/team/invoices" }] : []),
        // v45: quotations the client accepts in the app (the advance invoice follows).
        ...(me.roles.some((r) => ["founder", "admin", "am_lead", "account_manager", "finance"].includes(r)) ? [{ label: "Quotations", href: "/team/quotes" }] : []),
        { label: "Goals", href: "/team/goals" },
        { label: "Documents", href: "/team/docs" },
        ...(me.roles.some((r) => ["founder", "admin", "am_lead", "account_manager", "department_head"].includes(r)) ? [{ label: "Creators", href: "/team/creators" }] : []),
        { label: "Files", href: "/team/files" },
        { label: "Asset library", href: "/team/assets" },
        { label: "Brand kits", href: "/team/brand-kits" },
        { label: "Discussions", href: "/team/discussions" },
      ],
    },
    { section: "Plan", items: [{ label: "Calendar", href: "/team/calendar" }, { label: "Content calendar", href: "/team/content-calendar" }, { label: "Capacity", href: "/team/capacity" }, { label: "Workload", href: "/team/workload" }, ...(me.roles.some((r) => ["founder", "admin", "am_lead", "department_head"].includes(r)) ? [{ label: "Specialists", href: "/team/specialists" }] : []), { label: "SOP library", href: "/team/sops" }] },
    {
      section: "You",
      items: [
        { label: "My performance", href: "/team/performance" },
        { label: "My timesheet", href: "/team/timesheet" },
        { label: "My expenses", href: "/team/expenses" },
        { label: "Approvals", href: "/team/approvals" },
        { label: "Agent Inbox", href: "/team/agent-inbox" },
        { label: "My onboarding", href: "/team/onboarding" },
        { label: "Profile, leave & attendance", href: "/team/profile" },
        // v50: anyone can raise a concern with HR, confidentially; HR answer them on the same page.
        // v52: HR raise theirs with the Branch Manager and Founder, who answer them on the same page.
        { label: me.roles.includes("hr_ops") ? "HR issues" : me.roles.some((r) => r === "admin" || r === "founder") ? "Issues from HR" : "Raise an issue with HR", href: "/team/hr-issues" },
      ],
    },
    ...(isAdmin ? [{ section: "Admin", items: [{ label: "Command Centre", href: "/admin" }, ...(isStudio ? [{ label: "Dashboard Studio", href: "/admin/dashboards" }] : [])] }] : []),
  ];
  return (
    <AppShell me={me} surface="Team app" nav={nav} themeSwitch={inRedesignPreview(me)}>
      {children}
    </AppShell>
  );
}
