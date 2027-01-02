"use client";

import { CalendarClients } from "@/components/deliver/calendar-clients";
import { PageTitle } from "@/components/ui";
import { PublishingSettings, ResultsSummary } from "@/components/creative/publishing";

export default function TeamContentCalendarPage() {
  return (
    <>
      <PageTitle
        title="Content calendar"
        subtitle="Pick a client to open their calendar. Plan each day by hand or import their Excel, then schedule approved posts and mark them published."
      />
      <CalendarClients />
      <ResultsSummary mode="team" />
      <PublishingSettings />
    </>
  );
}
