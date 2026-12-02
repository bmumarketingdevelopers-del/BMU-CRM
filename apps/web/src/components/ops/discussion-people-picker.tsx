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

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div className="grid gap-2" data-testid="discussion-people-picker">
      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="People added">
          <span className="text-xs text-ink-muted">{picked.length} added:</span>
          {picked.map((p) => (
            <button key={p.id} type="button" onClick={() => toggle(p.id)} className="inline-flex items-center gap-1 rounded-full border border-charcoal bg-charcoal py-0.5 pr-2 pl-0.5 text-xs text-ivory" aria-label={`Remove ${p.name}`}>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ivory/20 text-[10px] font-semibold">{initials(p.name)}</span>
              {p.name} <span aria-hidden>✕</span>
            </button>
          ))}
          <button type="button" onClick={() => onChange([])} className="text-xs text-ink-muted underline hover:text-ink">
            Clear
          </button>
        </div>
      )}
      <input className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm" placeholder="Search by name, department or role" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-72 overflow-y-auto rounded-md border border-border" role="group" aria-label="People">
        {loading && <p className="ui-loading px-3 py-3 text-sm text-ink-muted">Loading people…</p>}
        {!loading && groups.length === 0 && <p className="px-3 py-3 text-sm text-ink-muted">{needle ? "Nobody matches your search." : "No one else on the team yet."}</p>}
        {groups.map(([dept, list]) => {
          const allIn = list.every((p) => value.includes(p.id));
          return (
            <div key={dept} className="border-b border-border last:border-b-0">
              <div className="sticky top-0 flex items-center justify-between bg-canvas px-3 py-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
                  {dept} · {list.length}
                </span>
                <button type="button" onClick={() => onChange(allIn ? value.filter((id) => !list.some((p) => p.id === id)) : [...new Set([...value, ...list.map((p) => p.id)])])} className="text-[11px] text-ink-muted underline hover:text-ink">
                  {allIn ? "Remove all" : "Add all"}
                </button>
              </div>
              <ul>
                {list.map((p) => {
                  const on = value.includes(p.id);
                  return (
                    <li key={p.id}>
                      <label className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-canvas ${on ? "bg-green/10" : ""}`}>
                        <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="h-4 w-4 accent-[var(--color-charcoal)]" />
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${on ? "bg-charcoal text-ivory" : "bg-canvas text-charcoal"}`} aria-hidden>
                          {initials(p.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-charcoal">{p.name}</span>
                          {p.title && <span className="block truncate text-xs text-ink-muted">{p.title}</span>}
                        </span>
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
