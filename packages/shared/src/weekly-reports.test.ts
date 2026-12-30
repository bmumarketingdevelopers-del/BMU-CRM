import { describe, expect, it } from "vitest";
import { isYm, isYmd, joinReports, monthReportWeeks, shiftMonth, weekReportMonth, weekStartOf, weeklyReportSchema } from "./weekly-reports.js";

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

  it("checks dates and refuses an empty report", () => {
    expect(isYmd("2026-02-30")).toBe(false);
    expect(isYmd("yesterday")).toBe(false);
    expect(isYm("2026-13")).toBe(false);
    expect(weeklyReportSchema.safeParse({ week: "2026-12-30" }).success).toBe(false);
    expect(weeklyReportSchema.safeParse({ week: "2026-12-30", note: "Good week" }).success).toBe(true);
  });
});
