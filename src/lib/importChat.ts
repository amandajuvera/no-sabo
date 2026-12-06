import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, users, conversations, messages, struggles, struggleOccurrences } from "@/db";
import { parseWhatsApp } from "./whatsapp";
import { getDetector, cleanFindings, type ChatLine, type Finding } from "./detect";

// No auth yet: everything belongs to one demo user. Swap for Supabase Auth / Clerk later.
const DEMO_EMAIL = "demo@nosabo.local";
const BATCH_SIZE = 60; // messages per detector call (both senders, for context)

export async function getDemoUser() {
  const [u] = await db
    .insert(users)
    .values({ email: DEMO_EMAIL, displayName: "Demo" })
    .onConflictDoUpdate({ target: users.email, set: { email: DEMO_EMAIL } })
    .returning();
  return u;
}

export type ImportSummary = {
  parsed: number;
  inserted: number;
  analyzed: number;
  findings: number;
  detector: string;
};

export async function importChat(opts: { text: string; selfName: string; partnerLabel: string }): Promise<ImportSummary> {
  const { messages: parsed } = parseWhatsApp(opts.text);
  if (!parsed.length) throw new Error("No messages found. Is this a WhatsApp export (.txt)?");
  if (!parsed.some((m) => m.sender === opts.selfName)) throw new Error(`No messages from "${opts.selfName}" in this file.`);

  return importMessages({
    partnerLabel: opts.partnerLabel,
    selfName: opts.selfName,
    source: "whatsapp",
    messages: parsed.map((m) => ({
      sender: m.sender === opts.selfName ? "self" : "partner",
      sentAt: m.sentAt,
      body: m.body,
    })),
  });
}

export type IncomingMessage = { sender: "self" | "partner"; sentAt: string; body: string };

// Shared by WhatsApp upload and the Mac iMessage sync. Safe to call repeatedly with
// overlapping messages: duplicates are ignored and only new messages are analyzed.
export async function importMessages(opts: {
  partnerLabel: string;
  selfName?: string;
  source: "whatsapp" | "imessage";
  messages: IncomingMessage[];
}): Promise<ImportSummary> {
  const user = await getDemoUser();

  let [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, user.id), eq(conversations.partnerLabel, opts.partnerLabel)));
  if (!conv) {
    [conv] = await db
      .insert(conversations)
      .values({ userId: user.id, partnerLabel: opts.partnerLabel, selfName: opts.selfName ?? "me", source: opts.source })
      .returning();
  }

  const rows = opts.messages.map((m) => ({
    conversationId: conv.id,
    sender: m.sender,
    sentAt: m.sentAt,
    body: m.body,
    bodyHash: createHash("sha1").update(m.body).digest("hex"),
  }));

  let inserted = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const res = await db.insert(messages).values(rows.slice(i, i + 500)).onConflictDoNothing().returning({ id: messages.id });
    inserted += res.length;
  }

  const { analyzed, findings, detector } = await analyzeConversation(user.id, conv.id);
  return { parsed: rows.length, inserted, analyzed, findings, detector };
}

// Runs the detector over unanalyzed messages in time order, so progress ("correct_use")
// can be recognized for struggles found earlier in the chat.
export async function analyzeConversation(userId: string, conversationId: string) {
  const detector = getDetector();
  const all = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.sentAt));

  let analyzed = 0;
  let findingCount = 0;

  for (let i = 0; i < all.length; i += BATCH_SIZE) {
    const batch = all.slice(i, i + BATCH_SIZE);
    const todo = batch.filter((m) => m.sender === "self" && !m.analyzedAt);
    if (!todo.length) continue;

    // Postgres returns "YYYY-MM-DD HH:mm:ss"; normalize to the parser's ISO format
    const lines: ChatLine[] = batch.map((m, j) => ({ id: `m${j + 1}`, sender: m.sender, sentAt: m.sentAt.replace(" ", "T"), body: m.body }));
    const idMap = new Map(lines.map((l, j) => [l.id, batch[j]]));

    const known = await db
      .select({ key: struggles.key, dismissed: struggles.dismissedAt })
      .from(struggles)
      .where(eq(struggles.userId, userId));
    const tracked = known.filter((k) => !k.dismissed).map((k) => k.key);
    const dismissed = new Set(known.filter((k) => k.dismissed).map((k) => k.key));
    const raw = await detector.detect(lines, tracked);
    const findings = cleanFindings(raw, lines, tracked)
      // the user said these aren't mistakes: never bring them back
      .filter((f) => !dismissed.has(f.key))
      // only findings on messages that weren't analyzed before (avoids double counting on re-runs)
      .filter((f) => !idMap.get(f.message_id)!.analyzedAt)
      .sort((a, b) => idMap.get(a.message_id)!.sentAt.localeCompare(idMap.get(b.message_id)!.sentAt));

    for (const f of findings) await applyFinding(userId, idMap.get(f.message_id)!, f);

    await db
      .update(messages)
      .set({ analyzedAt: sql`now()` })
      .where(sql`${messages.id} in ${todo.map((m) => m.id)}`);

    analyzed += todo.length;
    findingCount += findings.length;
  }

  return { analyzed, findings: findingCount, detector: detector.name };
}

async function applyFinding(userId: string, msg: typeof messages.$inferSelect, f: Finding) {
  let struggleId: string;

  if (f.kind === "correct_use") {
    // Right: mastery up, next review pushed out (doubling interval)
    const [s] = await db
      .update(struggles)
      .set({
        correctUses: sql`${struggles.correctUses} + 1`,
        mastery: sql`least(1, ${struggles.mastery} + 0.15)`,
        nextReviewAt: sql`now() + (power(2, ${struggles.correctUses}) || ' days')::interval`,
      })
      .where(and(eq(struggles.userId, userId), eq(struggles.key, f.key)))
      .returning({ id: struggles.id });
    if (!s) return;
    struggleId = s.id;
  } else {
    // Wrong or a gap: count it, mastery down, review soon
    const [s] = await db
      .insert(struggles)
      .values({
        userId,
        key: f.key,
        category: f.category,
        label: f.label,
        explanation: f.explanation,
        occurrences: 1,
        firstSeenAt: msg.sentAt,
        labelsEs: true,
        lastSeenAt: msg.sentAt,
      })
      .onConflictDoUpdate({
        target: [struggles.userId, struggles.key],
        set: {
          occurrences: sql`${struggles.occurrences} + 1`,
          mastery: sql`greatest(0, ${struggles.mastery} - 0.2)`,
          lastSeenAt: sql`greatest(${struggles.lastSeenAt}, excluded.last_seen_at)`,
          nextReviewAt: sql`now()`,
        },
      })
      .returning({ id: struggles.id });
    struggleId = s.id;
  }

  await db.insert(struggleOccurrences).values({
    struggleId,
    messageId: msg.id,
    kind: f.kind,
    originalSpan: f.original_span,
    suggestion: f.suggestion,
    confidence: f.confidence,
  });
}
