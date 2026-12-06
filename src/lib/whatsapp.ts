// Parses a WhatsApp "Export chat" .txt file (iPhone or Android format).
// Pure function with no Node APIs, so it runs in the browser (to preview senders) and on the server.

export type ParsedMessage = {
  sender: string;
  sentAt: string; // local time "YYYY-MM-DDTHH:mm:ss" (WhatsApp exports carry no timezone)
  body: string;
};

export type ParseResult = {
  messages: ParsedMessage[];
  senders: string[]; // ordered by message count, most first
  skipped: number;   // system lines and media placeholders
};

// iPhone:  [11/16/26, 8:02:11 AM] Name: text
// Android: 11/16/26, 8:02 AM - Name: text
const IOS = /^\[(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp]\.?\s?[Mm]\.?)?\] ([^:]+?): ([\s\S]*)$/;
const ANDROID = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp]\.?\s?[Mm]\.?)? - ([^:]+?): ([\s\S]*)$/;

const SYSTEM_PATTERNS = [
  /end-to-end encrypted/i,
  /cifrados de extremo a extremo/i,
];
const MEDIA_PATTERNS = [
  /^(image|video|audio|sticker|GIF|document) omitted$/i,
  /^<Media omitted>$/i,
  /^(imagen|video|audio|sticker) omitid[oa]$/i,
  /^<Multimedia omitido>$/i,
  /^This message was deleted$/i,
  /^Se eliminó este mensaje$/i,
];

// Invisible characters WhatsApp sprinkles in (LTR marks, narrow no-break spaces before AM/PM)
function clean(s: string) {
  return s.replace(/[‎‏‪-‮]/g, "").replace(/[  ]/g, " ");
}

type RawHeader = {
  a: number; b: number; c: number;
  h: number; m: number; s: number;
  ampm?: string;
  sender: string;
  body: string;
};

function matchHeader(line: string): RawHeader | null {
  const mm = line.match(IOS) ?? line.match(ANDROID);
  if (!mm) return null;
  return {
    a: +mm[1], b: +mm[2], c: +mm[3],
    h: +mm[4], m: +mm[5], s: mm[6] ? +mm[6] : 0,
    ampm: mm[7],
    sender: mm[8].trim(),
    body: mm[9],
  };
}

// Dates are M/D/Y, D/M/Y or Y/M/D depending on phone locale. Decide once per file.
function detectDateOrder(headers: RawHeader[]): "MDY" | "DMY" | "YMD" {
  if (headers.some((h) => h.a > 31)) return "YMD";
  if (headers.some((h) => h.a > 12)) return "DMY";
  if (headers.some((h) => h.b > 12)) return "MDY";
  return "MDY"; // ambiguous: default to US
}

function toIso(h: RawHeader, order: "MDY" | "DMY" | "YMD"): string {
  let y: number, mo: number, d: number;
  if (order === "YMD") [y, mo, d] = [h.a, h.b, h.c];
  else if (order === "DMY") [d, mo, y] = [h.a, h.b, h.c];
  else [mo, d, y] = [h.a, h.b, h.c];
  if (y < 100) y += 2000;

  let hour = h.h;
  if (h.ampm) {
    const pm = h.ampm.toLowerCase().startsWith("p");
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
  }
  const p = (n: number) => String(n).padStart(2, "0");
  return `${y}-${p(mo)}-${p(d)}T${p(hour)}:${p(h.m)}:${p(h.s)}`;
}

export function parseWhatsApp(text: string): ParseResult {
  const lines = clean(text).split(/\r?\n/);

  // Group continuation lines into the message above them
  const raw: RawHeader[] = [];
  for (const line of lines) {
    const header = matchHeader(line);
    if (header) raw.push(header);
    else if (raw.length && line.trim()) raw[raw.length - 1].body += "\n" + line;
  }

  const order = detectDateOrder(raw);
  const messages: ParsedMessage[] = [];
  let skipped = 0;

  for (const h of raw) {
    const body = h.body.trim();
    if (!body || SYSTEM_PATTERNS.some((r) => r.test(body)) || MEDIA_PATTERNS.some((r) => r.test(body))) {
      skipped++;
      continue;
    }
    messages.push({ sender: h.sender, sentAt: toIso(h, order), body });
  }

  const counts = new Map<string, number>();
  for (const m of messages) counts.set(m.sender, (counts.get(m.sender) ?? 0) + 1);
  const senders = [...counts.entries()].sort((x, y) => y[1] - x[1]).map(([s]) => s);

  return { messages, senders, skipped };
}

// Convert a WhatsApp-style stamp like "11/16/26, 8:40:52 AM" to our ISO format (used by evals)
export function stampToIso(stamp: string): string | null {
  const h = matchHeader(`[${stamp}] x: y`);
  return h ? toIso(h, "MDY") : null;
}
