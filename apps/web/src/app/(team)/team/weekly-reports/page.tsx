"use client";

import { use, useState, type KeyboardEvent } from "react";
import { isYmd, shiftMonth, shiftWeek, weekStartOf, type MonthReportPerson, type MyWeekView, type ReportLists, type WeeklyReport } from "@bmu/shared";
import { ProofChips, ProofInput } from "@/components/reports-proof";
import { Empty, Panel, StatRow, StatTile, Tabs } from "@/components/dash";
import { Badge, Button, LoadState, PageTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

const fmt = (ymd: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
const dayName = (ymd: string) => fmt(ymd, { weekday: "short", day: "numeric", month: "short" });
const range = (from: string, to: string) => `${fmt(from, { day: "numeric", month: "short" })} – ${fmt(to, { day: "numeric", month: "short", year: "numeric" })}`;
const monthName = (ym: string) => fmt(`${ym}-01`, { month: "long", year: "numeric" });
const sentAt = (iso: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(iso));
const lines = (v: string) => v.split("\n").map((l) => l.replace(/^\s*•\s*/, "").trim()).filter(Boolean);
/** One point per line. */
const points = (items: string[]) => items.map((i) => `• ${i}`).join("\n");

type Tab = "mine" | "team" | "month";

/**
 * v86 Weekly reports: my week (drafted from my end-of-day reports), my team's week, and the monthly report, which is
 * the month's weekly reports joined. Nobody writes the monthly one.
 */
export default function WeeklyReportsPage({ searchParams }: { searchParams: Promise<{ tab?: string; week?: string }> }) {
  // A "submitted their weekly report" notification opens the Team tab on that week.
  const { tab, week } = use(searchParams);
  return <Reports key={`${tab} ${week}`} openTeam={tab === "team"} openWeek={week && isYmd(week) ? weekStartOf(week) : undefined} />;
}

function Reports({ openTeam, openWeek }: { openTeam: boolean; openWeek?: string }) {
  // This week, for who I am: Founders file none, and people with no one under them have no team tab.
  const who = useLoad(() => api.weeklyReports.mine());
  const [picked, setPicked] = useState<Tab>();
  if (!who.data) return <LoadState loading={who.loading} error={who.error} />;
  const { exempt, seesTeam, thisWeek } = who.data;
  const tab = picked ?? (exempt || (openTeam && seesTeam) ? "team" : "mine");
  const first = openWeek && openWeek < thisWeek ? openWeek : thisWeek;
  return (
    <div>
      <PageTitle title="Weekly reports" subtitle="One report a week, filled in from your tasks and end-of-day reports. The monthly report is made from the weekly ones, so nobody writes it." />
      <div className="mb-6">
        <Tabs<Tab>
          value={tab}
          onChange={setPicked}
          options={[
            ...(exempt ? [] : [{ value: "mine" as const, label: "My week" }]),
            ...(seesTeam || exempt ? [{ value: "team" as const, label: "Team" }] : []),
            { value: "month" as const, label: "Monthly" },
          ]}
        />
      </div>
      {tab === "mine" ? <MyWeek thisWeek={thisWeek} /> : tab === "team" ? <TeamWeek thisWeek={thisWeek} first={first} /> : <Month />}
    </div>
  );
}

function Stepper({ label, onBack, onNext }: { label: string; onBack: () => void; onNext?: () => void }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <Button variant="secondary" className="px-3 py-1.5 text-xs" onClick={onBack}>
        Previous
      </Button>
      <p className="text-sm font-medium" data-testid="report-period">
        {label}
      </p>
      <Button variant="secondary" className="px-3 py-1.5 text-xs" disabled={!onNext} onClick={onNext}>
        Next
      </Button>
    </div>
  );
}

function MyWeek({ thisWeek }: { thisWeek: string }) {
  const [week, setWeek] = useState(thisWeek);
  return <MyWeekOf key={week} week={week} thisWeek={thisWeek} setWeek={setWeek} />;
}

function MyWeekOf({ week, thisWeek, setWeek }: { week: string; thisWeek: string; setWeek: (w: string) => void }) {
  const loaded = useLoad(() => api.weeklyReports.mine(week));
  const v = loaded.data;
  return (
    <div>
      <Stepper label={v ? range(v.weekStart, v.weekEnd) : "…"} onBack={() => setWeek(shiftWeek(week, -1))} onNext={week < thisWeek ? () => setWeek(shiftWeek(week, 1)) : undefined} />
      {!v ? (
        <LoadState loading={loaded.loading} error={loaded.error} />
      ) : v.editable ? (
        <WeekForm v={v} onSaved={loaded.refresh} />
      ) : v.report ? (
        <Panel title="Your report" subtitle={`Sent ${sentAt(v.report.submittedAt)}`}>
          <Lists r={v.report} note={v.report.note} proof={v.report} />
        </Panel>
      ) : (
        <Empty>You didn&apos;t send a report for this week. Only this week and last week can be written.</Empty>
      )}
    </div>
  );
}

const toText = (r: ReportLists) => ({ completed: points(r.completed), pending: points(r.pending), blocked: points(r.blocked), waiting: points(r.waiting) });

/** Enter starts the next point. */
function nextPoint(e: KeyboardEvent<HTMLTextAreaElement>, set: (v: string) => void) {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const el = e.currentTarget;
  el.setRangeText("\n• ", el.selectionStart, el.selectionEnd, "end");
  set(el.value);
}

function WeekForm({ v, onSaved }: { v: MyWeekView; onSaved: () => void }) {
  const [text, setText] = useState(() => toText(v.report ?? v.draft));
  const [note, setNote] = useState(v.report?.note ?? "");
  const [files, setFiles] = useState(v.report?.files ?? []);
  const [links, setLinks] = useState(v.report?.links ?? []);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const box = "mt-1.5 w-full border border-border bg-surface-raised px-3 py-2 text-sm";
  const head = "text-[11px] uppercase tracking-[0.1em] text-ink-muted";
  const field = (k: keyof typeof text, label: string) => (
    <label className="block text-sm">
      <span className={head}>{label}</span>
      <textarea
        id={`wr-${k}`}
        className={box}
        rows={Math.min(12, Math.max(4, text[k].split("\n").length + 1))}
        value={text[k]}
        onChange={(e) => {
          setText({ ...text, [k]: e.target.value });
          setSaved(false);
        }}
        onKeyDown={(e) =>
          nextPoint(e, (val) => {
            setText({ ...text, [k]: val });
            setSaved(false);
          })
        }
        onBlur={() => setText((t) => ({ ...t, [k]: points(lines(t[k])) }))}
        placeholder="One item per line"
      />
    </label>
  );
  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api.weeklyReports.submit({ week: v.weekStart, completed: lines(text.completed), pending: lines(text.pending), blocked: lines(text.blocked), waiting: lines(text.waiting), note, fileIds: files.map((f) => f.id), links });
      setSaved(true);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      title="Weekly report"
      subtitle={`Due ${dayName(v.dueDay)}. Filled in from your tasks this week and ${v.dailyFiled} end-of-day ${v.dailyFiled === 1 ? "report" : "reports"}. Check it, then submit.`}
      action={v.report ? <Badge tone="green">Sent {sentAt(v.report.submittedAt)}</Badge> : <Badge tone="amber">Not sent yet</Badge>}
    >
      {v.missingDays.length > 0 && (
        <p className="mb-4 border border-amber bg-amber/10 px-4 py-2.5 text-sm" data-testid="missing-days">
          No end-of-day report on {v.missingDays.map(dayName).join(", ")}. Your tasks are filled in below; add anything else you did.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {field("completed", "Completed this week")}
        {field("pending", "Still pending")}
        {field("blocked", "Blocked")}
        {field("waiting", "Waiting")}
      </div>
      <label className="mt-4 block text-sm">
        <span className={head}>Note</span>
        <textarea
          id="wr-note"
          className={box}
          rows={3}
          maxLength={4000}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
          placeholder="Main result, any problem, and the plan for next week"
        />
      </label>
      <ProofInput
        files={files}
        links={links}
        onFiles={(update) => {
          setFiles(update);
          setSaved(false);
        }}
        onLinks={(l) => {
          setLinks(l);
          setSaved(false);
        }}
        onBusy={setUploading}
      />
      {error && (
        <p className="mt-3 border border-red bg-red/10 px-4 py-2 text-sm" role="alert">
          {error}
        </p>
      )}
      <p className="mt-4 text-xs text-ink-muted">Goes to the person you report to, your Department Head, HR, the admins and the Founders.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button disabled={busy || uploading} onClick={save}>
          {v.report ? "Update weekly report" : "Submit weekly report"}
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setText(toText(v.draft));
            setSaved(false);
          }}
        >
          Fill again from my tasks
        </Button>
        {saved && (
          <span className="text-sm text-ink-muted" role="status">
            Saved. You can update it until the end of next week.
          </span>
        )}
      </div>
    </Panel>
  );
}

