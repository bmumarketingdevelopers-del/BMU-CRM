"use client";

import Link from "next/link";
import { use } from "react";
import { ContentCalendar } from "@/components/deliver/content-calendar";
import { ResultsSummary } from "@/components/creative/publishing";

export default function ClientContentCalendarPage({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<{ month?: string }> }) {
  const { clientId } = use(params);
  const { month } = use(searchParams);
  return (
    <>
      <Link href="/team/content-calendar" className="mb-4 inline-block text-sm text-ink-muted hover:text-ink">
        ← All clients
      </Link>
      <ContentCalendar key={`${clientId}-${month ?? ""}`} mode="team" clientId={clientId} startMonth={month && /^20\d\d-(0[1-9]|1[0-2])$/.test(month) ? month : undefined} />
      <ResultsSummary mode="team" fixedClientId={clientId} />
    </>
  );
}
