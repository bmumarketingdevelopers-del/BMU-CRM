"use client";

import type { ReactNode } from "react";
import { Package, Palette, Stack, Target, UsersThree } from "@phosphor-icons/react";
import type { PlanContent, PlanView } from "@bmu/shared";
import { IconTile } from "./tasks/task-design";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

/** Read-only plan, used by the team (once locked) and by the client approvals page. */
export function PlanContentView({ content }: { content: PlanContent }) {
  return (
    <div className="plan-content space-y-4 text-sm">
      <Field label="Objectives" value={content.objectives} icon={<IconTile icon={Target} tone="blue" size="sm" />} />
      <Field label="Audience" value={content.audience} icon={<IconTile icon={UsersThree} tone="violet" size="sm" />} />
      <div className="plan-field">
        <p className="plan-field-label text-xs uppercase tracking-wide text-ink-muted">
          <IconTile icon={Stack} tone="green" size="sm" />
          Content pillars
        </p>
        <div className="mt-1 flex flex-wrap gap-2">
          {content.pillars.map((p) => (
            <span key={p} className="plan-pillar bg-canvas px-2 py-0.5 text-charcoal">
              {p}
            </span>
          ))}
          {content.pillars.length === 0 && <span className="text-ink-muted">None</span>}
        </div>
      </div>
      <Field label="Creative direction" value={content.creativeDirection} icon={<IconTile icon={Palette} tone="amber" size="sm" />} />
      <div className="plan-field plan-field-wide">
        <p className="plan-field-label text-xs uppercase tracking-wide text-ink-muted">
          <IconTile icon={Package} tone="teal" size="sm" />
          Deliverables ({content.deliverables.length})
        </p>
        <ul className="plan-deliverables mt-1 divide-y divide-border border border-border">
          {content.deliverables.map((d, i) => (
            <li key={i} className="plan-deliverable flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className="plan-deliverable-type capitalize text-ink-muted">{d.type}</span>
                <span className="classic-only">·</span>
                <span className="plan-deliverable-title">{d.title}</span>
              </span>
              {d.due && <span className="plan-deliverable-due text-ink-muted">{day.format(new Date(d.due))}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Field({ label, value, icon }: { label: string; value: string; icon?: ReactNode }) {
  return (
    <div className="plan-field">
      <p className="plan-field-label text-xs uppercase tracking-wide text-ink-muted">
        {icon}
        {label}
      </p>
      <p className="plan-field-value mt-1 whitespace-pre-wrap">{value || <span className="text-ink-muted">Not set</span>}</p>
    </div>
  );
}

export function PlanComments({ plan }: { plan: PlanView }) {
  if (plan.clientComments.length === 0) return null;
  return (
    <div className="plan-feedback mt-4 border-l-4 border-amber bg-amber/10 px-4 py-3 text-sm">
      <p className="font-semibold">Client feedback</p>
      <ul className="mt-2 space-y-2">
        {plan.clientComments.map((c, i) => (
          <li key={i}>
            <p className="whitespace-pre-wrap">{c.body}</p>
            <p className="text-xs text-ink-muted">
              {c.author} · {day.format(new Date(c.at))}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
