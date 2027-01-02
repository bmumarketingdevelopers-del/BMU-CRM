"use client";

import { useRouter } from "next/navigation";
import { use } from "react";
import { CalendarClients } from "@/components/deliver/calendar-clients";
import { CommonCalendar } from "@/components/deliver/common-calendar";
import { Tabs } from "@/components/dash";
import { PageTitle } from "@/components/ui";
import { PublishingSettings, ResultsSummary } from "@/components/creative/publishing";

export default function TeamContentCalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; month?: string; status?: string }> }) {
  const router = useRouter();
  const params = use(searchParams);
  const view = params.view === "common" ? "common" : "clients";
  return (
    <>
      <PageTitle
        title="Content calendar"
        subtitle={
          view === "common"
            ? "Everything planned for all clients. Click a date to mark content posted, or postpone it to a new date."
            : "Pick a client to open their calendar. Plan each day by hand or import their Excel, then schedule approved posts and mark them published."
        }
      />
      <div className="mb-5">
        <Tabs
          value={view}
          onChange={(v) => router.replace(v === "common" ? "/team/content-calendar?view=common" : "/team/content-calendar", { scroll: false })}
          options={[
            { value: "clients", label: "Clients" },
            { value: "common", label: "Common calendar" },
          ]}
        />
      </div>
      {view === "common" ? (
        <CommonCalendar key={`${params.month ?? ""}-${params.status ?? ""}`} startMonth={params.month} startState={params.status} />
      ) : (
        <>
          <CalendarClients />
          <ResultsSummary mode="team" />
          <PublishingSettings />
        </>
      )}
    </>
  );
}
