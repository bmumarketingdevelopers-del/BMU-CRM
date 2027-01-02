import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { contentPlanState, contentPlanItemSchema, parsePlanCell, parsePlanSheet, sheetMonthOf } from "./content-plan.js";
import { buildXlsx, type XlsxCell } from "./xlsx.js";
import { readCsv, readSheetFile, readXlsx } from "./xlsx-read.js";

const n = null;
/** The Cafe Social Crust January sheet, as the team makes it. */
const CAFE: XlsxCell[][] = [
  ["CAFE SOCIAL CRUST - SOCIAL CALENDAR | JAN"],
  ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  [n, n, 1, 2, 3, 4, 5],
  [n, n, "Reel + Story", "POSTE", "Reel + Story", "Reel + Story", "Reel + Story"],
  [6, 7, 8, 9, 10, 11, 12],
  [n, "Reel + Story", "Reel + Story", "post+Reel + Story", "Reel + Story", "Reel + Story", "post+Reel + Story"],
  [13, 14, 15, 16, 17, 18, 19],
  [n, "Reel + Story", "Reel + Story"],
  [20, 21, 22, 23, 24, 25, 26],
  [],
  [27, 28, 29, 30, 31],
];
const sheet = (rows: XlsxCell[][], name = "Sheet1") => ({ name, rows: rows.map((r) => r.map((c) => c ?? null)) });
const on = (items: { day: string; type: string }[], day: string) => items.filter((i) => i.day === day).map((i) => i.type);

/** Repacks a stored zip as a compressed one, the way Excel saves it. */
function compress(zip: Uint8Array) {
  const b = Buffer.from(zip);
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let at = 0;
  let offset = 0;
  while (b.readUInt32LE(at) === 0x04034b50) {
    const size = b.readUInt32LE(at + 18);
    const nameLen = b.readUInt16LE(at + 26);
    const head = Buffer.from(b.subarray(at, at + 30 + nameLen));
    const data = deflateRawSync(b.subarray(at + 30 + nameLen, at + 30 + nameLen + size));
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(data.length, 18);
    const cd = Buffer.alloc(46 + nameLen);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(size, 24);
    cd.writeUInt16LE(nameLen, 28);
    cd.writeUInt32LE(offset, 42);
    head.copy(cd, 46, 30);
    parts.push(head, data);
    central.push(cd);
    offset += head.length + data.length;
    at += 30 + nameLen + size;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...central, end]));
}

