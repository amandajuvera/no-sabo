import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { db, conversations } from "@/db";
import { checkAccess, readMessages } from "./imessage";
import { getDemoUser, importMessages, type ImportSummary } from "./importChat";

const AUTO_SYNC_EVERY_MS = 10 * 60 * 1000;
let running: Promise<unknown> | null = null; // one sync at a time

export async function connectChat(opts: { chatId: string; label: string; sinceLocalIso: string | null }): Promise<ImportSummary> {
  const user = await getDemoUser();
  let [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, user.id), eq(conversations.partnerLabel, opts.label)));
  if (!conv) {
    [conv] = await db
      .insert(conversations)
      .values({ userId: user.id, partnerLabel: opts.label, selfName: "me", source: "imessage", chatIds: [] })
      .returning();
  }

  // Read the newly connected chat from the start date (row ids are shared across chats,
  // so the conversation's lastRowId can't be used for a chat that wasn't connected before)
  const { messages, maxRowId } = await readMessages([opts.chatId], 0, opts.sinceLocalIso);
  const summary = await importMessages({ partnerLabel: opts.label, source: "imessage", messages });

  const chatIds = Array.from(new Set([...(conv.chatIds ?? []), opts.chatId]));
  await db
    .update(conversations)
    .set({ chatIds, source: "imessage", lastRowId: Math.max(conv.lastRowId, maxRowId), lastSyncedAt: new Date() })
    .where(eq(conversations.id, conv.id));
  return summary;
}

export async function syncConversation(conversationId: string): Promise<ImportSummary | null> {
  const [conv] = await db.select().from(conversations).where(eq(conversations.id, conversationId));
  if (!conv?.chatIds?.length) return null;
  const { messages, maxRowId } = await readMessages(conv.chatIds, conv.lastRowId, null);
  const summary = messages.length
    ? await importMessages({ partnerLabel: conv.partnerLabel, source: "imessage", messages })
    : null;
  await db
    .update(conversations)
    .set({ lastRowId: Math.max(conv.lastRowId, maxRowId), lastSyncedAt: new Date() })
    .where(eq(conversations.id, conv.id));
  return summary;
}

// Called when you open the app: quietly pulls in new texts if it's been a while
export async function autoSyncIfDue() {
  if (running) return running;
  running = (async () => {
    try {
      if ((await checkAccess()).status !== "ok") return;
      const user = await getDemoUser();
      const convs = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.userId, user.id), eq(conversations.autoSync, true), isNotNull(conversations.chatIds)));
      for (const c of convs) {
        if (c.lastSyncedAt && Date.now() - c.lastSyncedAt.getTime() < AUTO_SYNC_EVERY_MS) continue;
        await syncConversation(c.id);
      }
    } catch (e) {
      console.error("auto sync failed", e);
    } finally {
      running = null;
    }
  })();
  return running;
}

export async function listConnections() {
  const user = await getDemoUser();
  return db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, user.id), isNotNull(conversations.chatIds)));
}
