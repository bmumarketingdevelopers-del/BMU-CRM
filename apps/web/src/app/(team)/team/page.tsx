import Link from "next/link";
import { AirplaneTilt, CalendarBlank, CheckSquareOffset, Gauge } from "@phosphor-icons/react/dist/ssr";
import { craftSpecialtyLabel, isCraftManager, opensCraftWorkspace } from "@bmu/shared";
import { CraftDashboard } from "@/components/craft/craft-dashboard";
import { ManagerDashboard } from "@/components/craft/manager-dashboard";
import { CustomiseLink } from "@/components/dashboards/customise-link";
import { CustomDashboard } from "@/components/dashboards/custom-dashboard";
import { MyDayPanel } from "@/components/my-day-panel";
import { PageTitle } from "@/components/ui";
import { requireMe, serverApi } from "@/lib/session";

export const metadata = { title: "My Day | BMU Hub" };

const today = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function MyDay() {
  const me = await requireMe();
  // v12: the Dashboard Studio decides the layout, and can give some people a custom home instead.
  const dash = await (await serverApi()).dashboards.home("team").catch(() => null);
  const customise = dash?.canEdit ? <CustomiseLink id={dash.id} /> : null;
  if (dash && !dash.builtin) return <CustomDashboard view={dash} />;
  const layout = dash?.layout;
  // v10 craft: specialists get their own workspace (My Day essentials stay as a strip on top).
  // v62: interns too (their job role's panels if they have one, else the shared workspace).
  if (opensCraftWorkspace(me)) {
    const intern = me.roles.includes("intern");
    const job = craftSpecialtyLabel(me.specialty).toLowerCase();
    const what = intern ? (job ? `${job} intern` : "intern") : job;
    return (
      <>
        <PageTitle
          title={`${greeting()}, ${me.name.split(" ")[0]}`}
          subtitle={`${today.format(new Date())}. Your ${what} workspace: what to do next, ${intern && !job ? "your deadlines" : "client feedback"} and how your work is trending.`}
          action={
            <div className="page-actions flex flex-wrap gap-4 text-sm">
              <Link href="/team/tasks" className="page-action-link text-ink-muted hover:text-ink">
                <CheckSquareOffset className="page-action-icon" size={18} weight="duotone" aria-hidden />
                All tasks <span className="page-action-arrow">→</span>
              </Link>
              <Link href="/team/profile" className="page-action-link text-ink-muted hover:text-ink">
                <AirplaneTilt className="page-action-icon" size={18} weight="duotone" aria-hidden />
                Leave &amp; attendance <span className="page-action-arrow">→</span>
              </Link>
              {customise}
            </div>
          }
        />
        <CraftDashboard layout={layout} />
      </>
    );
  }
  // v10 craft: client managers, project managers, CM leads and department heads get the Manager workspace.
  if (isCraftManager(me)) {
    return (
      <>
        <PageTitle
          title={`${greeting()}, ${me.name.split(" ")[0]}`}
          subtitle={`${today.format(new Date())}. Assign work, keep clients moving and see who has room.`}
          action={
            <div className="page-actions flex flex-wrap gap-4 text-sm">
              <Link href="/team/tasks" className="page-action-link text-ink-muted hover:text-ink">
                <CheckSquareOffset className="page-action-icon" size={18} weight="duotone" aria-hidden />
                Team tasks <span className="page-action-arrow">→</span>
              </Link>
              <Link href="/team/capacity" className="page-action-link text-ink-muted hover:text-ink">
                <Gauge className="page-action-icon" size={18} weight="duotone" aria-hidden />
                Capacity <span className="page-action-arrow">→</span>
              </Link>
              {customise}
            </div>
          }
        />
        <ManagerDashboard layout={layout} />
      </>
    );
  }
  const hasLeads = (me.permissions.leads_pipeline?.scope ?? "none") !== "none";

  return (
    <>
      <PageTitle
        title={`${greeting()}, ${me.name.split(" ")[0]}`}
        subtitle={`${today.format(new Date())}. Your tasks, attendance and end-of-day report in one place.`}
        action={
          <div className="page-actions flex flex-wrap gap-4 text-sm">
            <Link href="/team/calendar" className="page-action-link text-ink-muted hover:text-ink">
              <CalendarBlank className="page-action-icon" size={18} weight="duotone" aria-hidden />
              Calendar <span className="page-action-arrow">→</span>
            </Link>
            <Link href="/team/profile" className="page-action-link text-ink-muted hover:text-ink">
              <AirplaneTilt className="page-action-icon" size={18} weight="duotone" aria-hidden />
              Leave &amp; attendance <span className="page-action-arrow">→</span>
            </Link>
            {customise}
          </div>
        }
      />
      <MyDayPanel layout={layout} hasLeads={hasLeads} />
    </>
  );
}
