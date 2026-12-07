"use server";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db, conversations, struggles } from "@/db";
import { importChat } from "@/lib/importChat";
import { requireUser } from "@/lib/session";
import { auth } from "@/lib/auth";
import { revokeDevice } from "@/lib/devices";
import { refresh } from "next/cache";

// Demo: loads the bundled sample chat into your account (works anywhere, including the hosted site)
export async function importSampleAction() {
  const user = await requireUser();
  const text = await readFile(path.join(process.cwd(), "fixtures", "sample_chat.txt"), "utf8");
  await importChat({ userId: user.id, text, selfName: "Amanda", partnerLabel: "Mamá (ejemplo)" });
  redirect("/lessons");
}

// Deletes everything for you: conversations (messages cascade) and struggles (evidence, lessons cascade)
export async function clearDataAction() {
  const user = await requireUser();
  await db.delete(conversations).where(eq(conversations.userId, user.id));
  await db.delete(struggles).where(eq(struggles.userId, user.id));
  redirect("/connect");
}

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

// Stops a Mac from sending messages to this account
export async function revokeDeviceAction(form: FormData) {
  const user = await requireUser();
  await revokeDevice(user.id, String(form.get("id")));
  refresh();
}