describe("content calendar import", () => {
  it("splits a day's cell into what goes out", () => {
    expect(parsePlanCell("post+Reel + Story").map((x) => x.type)).toEqual(["post", "reel", "story"]);
    expect(parsePlanCell("POSTE")).toEqual([{ type: "post", title: null }]);
    expect(parsePlanCell("Reel: Kitchen tour")).toEqual([{ type: "reel", title: "Kitchen tour" }]);
    expect(parsePlanCell("Republic Day")).toEqual([{ type: "other", title: "Republic Day" }]);
  });

  it("reads the month grid by date number, from a compressed workbook", async () => {
    const [s] = await readXlsx(compress(buildXlsx([{ name: "Jan", rows: CAFE }])));
    expect(sheetMonthOf(s)).toEqual({ month: 1, year: null });
    const p = parsePlanSheet(s, "2027-01");
    expect(p.layout).toBe("month");
    expect(p.items).toHaveLength(27);
    expect(on(p.items, "2027-01-01")).toEqual(["reel", "story"]);
    expect(on(p.items, "2027-01-02")).toEqual(["post"]);
    expect(on(p.items, "2027-01-09")).toEqual(["post", "reel", "story"]);
    expect(on(p.items, "2027-01-15")).toEqual(["reel", "story"]);
    expect(on(p.items, "2027-01-16")).toEqual([]);
    // 1 January 2027 is a Friday; the sheet has it on a Tuesday.
    expect(p.warnings.join(" ")).toContain("date 1 is a Tuesday");
    expect(p.items.every((i) => contentPlanItemSchema.safeParse(i).success)).toBe(true);
    expect(parsePlanSheet(s, "2019-01").warnings).toEqual([]);
    expect(parsePlanSheet(s, "2027-02").warnings[0]).toContain("says Jan");
  });

  it("reads real Excel dates, merged columns, and leaves out the neighbouring months", () => {
    const serial = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25_569;
    const p = parsePlanSheet(
      sheet([
        ["Sun", n, "Mon", n, "Tue", n, "Wed", n, "Thu", n, "Fri", n, "Sat", n],
        [serial("2026-12-27"), n, serial("2026-12-28"), n, serial("2026-12-29"), n, serial("2026-12-30"), n, serial("2026-12-31"), n, serial("2027-01-01"), n, serial("2027-01-02"), n],
        ["Reel", n, n, n, n, n, n, n, n, n, "Story", n, n, "Post"],
        [serial("2027-01-03"), n, serial("2027-01-04"), n, serial("2027-01-05")],
        ["Ad"],
      ]),
      "2027-01",
    );
    expect(p.items.map((i) => `${i.day} ${i.type}`)).toEqual(["2027-01-01 story", "2027-01-02 post", "2027-01-03 ad"]);
  });

  it("leaves out spill-over day numbers and days the month doesn't have", () => {
    const week = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const p = parsePlanSheet(sheet([week, [30, 31, 1, 2, 3, 4, 5], ["Reel", "Reel", "Post"], [27, 28, 29, 30, 31, 1, 2], [n, "Post", "Post", n, n, "Reel"]]), "2027-02");
    expect(p.items.map((i) => i.day)).toEqual(["2027-02-01", "2027-02-28"]);
    expect(p.warnings.some((w) => w.includes("doesn't have"))).toBe(true);
  });

  it("reads a list, day first, and says which rows it can't read", async () => {
    const csv = 'Date,Type,Title,Platform,Caption\n5/1/2027,Reel + Story,"Kitchen, tour",Instagram,Hello\n6 Jan,Post,Menu,FB,\nsoon,Post,x,,\n31/2/2027,Post,y,,\n';
    const [s] = await readSheetFile("plan.csv", new TextEncoder().encode(csv));
    const p = parsePlanSheet(s, "2027-01");
    expect(p.items).toEqual([
      { day: "2027-01-05", type: "reel", title: "Kitchen, tour", channel: "instagram", caption: "Hello" },
      { day: "2027-01-05", type: "story", title: "Kitchen, tour", channel: "instagram", caption: "Hello" },
      { day: "2027-01-06", type: "post", title: "Menu", channel: "facebook", caption: null },
    ]);
    expect(p.warnings[0]).toContain("2 rows");
  });

  it("explains sheets and files it can't use", async () => {
    expect(parsePlanSheet(sheet([["Budget", "Amount"]]), "2027-01").warnings[0]).toContain("couldn't find a calendar");
    await expect(readSheetFile("old.xls", new Uint8Array([0xd0, 0xcf]))).rejects.toThrow(".xlsx");
    expect(readCsv('a,"b ""c"""\n1,')).toEqual([["a", 'b "c"'], [1, null]]);
  });
});

describe("contentPlanState", () => {
  it("is not posted only once its day has passed", () => {
    const i = { day: "2027-01-05", postedAt: null, postponedFrom: null };
    expect(contentPlanState(i, "2027-01-05")).toBe("planned");
    expect(contentPlanState(i, "2027-01-06")).toBe("missed");
    expect(contentPlanState({ ...i, postponedFrom: "2027-01-02" }, "2027-01-05")).toBe("postponed");
    expect(contentPlanState({ ...i, postedAt: "2027-01-05T10:00:00Z" }, "2027-01-09")).toBe("posted");
  });
});