function TeamWeek({ thisWeek, first }: { thisWeek: string; first: string }) {
  const [week, setWeek] = useState(first);
  return <TeamWeekOf key={week} week={week} thisWeek={thisWeek} setWeek={setWeek} />;
}

function TeamWeekOf({ week, thisWeek, setWeek }: { week: string; thisWeek: string; setWeek: (w: string) => void }) {
  const loaded = useLoad(() => api.weeklyReports.team(week));
  const v = loaded.data;
  const sent = v?.people.filter((p) => p.report) ?? [];
  const missing = v?.people.filter((p) => !p.report) ?? [];
  return (
    <div>
      <Stepper label={v ? range(v.weekStart, v.weekEnd) : "…"} onBack={() => setWeek(shiftWeek(week, -1))} onNext={week < thisWeek ? () => setWeek(shiftWeek(week, 1)) : undefined} />
      {!v ? (
        <LoadState loading={loaded.loading} error={loaded.error} />
      ) : !v.people.length ? (
        <Empty>No one reports to you yet.</Empty>
      ) : (
        <div className="grid gap-6">
          <StatRow cols={3}>
            <StatTile label="Submitted" value={`${sent.length} of ${v.people.length}`} tone={missing.length ? "default" : "good"} />
            <StatTile label="Not submitted" value={missing.length} tone={missing.length ? "warn" : "default"} />
            <StatTile label="Blocked items" value={sent.reduce((n, p) => n + p.report!.blocked.length, 0)} hint="Things people are stuck on" />
          </StatRow>
          {missing.length > 0 && (
            <Panel title="Not submitted" subtitle={week === thisWeek ? `Due ${dayName(v.dueDay)}.` : "No report for this week."}>
              <ul className="flex flex-wrap gap-2" data-testid="week-not-submitted">
                {missing.map((p) => (
                  <li key={p.id} className="border border-border px-3 py-1.5 text-sm">
                    {p.name} <span className="text-xs text-ink-muted">· {p.role}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {sent.map((p) => (
            <Panel key={p.id} title={p.name} subtitle={[p.role, p.department, `sent ${sentAt(p.report!.submittedAt)}`].filter(Boolean).join(" · ")}>
              <Lists r={p.report!} note={p.report!.note} proof={p.report!} />
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

function Month() {
  const [month, setMonth] = useState<string>();
  return <MonthOf key={month ?? "now"} month={month} setMonth={setMonth} />;
}

function MonthOf({ month, setMonth }: { month?: string; setMonth: (m: string) => void }) {
  const loaded = useLoad(() => api.weeklyReports.month(month));
  const v = loaded.data;
  if (!v) return <LoadState loading={loaded.loading} error={loaded.error} />;
  return (
    <div>
      <Stepper label={monthName(v.month)} onBack={() => setMonth(shiftMonth(v.month, -1))} onNext={v.month < v.thisMonth ? () => setMonth(shiftMonth(v.month, 1)) : undefined} />
      <p className="mb-5 text-sm text-ink-muted">Made from the weekly reports. A week that crosses two months counts in the month with most of its days.</p>
      {v.people.length ? (
        <div className="grid gap-6">
          {v.people.map((p) => (
            <MonthPerson key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <Empty>No one reports to you yet.</Empty>
      )}
    </div>
  );
}

function MonthPerson({ p }: { p: MonthReportPerson }) {
  const sent = p.weeks.filter((w): w is typeof w & { report: WeeklyReport } => !!w.report);
  return (
    <Panel
      title={p.isMe ? `${p.name} (you)` : p.name}
      subtitle={[p.role, p.department].filter(Boolean).join(" · ")}
      action={
        <Badge tone={p.weeks.length && sent.length === p.weeks.length ? "green" : "amber"}>
          {sent.length} of {p.weeks.length} weekly reports
        </Badge>
      }
    >
      <div data-testid="month-report">
        {sent.length ? (
          <>
            <Lists r={p.total} openLabel="at the last report" />
            <details className="mt-5 border-t border-border pt-4">
              <summary className="cursor-pointer text-sm font-medium">See each week</summary>
              <div className="mt-4 grid gap-6">
                {p.weeks.map((w) => (
                  <div key={w.weekStart}>
                    <p className="mb-2 text-sm font-medium">{range(w.weekStart, w.weekEnd)}</p>
                    {w.report ? <Lists r={w.report} note={w.report.note} proof={w.report} /> : <p className="text-sm text-ink-muted">No report.</p>}
                  </div>
                ))}
              </div>
            </details>
          </>
        ) : (
          <p className="text-sm text-ink-muted">No weekly reports for this month yet.</p>
        )}
      </div>
    </Panel>
  );
}

function Lists({ r, note, openLabel, proof }: { r: ReportLists; note?: string; openLabel?: string; proof?: Pick<WeeklyReport, "files" | "links"> }) {
  const block = (label: string, items: string[], tone?: "red" | "amber") =>
    items.length ? (
      <div>
        <p className="mb-1.5 flex items-center gap-2 text-[11px] uppercase tracking-[0.1em] text-ink-muted">
          {label} {tone ? <Badge tone={tone}>{items.length}</Badge> : <span>{items.length}</span>}
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {items.map((i, n) => (
            <li key={n} className="break-words">
              {i}
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  const open = (label: string) => (openLabel ? `${label} ${openLabel}` : label);
  return (
    <div className="grid gap-5">
      {note && <p className="border-l-2 border-border pl-3 text-sm break-words whitespace-pre-line">{note}</p>}
      <div className="grid gap-5 md:grid-cols-2">
        {block("Completed", r.completed)}
        {block(open("Pending"), r.pending)}
        {block(open("Blocked"), r.blocked, "red")}
        {block(open("Waiting"), r.waiting, "amber")}
      </div>
      {proof && (proof.files.length > 0 || proof.links.length > 0) && (
        <div>
          <p className="mb-1.5 text-[11px] uppercase tracking-[0.1em] text-ink-muted">Proof of work</p>
          <ProofChips files={proof.files} links={proof.links} />
        </div>
      )}
    </div>
  );
}
