"use client";

// v17 meetings: free-slot picker (client portal and public link), the team's meetings with notes, summary and
// action items that become tasks, and booking page settings.
// v23 Google Meet: each person connects their Google Calendar once; fixed meetings they host get a Meet link and Google
// sends the invitations. The client's people and guests are listed with their replies.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { meetingResponseLabels, type BookingPageView, type BookingSlots, type CalendarConnectionView, type MeetingList, type MeetingView } from "@bmu/shared";
import { Badge, Button, Card, Input, LoadState, PageTitle, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { ClientMeetingRow, ClientRequestForm, FixedMeetingActions, FounderMeetingRequest, JoinButton, MeetingDateBlock, TeamRequestCard, teamTime } from "./meeting-requests";

const IST = { timeZone: "Asia/Kolkata" } as const;
export const dayLabel = new Intl.DateTimeFormat("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short" });
export const timeLabel = new Intl.DateTimeFormat("en-IN", { ...IST, hour: "numeric", minute: "2-digit", hour12: true });
export const whenLabel = (iso: string) => `${dayLabel.format(new Date(iso))}, ${timeLabel.format(new Date(iso))}`;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Pick a day, then a time. */
export function SlotPicker({ slots, value, onChange }: { slots: BookingSlots; value: string | null; onChange: (iso: string) => void }) {
  const [day, setDay] = useState(slots.days[0]?.day ?? "");
  const current = slots.days.find((d) => d.day === day) ?? slots.days[0];
  if (!slots.days.length) return <p className="text-sm text-ink-muted">No free times in the next two weeks. Please message us instead.</p>;
  return (
    <div data-testid="slot-picker">
      <div className="mb-3 flex gap-1 overflow-x-auto pb-1">
        {slots.days.map((d) => (
          <button key={d.day} onClick={() => setDay(d.day)} className={`shrink-0 px-3 py-2 text-sm ${current?.day === d.day ? "bg-charcoal text-ivory" : "border border-border"}`}>
            {dayLabel.format(new Date(`${d.day}T12:00:00+05:30`))}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {current?.slots.map((s) => (
          <button key={s} onClick={() => onChange(s)} className={`px-2 py-2 text-sm ${value === s ? "bg-green font-semibold text-charcoal" : "border border-border hover:border-ink"}`} data-testid="slot">
            {timeLabel.format(new Date(s))}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-muted">Times are India time (IST). {slots.durationMin} minutes.</p>
    </div>
  );
}

/** The client's people and guests invited, with their Google Calendar reply. */
export function Attendees({ m }: { m: MeetingView }) {
  if (!m.attendees.length) return null;
  return (
    <p className="mt-0.5 text-xs text-ink-muted" data-testid="meeting-attendees">
      Invited:{" "}
      {m.attendees.map((a, i) => (
        <span key={`${a.name}-${i}`}>
          {i ? ", " : ""}
          {a.name}
          <span className={a.response === "accepted" ? "text-green" : a.response === "declined" ? "text-red" : ""}> ({meetingResponseLabels[a.response]})</span>
        </span>
      ))}
    </p>
  );
}

function MeetingRow({ m, team, onOpen, onCancel }: { m: MeetingView; team: boolean; onOpen?: () => void; onCancel?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 text-sm" data-testid="meeting-row">
      <div className="min-w-0">
        <p className="font-medium">{m.title}</p>
        <p className="text-xs text-ink-muted">
          {team && m.timeZone !== "Asia/Kolkata" ? teamTime(m.startAt, m.timeZone) : whenLabel(m.startAt)} · {team ? (m.client?.name ?? (m.lead ? `Lead: ${m.lead.name}` : (m.guest.name ?? "Internal"))) : `with ${m.host.name}`}
          {team ? ` · host ${m.host.name}` : ""}
          {m.location ? ` · ${m.location}` : ""}
          {m.agenda ? ` · ${m.agenda}` : ""}
        </p>
        <Attendees m={m} />
        {m.ended && <p className="mt-0.5 text-xs text-ink-muted" data-testid="meeting-ended">This meeting has ended. The link is closed.</p>}
        {team && m.status === "booked" && !m.ended && m.google?.error && <p className="mt-0.5 text-xs text-amber">Google Meet: {m.google.error}</p>}
      </div>
      <div className="flex items-center gap-2">
        {m.status === "booked" && m.joinUrl && <JoinButton url={m.joinUrl} as={m.joinAs} />}
        {m.status !== "booked" && <Badge tone={m.status === "done" ? "green" : "neutral"}>{m.status === "done" ? "Held" : "Cancelled"}</Badge>}
        {m.status === "booked" && m.ended && <Badge tone="green">Completed</Badge>}
        {m.bookedVia !== "team" && team && <Badge>{m.bookedVia === "client" ? "Asked by client" : m.bookedVia === "founder" ? "Asked by Founder" : "Booking link"}</Badge>}
        {onOpen && (
          <Button variant="secondary" onClick={onOpen}>
            Notes
          </Button>
        )}
        {m.can.cancel && onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ team

export function TeamMeetings({ isFounder = false }: { isFounder?: boolean }) {
  const list = useLoad(() => api.meetings.list(), { live: ["Meeting", "MeetingParticipant"] });
  const google = useLoad(() => api.meetings.google(), { live: false });
  const [open, setOpen] = useState<string | null>(null);
  // Back from Google sign-in: ?calendar=connected or ?calendarError=… (read once, then removed from the address).
  const [error, setError] = useState<string | undefined>(() => {
    const e = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("calendarError");
    return e ? `Google Calendar was not connected: ${e}` : undefined;
  });
  const [notice] = useState<string | undefined>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("calendar") === "connected" ? "Google Calendar connected. Meetings you host now get a Google Meet link when they are fixed, and Google sends the invitations." : undefined,
  );
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("calendar") || q.has("calendarError")) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  if (!list.data) return <LoadState loading={list.loading} error={list.error} />;
  const d = list.data;
  const cancel = (id: string) => window.confirm("Cancel this meeting? Everyone invited is told.") && api.meetings.cancel(id).then(list.reload).catch((e: Error) => setError(e.message));
  return (
    <>
      <PageTitle title="Meetings" subtitle="Meeting requests from clients to arrange or confirm, meetings you are in, and calls from your booking link. Write notes after the call and turn action items into tasks." />
      {notice && <p className="mb-4 border border-green bg-green/10 px-3 py-2 text-sm">{notice}</p>}
      {error && <p className="mb-4 border border-red bg-red/10 px-3 py-2 text-sm">{error}</p>}
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div>
          {!!d.requests.length && (
            <>
              <h2 className="mb-2 font-semibold">Requests</h2>
              <div className="mb-8 border-t border-border" data-testid="meeting-requests">
                {d.requests.map((m) => (
                  <div key={m.id}>
                    <TeamRequestCard m={m} onChanged={list.reload} />
                    {m.can.cancel && (
                      <button className="mb-2 text-xs underline" onClick={() => cancel(m.id)}>
                        Cancel this request
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          <h2 className="mb-2 font-semibold">Upcoming</h2>
          <div className="mb-8 border-t border-border">
            {d.upcoming.map((m) => (
              <div key={m.id}>
                <MeetingRow m={m} team onOpen={() => setOpen(open === m.id ? null : m.id)} onCancel={() => cancel(m.id)} />
                {(m.participants.length > 0 || m.joinUrl || m.can.shareLink || m.can.addBranchManagers) && <FixedMeetingActions m={m} onChanged={list.reload} />}
                {open === m.id && <MeetingNotes key={m.id} m={m} onSaved={list.reload} />}
              </div>
            ))}
            {!d.upcoming.length && <p className="py-6 text-center text-sm text-ink-muted">No meetings booked.</p>}
          </div>
          <h2 className="mb-2 font-semibold">Past</h2>
          <div className="border-t border-border">
            {d.past.map((m) => (
              <div key={m.id}>
                <MeetingRow m={m} team onOpen={m.status === "cancelled" ? undefined : () => setOpen(open === m.id ? null : m.id)} />
                {open === m.id && <MeetingNotes key={m.id} m={m} onSaved={list.reload} />}
              </div>
            ))}
            {!d.past.length && <p className="py-6 text-center text-sm text-ink-muted">Nothing yet.</p>}
          </div>
        </div>
        <div className="space-y-6">
          <GoogleCalendarCard status={google.data} onChange={google.reload} onError={setError} />
          {isFounder && <FounderMeetingRequest onSaved={list.reload} />}
          <AddMeeting onSaved={list.reload} google={google.data} />
          {d.booking && <BookingSettings initial={d.booking} />}
        </div>
      </div>
    </>
  );
}

function MeetingNotes({ m, onSaved }: { m: MeetingView; onSaved: () => void }) {
  const [notes, setNotes] = useState(m.notes ?? "");
  const [summary, setSummary] = useState(m.summary ?? "");
  const [items, setItems] = useState(m.actionItems);
  const [picked, setPicked] = useState<number[]>([]);
  // v54: who the new tasks go to (the team in the meeting); empty keeps them with you.
  const [giveTo, setGiveTo] = useState("");
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      setMsg(ok);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (done?: boolean) => run(async () => {
    const v = await api.meetings.saveNotes(m.id, { notes, summary: summary || null, actionItems: items.map((a) => ({ text: a.text, taskId: a.taskId })), status: done ? "done" : undefined });
    setItems(v.actionItems);
    onSaved();
  }, done ? "Saved and marked as held." : "Saved.");
  return (
    <div className="mb-4 space-y-3 border border-border bg-canvas/30 p-4 text-sm" data-testid="meeting-notes">
      {!m.can.edit && <p className="text-xs text-ink-muted">Only the host can edit these notes.</p>}
      <label className="block">
        <span className="text-xs font-medium">Notes</span>
        <textarea className="mt-1 h-32 w-full border border-border bg-surface-raised p-2" value={notes} onChange={(e) => setNotes(e.target.value)} readOnly={!m.can.edit} placeholder={"What was discussed.\n- [ ] Action items as checkboxes, or lines starting with Action:"} aria-label="Meeting notes" />
      </label>
      {m.can.edit && (
        <Button
          variant="secondary"
          disabled={busy || notes.trim().length < 20}
          data-testid="meeting-summarise"
          onClick={() =>
            run(async () => {
              await api.meetings.saveNotes(m.id, { notes });
              const r = await api.meetings.summarise(m.id);
              setSummary(r.summary);
              setItems(r.actionItems.map((text) => ({ text, taskId: null })));
              setMsg(r.basic ? "Summary from simple rules (AI is off). Check it before saving." : "AI summary. Check it before saving.");
            })
          }
        >
          Summarise and find action items
        </Button>
      )}
      <label className="block">
        <span className="text-xs font-medium">Summary (the client sees this)</span>
        <textarea className="mt-1 h-20 w-full border border-border bg-surface-raised p-2" value={summary} onChange={(e) => setSummary(e.target.value)} readOnly={!m.can.edit} aria-label="Summary" />
      </label>
      <div>
        <p className="text-xs font-medium">Action items</p>
        {items.map((a, i) => (
          <label key={i} className="mt-1 flex items-center gap-2">
            {a.taskId ? (
              <Link href={`/team/tasks/${a.taskId}`} className="text-xs underline">
                Task
              </Link>
            ) : (
              <input type="checkbox" checked={picked.includes(i)} onChange={(e) => setPicked(e.target.checked ? [...picked, i] : picked.filter((x) => x !== i))} disabled={!m.can.edit} />
            )}
            <Input value={a.text} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} readOnly={!m.can.edit || !!a.taskId} aria-label={`Action item ${i + 1}`} />
          </label>
        ))}
        {m.can.edit && (
          <button className="mt-1 text-xs underline" onClick={() => setItems([...items, { text: "", taskId: null }])}>
            Add action item
          </button>
        )}
      </div>
      {m.can.edit && picked.length > 0 && m.participants.length > 0 && (
        <label className="block text-xs">
          <span className="font-medium">Give the tasks to</span>
          <select className="mt-1 block w-full border border-border bg-surface-raised p-2 text-sm" value={giveTo} onChange={(e) => setGiveTo(e.target.value)} aria-label="Give the tasks to">
            <option value="">Me</option>
            {m.participants.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {m.can.edit && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => save()}>
            Save
          </Button>
          {m.status === "booked" && (
            <Button variant="secondary" disabled={busy} onClick={() => save(true)}>
              Save and mark held
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={busy || !picked.length}
            data-testid="meeting-tasks"
            onClick={() =>
              run(async () => {
                await api.meetings.saveNotes(m.id, { notes, summary: summary || null, actionItems: items.filter((a) => a.text.trim()).map((a) => ({ text: a.text, taskId: a.taskId })) });
                const v = await api.meetings.createTasks(m.id, picked, undefined, giveTo || null);
                setItems(v.actionItems);
                setPicked([]);
                onSaved();
              }, giveTo ? `Tasks created and given to ${m.participants.find((p) => p.userId === giveTo)?.name ?? "them"}. They have been told.` : "Tasks created. They are on your task list.")
            }
          >
            Make tasks ({picked.length})
          </Button>
        </div>
      )}
      {msg && <p className="text-xs text-ink-muted">{msg}</p>}
    </div>
  );
}

/** My Google Calendar connection: meetings I host get a Google Meet link when it is connected. */
function GoogleCalendarCard({ status, onChange, onError }: { status: CalendarConnectionView | undefined; onChange: () => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  if (!status) return null;
  const connect = () => {
    setBusy(true);
    api.meetings
      .googleConnect()
      .then((r) => window.location.assign(r.url))
      .catch((e: Error) => {
        onError(e.message);
        setBusy(false);
      });
  };
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Google Meet</h2>
      {!status.available ? (
        <p className="text-sm text-ink-muted">Google Calendar is not set up on the server yet. Ask a Founder to add the Google settings, then connect here.</p>
      ) : status.connected ? (
        <div className="space-y-2 text-sm" data-testid="google-connected">
          <p>
            Connected to <strong>{status.email}</strong>. Meetings you host get a Google Meet link when they are fixed, and Google sends the invitations.
          </p>
          <Button variant="ghost" disabled={busy} onClick={() => window.confirm("Disconnect Google Calendar? New meetings will have no Meet link.") && api.meetings.googleDisconnect().then(onChange, (e: Error) => onError(e.message))}>
            Disconnect
          </Button>
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <p className="text-ink-muted">{status.status === "error" ? `Google Calendar stopped working${status.error ? `: ${status.error}` : ""}. Connect it again.` : "Connect your Google Workspace calendar once: meetings you host then get a Google Meet link automatically, and invitations go out from Google."}</p>
          <Button disabled={busy} onClick={connect} data-testid="google-connect">
            {busy ? "Opening Google…" : status.status === "error" ? "Reconnect Google Calendar" : "Connect Google Calendar"}
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Pick team members to invite (searchable). */
export function PeoplePicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const people = useLoad(() => api.meetings.people(), { live: false });
  const [q, setQ] = useState("");
  const all = useMemo(() => people.data ?? [], [people.data]);
  const shown = useMemo(() => all.filter((p) => !value.includes(p.id) && `${p.name} ${p.department ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8), [all, value, q]);
  return (
    <div data-testid="people-picker">
      {!!value.length && (
        <div className="mb-1 flex flex-wrap gap-1">
          {value.map((id) => (
            <button key={id} type="button" onClick={() => onChange(value.filter((x) => x !== id))} className="border border-border px-2 py-0.5 text-xs" aria-label={`Remove ${all.find((p) => p.id === id)?.name ?? "person"}`}>
              {all.find((p) => p.id === id)?.name ?? "…"} ×
            </button>
          ))}
        </div>
      )}
      <Input placeholder="Invite team members (type a name)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Invite team members" />
      {q.trim() && (
        <div className="border border-t-0 border-border">
          {shown.map((p) => (
            <button
              key={p.id}
              type="button"
              className="block w-full px-2 py-1 text-left text-xs hover:bg-canvas"
              onClick={() => {
                onChange([...value, p.id]);
                setQ("");
              }}
            >
              {p.name}
              {p.department ? <span className="text-ink-muted"> · {p.department}</span> : null}
            </button>
          ))}
          {!shown.length && <p className="px-2 py-1 text-xs text-ink-muted">No one found.</p>}
        </div>
      )}
    </div>
  );
}

function AddMeeting({ onSaved, google }: { onSaved: () => void; google: CalendarConnectionView | undefined }) {
  const clients = useLoad(() => api.clients.list().catch(() => []), { live: false });
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("11:00");
  const [duration, setDuration] = useState(30);
  const [clientOrgId, setClientOrgId] = useState("");
  const [location, setLocation] = useState("");
  const [attendeeIds, setAttendeeIds] = useState<string[]>([]);
  const [meet, setMeet] = useState(true);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  // One click, one meeting: the button stays off until the meeting (and its Google Meet link) is saved.
  const [saving, setSaving] = useState(false);
  const canMeet = !!google?.connected;
  return (
    <Card>
      <h2 className="mb-3 font-semibold">Add a meeting</h2>
      <div className="space-y-2 text-sm">
        <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Meeting title" />
        <div className="flex gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />
          <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))} aria-label="Length">
            {[15, 30, 45, 60, 90].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </Select>
        </div>
        <Select className="w-full" value={clientOrgId} onChange={(e) => setClientOrgId(e.target.value)} aria-label="Client">
          <option value="">No client</option>
          {clients.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        {clientOrgId && <p className="text-xs text-ink-muted">The client&apos;s people with a portal login are invited too.</p>}
        <PeoplePicker value={attendeeIds} onChange={setAttendeeIds} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={canMeet && meet} disabled={!canMeet} onChange={(e) => setMeet(e.target.checked)} data-testid="add-meet" />
          Add a Google Meet link
          {!canMeet && <span className="text-xs text-ink-muted">(connect Google Calendar first)</span>}
        </label>
        <Input placeholder={canMeet && meet ? "Where (optional: office address, if in person too)" : "Where (office, or a meeting link)"} value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Location" />
        {error && <p className="text-xs text-red">{error}</p>}
        {done && <p className="text-xs text-green">{done}</p>}
        <Button
          disabled={saving || title.trim().length < 2 || !date}
          data-testid="add-meeting"
          onClick={() => {
            if (saving) return;
            setSaving(true);
            setDone(undefined);
            api.meetings
              .create({ title: title.trim(), startAt: new Date(`${date}T${time}:00+05:30`).toISOString(), durationMin: duration, clientOrgId: clientOrgId || null, location: location || undefined, attendeeIds, addMeet: canMeet && meet })
              .then((m) => {
                const invited = m.participants.length + m.attendees.length;
                setTitle("");
                setAttendeeIds([]);
                setLocation("");
                setError(undefined);
                setDone(m.google?.synced ? `Added with a Google Meet link. Google sent the invitations to ${invited} ${invited === 1 ? "person" : "people"}.` : m.google?.error && canMeet && meet ? `Added, but without a Meet link: ${m.google.error}` : `Added.${invited ? " Everyone invited has been told." : ""}`);
                onSaved();
              })
              .catch((e: Error) => setError(e.message))
              .finally(() => setSaving(false));
          }}
        >
          {saving ? (canMeet && meet ? "Saving and creating the Meet link…" : "Saving…") : "Add meeting"}
        </Button>
      </div>
    </Card>
  );
}

function BookingSettings({ initial }: { initial: BookingPageView }) {
  const [b, setB] = useState(initial);
  const [msg, setMsg] = useState<string>();
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Your booking page</h2>
      <p className="mb-3 text-xs text-ink-muted">
        Clients book you from their portal; anyone else can use{" "}
        <a className="break-all underline" href={b.url} target="_blank" rel="noreferrer" data-testid="booking-url">
          {b.url}
        </a>
      </p>
      <div className="space-y-2 text-sm">
        <Input value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} aria-label="Booking title" />
        <div className="flex flex-wrap gap-1">
          {DAYS.map((label, i) => (
            <button key={label} onClick={() => setB({ ...b, days: b.days.includes(i + 1) ? b.days.filter((x) => x !== i + 1) : [...b.days, i + 1].sort() })} className={`px-2 py-1 text-xs ${b.days.includes(i + 1) ? "bg-charcoal text-ivory" : "border border-border"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input className="w-28" type="time" value={b.startTime} onChange={(e) => setB({ ...b, startTime: e.target.value })} aria-label="From" />
          <span>to</span>
          <Input className="w-28" type="time" value={b.endTime} onChange={(e) => setB({ ...b, endTime: e.target.value })} aria-label="Until" />
          <Select value={b.durationMin} onChange={(e) => setB({ ...b, durationMin: Number(e.target.value) })} aria-label="Call length">
            {[15, 30, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} min calls
              </option>
            ))}
          </Select>
        </div>
        <label className="flex items-center gap-2">
          Notice
          <Input className="w-20" type="number" min={0} max={72} value={b.noticeHours} onChange={(e) => setB({ ...b, noticeHours: Number(e.target.value) })} aria-label="Notice hours" />
          hours
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={b.active} onChange={(e) => setB({ ...b, active: e.target.checked })} /> Booking link is on
        </label>
        <Button
          onClick={() =>
            api.meetings
              .saveBookingPage({ title: b.title, durationMin: b.durationMin as 15 | 30 | 45 | 60, days: b.days, startTime: b.startTime, endTime: b.endTime, noticeHours: b.noticeHours, active: b.active })
              .then((x) => {
                setB(x);
                setMsg("Saved.");
              })
              .catch((e: Error) => setMsg(e.message))
          }
        >
          Save booking page
        </Button>
        {msg && <p className="text-xs text-ink-muted">{msg}</p>}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ client portal

export function ClientMeetings() {
  const list = useLoad(() => api.meetings.clientList(), { live: ["Meeting", "MeetingParticipant"] });
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState<string>();
  if (!list.data) return <LoadState loading={list.loading} error={list.error} />;
  const d = list.data;
  // New look: the lobby card at the top shows the next booked call, else the newest request (like Meet's "Ready to join?").
  const next = d.upcoming[0];
  const asked = d.requests[0];
  const lead = next ?? asked;
  const hostName = lead?.host.name ?? d.am?.name ?? "Client Manager";
  return (
    <>
      <PageTitle
        title="Meetings"
        subtitle={d.am ? `Request a meeting with BMU. ${d.am.name}, your Client Manager, arranges it with the right people and confirms the time.` : "Your Client Manager will set up meetings with you."}
        action={d.am && !booking ? <Button onClick={() => setBooking(true)} data-testid="book-call">Request a meeting</Button> : undefined}
      />
      {error && <p className="mb-4 border border-red bg-red/10 px-3 py-2 text-sm">{error}</p>}
      <section className="meeting-lobby design-only-block" aria-label="Your next meeting">
        <div className="meeting-lobby-stage">
          <span className="meeting-lobby-glow" aria-hidden />
          <span className="meeting-lobby-avatar" aria-hidden>
            {hostName.charAt(0).toUpperCase()}
          </span>
          <span className="meeting-lobby-name">
            <span className="meeting-lobby-name-dot" aria-hidden />
            {hostName}
            <span className="meeting-lobby-name-role">{lead && lead.host.name !== d.am?.name ? "Host" : "Client Manager"}</span>
          </span>
          <span className="meeting-lobby-badge">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 7h12v10H3zM15 10l6-3v10l-6-3" /></svg>
            {next?.joinUrl && /^https:\/\/meet\.google\.com\//i.test(next.joinUrl) ? "Google Meet" : "Video call"}
          </span>
        </div>
        <div className="meeting-lobby-info">
          <p className="meeting-lobby-kicker">{next ? "Your next meeting" : asked ? "Meeting requested" : "No meeting booked"}</p>
          {lead ? (
            <>
              <p className="meeting-lobby-time">{whenLabel(lead.startAt)}</p>
              <p className="meeting-lobby-meta">
                <span className="client-chip">{lead.durationMin} min</span>
                <span className="client-chip">with {lead.host.name}</span>
                {lead.agenda && <span className="meeting-lobby-agenda">{lead.agenda}</span>}
              </p>
              {next?.joinUrl ? (
                <div className="meeting-lobby-join">
                  <JoinButton url={next.joinUrl} as={next.joinAs} />
                </div>
              ) : (
                <p className="meeting-lobby-note">{next ? "The join link appears here once the meeting is set up." : "Your Client Manager is arranging it and will confirm the time."}</p>
              )}
            </>
          ) : (
            <p className="meeting-lobby-note">{d.am ? `Ask for a call any time. ${d.am.name} sets it up with the right people.` : "Your Client Manager will set up meetings with you."}</p>
          )}
        </div>
      </section>
      {booking && <ClientRequestForm onDone={() => { setBooking(false); list.reload(); }} />}
      {!!d.requests.length && (
        <>
          <h2 className="client-section-title mb-2 mt-6 font-semibold">Requested <span className="client-section-count client-section-count-amber design-only-inline">{d.requests.length}</span></h2>
          <div className="client-meeting-list mb-8 border-t border-border">
            {d.requests.map((m) => (
              <ClientMeetingRow key={m.id} m={m} onCancel={() => window.confirm("Cancel this request?") && api.meetings.clientCancel(m.id).then(list.reload).catch((e: Error) => setError(e.message))} />
            ))}
          </div>
        </>
      )}
      <h2 className="client-section-title mb-2 mt-6 font-semibold">Upcoming {!!d.upcoming.length && <span className="client-section-count design-only-inline">{d.upcoming.length}</span>}</h2>
      <div className="client-meeting-list mb-8 border-t border-border">
        {d.upcoming.map((m) => (
          <ClientMeetingRow key={m.id} m={m} onCancel={() => window.confirm("Cancel this meeting?") && api.meetings.clientCancel(m.id).then(list.reload).catch((e: Error) => setError(e.message))} />
        ))}
        {!d.upcoming.length && <p className="client-meeting-empty py-6 text-center text-sm text-ink-muted">No meetings scheduled.</p>}
      </div>
      <h2 className="client-section-title mb-2 font-semibold">Past calls</h2>
      <div className="client-meeting-list border-t border-border">
        {d.past.map((m) => (
          <div key={m.id} className="client-meeting-card client-meeting-card-past border-b border-border py-3 text-sm">
            <div className="flex min-w-0 items-start gap-4">
            <MeetingDateBlock iso={m.startAt} zone="Asia/Kolkata" tone="past" />
            <div className="min-w-0">
            <p className="font-medium">
              {m.title} <span className="text-xs font-normal text-ink-muted">· {whenLabel(m.startAt)}</span>
              {m.ended && (
                <span className="ml-2">
                  <Badge tone="green">Completed</Badge>
                </span>
              )}
              {m.status === "cancelled" && (
                <span className="ml-2">
                  <Badge>Cancelled</Badge>
                </span>
              )}
            </p>
            {m.ended && <p className="mt-0.5 text-xs text-ink-muted">This meeting has ended. The link is closed.</p>}
            {m.summary && <p className="mt-1 text-ink-muted">{m.summary}</p>}
            {!!m.actionItems.length && (
              <ul className="mt-1 list-disc pl-5 text-xs text-ink-muted">
                {m.actionItems.map((a, i) => (
                  <li key={i}>{a.text}</li>
                ))}
              </ul>
            )}
            </div>
            </div>
          </div>
        ))}
        {!d.past.length && <p className="client-meeting-empty py-6 text-center text-sm text-ink-muted">Nothing yet.</p>}
      </div>
    </>
  );
}

/** Next call card for the client home page. */
export function NextMeetingCard({ list }: { list: MeetingList & { am: { name: string } | null } }) {
  const next = list.upcoming[0];
  return (
    <div className="border border-border p-4 text-sm" data-testid="next-meeting">
      <p className="text-xs uppercase tracking-wide text-ink-muted">Next call</p>
      {next ? (
        <>
          <p className="mt-1 font-medium">
            {whenLabel(next.startAt)} with {next.host.name}
          </p>
          {next.joinUrl && (
            <p className="mt-2">
              <JoinButton url={next.joinUrl} />
            </p>
          )}
        </>
      ) : (
        <p className="mt-1">No call booked.</p>
      )}
      <Link href="/client/meetings" className="mt-2 inline-block underline">
        {next ? "See meetings" : list.am ? `Request a meeting with ${list.am.name}` : "Meetings"}
      </Link>
    </div>
  );
}
