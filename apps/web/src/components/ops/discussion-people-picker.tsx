"use client";

/**
 * v62: who to add to a discussion. Search by name, department or job title; people grouped by department, each with
 * initials and job title; the ones picked sit on top (tap ✕ to remove); "Add all" adds a whole department.
 */
import { useMemo, useState } from "react";

export type DiscussionPerson = { id: string; name: string; department?: string | null; title?: string | null };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export function DiscussionPeoplePicker({ people, value, onChange, loading }: { people: DiscussionPerson[]; value: string[]; onChange: (ids: string[]) => void; loading?: boolean }) {
  const [q, setQ] = useState("");
  // Hari, 3 Dec 2026: department pills on top ("All" or one department), like the type pills in the chat list.
  const [dept, setDept] = useState("");
  const needle = q.trim().toLowerCase();
  const picked = value.map((id) => people.find((p) => p.id === id)).filter((p): p is DiscussionPerson => !!p);

  const groups = useMemo(() => {
    const shown = people.filter((p) => !needle || [p.name, p.department, p.title].some((x) => x?.toLowerCase().includes(needle)));
    const byDept = new Map<string, DiscussionPerson[]>();
    for (const p of shown) {
      const d = p.department || "No department";
      byDept.set(d, [...(byDept.get(d) ?? []), p]);
    }
    return [...byDept.entries()].sort(([a], [b]) => (a === "No department" ? 1 : b === "No department" ? -1 : a.localeCompare(b)));
  }, [people, needle]);
  /** Every department (not only the ones matching the search), for the pills. */
  const departments = useMemo(() => [...new Set(people.map((p) => p.department || "No department"))].sort((a, b) => (a === "No department" ? 1 : b === "No department" ? -1 : a.localeCompare(b))), [people]);
  const shownGroups = dept ? groups.filter(([d]) => d === dept) : groups;

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  // Hari, 3 Dec 2026: search first, then the people picked (as chips), then each department with its people; the tick
  // sits at the end of each row, like adding people in a chat app. Same people, same picking, same "Add all".
  return (
    <div className="people-picker grid gap-2.5" data-testid="discussion-people-picker">
      <label className="people-picker-search-wrap relative block">
        <svg viewBox="0 0 24 24" className="people-picker-search-icon pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input className="people-picker-search w-full rounded-md border border-border bg-surface py-2 pr-3 pl-9 text-sm" placeholder="Search by name, department or role" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {picked.length > 0 && (
        <div className="people-picker-picked grid gap-1.5" aria-label="People added">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>
              <strong className="text-ink">{picked.length}</strong> added
            </span>
            <button type="button" onClick={() => onChange([])} className="people-picker-clear text-xs text-ink-muted underline hover:text-ink">
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {picked.map((p) => (
              <button key={p.id} type="button" onClick={() => toggle(p.id)} className="people-picker-chip inline-flex items-center gap-1 rounded-full border border-charcoal bg-charcoal py-0.5 pr-2 pl-0.5 text-xs text-ivory" aria-label={`Remove ${p.name}`}>
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ivory/20 text-[10px] font-semibold">{initials(p.name)}</span>
                {p.name} <span aria-hidden>✕</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {departments.length > 1 && (
        <div className="people-picker-depts flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]" role="radiogroup" aria-label="Department">
          {[["", "All"], ...departments.map((d) => [d, d])].map(([key, label]) => (
            <button key={key || "all"} type="button" role="radio" aria-checked={dept === key} onClick={() => setDept(key)} className={`people-picker-dept flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs whitespace-nowrap ${dept === key ? "people-picker-dept-on bg-charcoal text-ivory" : "text-ink-muted hover:text-ink"}`}>
              {label}
              <span className="people-picker-count">{key ? people.filter((x) => (x.department || "No department") === key).length : people.length}</span>
            </button>
          ))}
        </div>
      )}
      {dept && shownGroups[0] && (() => {
        const list = shownGroups[0][1];
        const allIn = list.every((x) => value.includes(x.id));
        return (
          <div className="flex justify-end">
            <button type="button" onClick={() => onChange(allIn ? value.filter((id) => !list.some((x) => x.id === id)) : [...new Set([...value, ...list.map((x) => x.id)])])} className="people-picker-add-all text-[11px] text-ink-muted underline hover:text-ink">
              {allIn ? "Remove all" : `Add all (${list.length})`}
            </button>
          </div>
        );
      })()}
      <div className="people-picker-list max-h-72 overflow-y-auto rounded-md border border-border" role="group" aria-label="People">
        {loading && <p className="ui-loading px-3 py-3 text-sm text-ink-muted">Loading people…</p>}
        {!loading && shownGroups.length === 0 && <p className="px-3 py-3 text-sm text-ink-muted">{needle ? "Nobody matches your search." : "No one else on the team yet."}</p>}
        {shownGroups.map(([dept, list]) => {
          return (
            <div key={dept} className="people-picker-group border-b border-border last:border-b-0">
              <ul>
                {list.map((p) => {
                  const on = value.includes(p.id);
                  return (
                    <li key={p.id}>
                      <label className={`people-picker-row flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-canvas ${on ? "people-picker-row-on bg-green/10" : ""}`}>
                        <span className={`people-picker-avatar flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${on ? "people-picker-avatar-on bg-charcoal text-ivory" : "bg-canvas text-charcoal"}`} aria-hidden>
                          {initials(p.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-charcoal">{p.name}</span>
                          {p.title && <span className="block truncate text-xs text-ink-muted">{p.title}</span>}
                        </span>
                        <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="h-4 w-4 shrink-0 accent-[var(--color-charcoal)]" aria-label={`Add ${p.name}`} />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
