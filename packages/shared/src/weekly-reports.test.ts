import { describe, expect, it } from "vitest";
import { draftWeek, isWebLink, reportFileProblem, type WeekTask, isYm, isYmd, joinReports, monthReportWeeks, shiftMonth, weekReportMonth, weekStartOf, weeklyReportSchema } from "./weekly-reports.js";

const r = (o: Partial<{ completed: string[]; pending: string[]; blocked: string[]; waiting: string[] }>) => ({ completed: [], pending: [], blocked: [], waiting: [], ...o });

describe("weekly reports", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekStartOf("2026-12-28")).toBe("2026-12-28");
    expect(weekStartOf("2026-12-30")).toBe("2026-12-28");
    expect(weekStartOf("2027-01-03")).toBe("2026-12-28");
  });

  it("every week counts in exactly one month: the one with most of its days", () => {
    expect(weekReportMonth("2026-12-28")).toBe("2026-12"); // 4 days in December, 3 in January
    expect(weekReportMonth("2026-06-29")).toBe("2026-07"); // 2 days in June, 5 in July
    const all: string[] = [];
    for (let m = "2026-01"; m <= "2027-12"; m = shiftMonth(m, 1)) all.push(...monthReportWeeks(m));
    expect(new Set(all).size).toBe(all.length);
    all.slice(1).forEach((w, i) => expect(Date.parse(w) - Date.parse(all[i]!)).toBe(7 * 86_400_000));
    expect(monthReportWeeks("2026-12")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  });

  it("joins reports: completed once each, open items from the latest only", () => {
    const j = joinReports([r({ completed: ["Reel A"], pending: ["Reel B", "Reel C"], blocked: ["Music"] }), r({ completed: ["Reel B", "reel a "], pending: ["Reel C", "Reel B"] })]);
    expect(j).toEqual({ completed: ["Reel A", "Reel B"], pending: ["Reel C"], blocked: [], waiting: [] });
    expect(joinReports([])).toEqual(r({}));
  });

  it("drafts the week from the person's tasks, then adds what only the daily reports say", () => {
    const from = new Date("2026-12-21T00:00:00+05:30");
    const to = new Date("2026-12-28T00:00:00+05:30");
    const d = (s: string) => new Date(`${s}T12:00:00+05:30`);
    const t = (title: string, status: string, o: Partial<WeekTask> = {}): WeekTask => ({ title, status, createdAt: d("2026-12-22"), completedAt: null, startedAt: null, deadline: null, archivedAt: null, ...o });
    const tasks = [
      t("Done this week", "done", { completedAt: d("2026-12-23") }),
      t("Done, then archived", "done", { completedAt: d("2026-12-23"), archivedAt: d("2026-12-24") }),
      t("Done last week", "done", { createdAt: d("2026-12-14"), completedAt: d("2026-12-18") }),
      t("Done after the week", "done", { completedAt: d("2026-12-29") }),
      t("In progress", "in_progress"),
      t("Planned for January", "todo", { createdAt: d("2026-12-10"), deadline: d("2027-01-20") }),
      t("Old and overdue", "todo", { createdAt: d("2026-12-01"), deadline: d("2026-12-19") }),
      t("Added after the week", "todo", { createdAt: d("2026-12-29") }),
      t("Stuck", "blocked"),
      t("With QC", "in_qc"),
      t("Archived", "todo", { archivedAt: d("2026-12-23") }),
      t("Dropped", "cancelled"),
    ];
    const daily = [r({ completed: ["Client call", "done this week"], pending: ["In progress", "Dropped"], blocked: ["Stuck (no footage)", "Wi-Fi down"] })];
    expect(draftWeek(tasks, daily, from, to)).toEqual({
      completed: ["Done this week", "Done, then archived", "Client call"],
      pending: ["Done after the week", "In progress", "Old and overdue"],
      blocked: ["Stuck", "Wi-Fi down"],
      waiting: ["With QC"],
    });
  });

  it("proof of work: allowed files and links", () => {
    expect(reportFileProblem("banner.PNG", 1000)).toBeNull();
    expect(reportFileProblem("page.html", 1000)).toMatch(/PNG/);
    expect(reportFileProblem("x.constructor", 1)).toMatch(/PNG/);
    expect(reportFileProblem("big.zip", 11 * 1024 * 1024)).toMatch(/10 MB/);
    expect(isWebLink("https://figma.com/file/hero-ui")).toBe(true);
    expect(isWebLink("javascript:alert(1)")).toBe(false);
  });

  it("checks dates and refuses an empty report", () => {
    expect(isYmd("2026-02-30")).toBe(false);
    expect(isYmd("yesterday")).toBe(false);
    expect(isYm("2026-13")).toBe(false);
    expect(weeklyReportSchema.safeParse({ week: "2026-12-30" }).success).toBe(false);
    expect(weeklyReportSchema.safeParse({ week: "2026-12-30", note: "Good week" }).success).toBe(true);
  });
});
