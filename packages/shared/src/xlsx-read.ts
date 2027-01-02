// A small Excel (.xlsx) and CSV reader with no dependencies: the text and numbers of every visible sheet.
// Works in the browser and Node (both have DecompressionStream). Formulas give their last saved value.

export type SheetCell = string | number | null;
export type SheetGrid = { name: string; rows: SheetCell[][]; date1904?: boolean };

const MAX_UNZIPPED = 60 * 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_COLS = 200;

const unesc = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const attr = (tag: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return m ? unesc(m[1] ?? m[2] ?? "") : undefined;
};

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNZIPPED) throw new Error("This Excel file is too big to read");
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The files in a zip, by name; each is unpacked only when asked for. */
function unzip(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("This is not a readable Excel file");
  const dec = new TextDecoder();
  const files = new Map<string, () => Promise<string>>();
  let p = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("This Excel file is damaged");
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen)).replace(/^\//, "");
    files.set(name, async () => {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = b.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw new Error("This Excel file is packed in a way we can't read");
      return dec.decode(method === 8 ? await inflate(raw) : raw);
    });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

/** All the text inside an element, without phonetic hints. */
const textOf = (xml: string) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => unesc(m[1])).join("");

const colIndex = (ref: string) => [...ref.replace(/[^A-Z]/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function sheetRows(xml: string, strings: string[]): SheetCell[][] {
  const rows: SheetCell[][] = [];
  let next = 0;
  for (const rm of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const r = Number(attr(rm[1], "r") ?? next + 1) - 1;
    next = r + 1;
    if (r >= MAX_ROWS) break;
    const row: SheetCell[] = [];
    let c = -1;
    for (const cm of (rm[2] ?? "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attr(cm[1], "r");
      c = ref ? colIndex(ref) : c + 1;
      if (c >= MAX_COLS || !cm[2]) continue;
      const type = attr(cm[1], "t");
      const raw = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(cm[2])?.[1];
      let value: SheetCell = null;
      if (type === "inlineStr") value = textOf(cm[2]);
      else if (raw === undefined || type === "e") value = null;
      else if (type === "s") value = strings[Number(raw)] ?? null;
      else if (type === "str" || type === "d") value = unesc(raw);
      else value = Number.isFinite(Number(raw)) ? Number(raw) : unesc(raw);
      row[c] = value === "" ? null : value;
    }
    rows[r] = Array.from(row, (x) => x ?? null);
  }
  return Array.from(rows, (x) => x ?? []);
}

export async function readXlsx(data: Uint8Array): Promise<SheetGrid[]> {
  const files = unzip(data);
  const book = await files.get("xl/workbook.xml")?.();
  const rels = await files.get("xl/_rels/workbook.xml.rels")?.();
  if (!book || !rels) throw new Error("This is not an Excel (.xlsx) file");
  const targets = new Map([...rels.matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)].map((m) => [attr(m[1], "Id"), attr(m[1], "Target") ?? ""]));
  const shared = await files.get("xl/sharedStrings.xml")?.();
  const strings = shared ? [...shared.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => textOf(m[1] ?? "")) : [];
  const date1904 = /^(1|true)$/.test(attr(/<(?:\w+:)?workbookPr\b([^>]*)>/.exec(book)?.[1] ?? "", "date1904") ?? "");
  const out: SheetGrid[] = [];
  for (const m of book.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)) {
    if (/hidden/i.test(attr(m[1], "state") ?? "")) continue;
    const target = targets.get(attr(m[1], "(?:\\w+:)?id")) ?? "";
    const xml = await files.get(target.startsWith("/") ? target.slice(1) : `xl/${target}`)?.();
    if (xml) out.push({ name: attr(m[1], "name") ?? `Sheet ${out.length + 1}`, rows: sheetRows(xml, strings), date1904 });
  }
  return out;
}

export function readCsv(text: string): SheetCell[][] {
  const rows: SheetCell[][] = [];
  let row: SheetCell[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    const t = cell.trim();
    row.push(t === "" ? null : /^\d{1,5}$/.test(t) ? Number(t) : t);
    cell = "";
  };
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') cell += s[++i];
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") endCell();
    else if (ch === "\n") {
      endCell();
      rows.push(row);
      row = [];
    } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) {
    endCell();
    rows.push(row);
  }
  return rows.slice(0, MAX_ROWS);
}

/** Reads an .xlsx or .csv by its file name. */
export async function readSheetFile(name: string, data: Uint8Array): Promise<SheetGrid[]> {
  if (/\.csv$/i.test(name)) return [{ name: "CSV", rows: readCsv(new TextDecoder().decode(data)) }];
  if (data[0] !== 0x50 || data[1] !== 0x4b) throw new Error("Save the file as an Excel workbook (.xlsx) or CSV, then import it. Older .xls and password-protected files can't be read.");
  return readXlsx(data);
}
