"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, conversations } from "@/db";
import { connectChat, syncConversation } from "@/lib/imessageSync";
import { requireUser } from "@/lib/session";
import { prewriteLessons } from "@/lib/lessons";

export type ConnectState = { error?: string } | undefined;

const SINCE_OPTIONS: Record<string, number | null> = { "1m": 30, "3m": 90, "6m": 180, "1y": 365, all: null };

function sinceIso(key: string): string | null {
  const days = SINCE_OPTIONS[key] ?? 90;
  if (days === null) return null;
  const d = new Date(Date.now() - days * 864e5);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T00:00:00`;
}

export async function connectAction(_prev: ConnectState, form: FormData): Promise<ConnectState> {
  const chatId = String(form.get("chatId") ?? "");
  const label = String(form.get("label") ?? "").trim();
  const since = String(form.get("since") ?? "3m");
  const user = await requireUser();
  if (!chatId) return { error: "Primero elige un chat." };
  if (!label) return { error: "Ponle un nombre, como Mamá." };
  try {
    await connectChat({ userId: user.id, chatId, label, sinceLocalIso: sinceIso(since) });
    after(() => prewriteLessons(user.id)); // start writing lessons right away
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No pudimos leer ese chat." };
  }
  redirect("/lessons");
}

export async function syncNowAction(form: FormData) {
  const user = await requireUser();
  await syncConversation(user.id, String(form.get("id")));
  refresh();
}

export async function toggleAutoSyncAction(form: FormData) {
  const user = await requireUser();
  const mine = and(eq(conversations.id, String(form.get("id"))), eq(conversations.userId, user.id));
  const [c] = await db.select({ autoSync: conversations.autoSync }).from(conversations).where(mine);
  if (c) await db.update(conversations).set({ autoSync: !c.autoSync }).where(mine);
  refresh();
}

// Stops syncing; messages and results already imported are kept (delete them from My Spanish)
export async function disconnectAction(form: FormData) {
  const user = await requireUser();
  await db
    .update(conversations)
    .set({ chatIds: null, autoSync: false })
    .where(and(eq(conversations.id, String(form.get("id"))), eq(conversations.userId, user.id)));
  refresh();
}
