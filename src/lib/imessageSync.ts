import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { db, conversations } from "@/db";
import { checkAccess, readMessages } from "./imessage";
import { importMessages, type ImportSummary } from "./importChat";

const AUTO_SYNC_EVERY_MS = 10 * 60 * 1000;
const running = new Map<string, Promise<unknown>>(); // one sync at a time per person

export async function connectChat(opts: { userId: string; chatId: string; label: string; sinceLocalIso: string | null }): Promise<ImportSummary> {
  const user = { id: opts.userId };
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
  const summary = await importMessages({ userId: user.id, partnerLabel: opts.label, source: "imessage", messages });

  const chatIds = Array.from(new Set([...(conv.chatIds ?? []), opts.chatId]));
  await db
    .update(conversations)
    .set({ chatIds, source: "imessage", lastRowId: Math.max(conv.lastRowId, maxRowId), lastSyncedAt: new Date() })
    .where(eq(conversations.id, conv.id));
  return summary;
}

export async function syncConversation(userId: string, conversationId: string): Promise<ImportSummary | null> {
  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)));
  if (!conv?.chatIds?.length) return null;
  const { messages, maxRowId } = await readMessages(conv.chatIds, conv.lastRowId, null);
  const summary = messages.length
    ? await importMessages({ userId, partnerLabel: conv.partnerLabel, source: "imessage", messages })
    : null;
  await db
    .update(conversations)
    .set({ lastRowId: Math.max(conv.lastRowId, maxRowId), lastSyncedAt: new Date() })
    .where(eq(conversations.id, conv.id));
  return summary;
}

// Called when you open the app: quietly pulls in new texts if it's been a while
export async function autoSyncIfDue(userId: string) {
  const current = running.get(userId);
  if (current) return current;
  const job = (async () => {
    try {
      if ((await checkAccess()).status !== "ok") return;
      const user = { id: userId };
      const convs = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.userId, user.id), eq(conversations.autoSync, true), isNotNull(conversations.chatIds)));
      for (const c of convs) {
        if (c.lastSyncedAt && Date.now() - c.lastSyncedAt.getTime() < AUTO_SYNC_EVERY_MS) continue;
        await syncConversation(userId, c.id);
      }
    } catch (e) {
      console.error("auto sync failed", e);
    } finally {
      running.delete(userId);
    }
  })();
  running.set(userId, job);
  return job;
}

export async function listConnections(userId: string) {
  const user = { id: userId };
  return db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, user.id), isNotNull(conversations.chatIds)));
}
