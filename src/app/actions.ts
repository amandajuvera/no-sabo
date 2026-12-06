"use server";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, conversations, struggles } from "@/db";
import { importChat, getDemoUser } from "@/lib/importChat";

// Demo: loads the bundled sample chat (works anywhere, including the hosted site)
export async function importSampleAction() {
  const text = await readFile(path.join(process.cwd(), "fixtures", "sample_chat.txt"), "utf8");
  await importChat({ text, selfName: "Amanda", partnerLabel: "Mamá (ejemplo)" });
  redirect("/lessons");
}

// Deletes everything for the user: conversations (messages cascade) and struggles (evidence, lessons cascade)
export async function clearDataAction() {
  const user = await getDemoUser();
  await db.delete(conversations).where(eq(conversations.userId, user.id));
  await db.delete(struggles).where(eq(struggles.userId, user.id));
  redirect("/");
}
