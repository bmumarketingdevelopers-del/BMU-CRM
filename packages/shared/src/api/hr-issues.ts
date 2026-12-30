import type { Transport } from "./transport.js";
import type { HrIssueInput, HrIssueSetup, HrIssueStatus, HrIssueUpdate, HrIssueView } from "../hr-issues.js";
import type { TeamEodView } from "../production.js";
import type { MonthReportView, MyWeekView, TeamWeekView, ReportFile, WeeklyReportInput } from "../weekly-reports.js";

/** v50: Raise an issue with HR, and Daily reports (end-of-day reports from the people someone oversees). */
export const hrIssuesApi = (t: Transport) => ({
  hrIssues: {
    raise: (body: HrIssueInput) => t.post<HrIssueView>("/hr-issues", body),
    mine: () => t.get<HrIssueView[]>("/hr-issues/mine"),
    /** Who my issues go to (HR, or leadership for HR people) and which issues I answer. */
    setup: () => t.get<HrIssueSetup>("/hr-issues/setup"),
    /** HR: issues raised with HR. Branch Manager / Founder: issues raised by HR. */
    inbox: (status?: HrIssueStatus | "all") => t.get<HrIssueView[]>(`/hr-issues${status ? `?status=${status}` : ""}`),
    update: (id: string, body: HrIssueUpdate) => t.patch<HrIssueView>(`/hr-issues/${id}`, body),
  },
  dailyReports: {
    /** One day (YYYY-MM-DD, default today) of end-of-day reports from the people I oversee. */
    team: (date?: string) => t.get<TeamEodView>(`/my-day/eod/team${date ? `?date=${date}` : ""}`),
  },
  /** v86: week = any date in it (YYYY-MM-DD, default this week); month = YYYY-MM (default this month). */
  weeklyReports: {
    mine: (week?: string) => t.get<MyWeekView>(`/weekly-reports/mine${week ? `?week=${week}` : ""}`),
    submit: (body: WeeklyReportInput) => t.put<MyWeekView>("/weekly-reports/mine", body),
    /** v87 proof of work: upload a file first, then send its id in the report's fileIds. */
    uploadFile: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return t.request<ReportFile>("/weekly-reports/files", { method: "POST", body: form });
    },
    team: (week?: string) => t.get<TeamWeekView>(`/weekly-reports/team${week ? `?week=${week}` : ""}`),
    month: (month?: string) => t.get<MonthReportView>(`/weekly-reports/month${month ? `?month=${month}` : ""}`),
  },
});
