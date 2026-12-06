"use server";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, conversations, struggles } from "@/db";
import { importChat, getDemoUser } from "@/lib/importChat";

export type ImportState = { error?: string } | undefined;

export async function importChatAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  const file = form.get("file");
  const selfName = String(form.get("selfName") ?? "").trim();
  const partnerLabel = String(form.get("partnerLabel") ?? "").trim() || "Family";

  if (!(file instanceof File) || file.size === 0) return { error: "Choose your WhatsApp export (.txt) first." };
  if (!selfName) return { error: "Pick which name is you." };

  try {
    await importChat({ text: await file.text(), selfName, partnerLabel });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Import failed." };
  }
  redirect("/dashboard");
}

export async function importSampleAction() {
  const text = await readFile(path.join(process.cwd(), "fixtures", "sample_chat.txt"), "utf8");
  await importChat({ text, selfName: "Amanda", partnerLabel: "Mamá" });
  redirect("/dashboard");
}

// Deletes everything for the user: conversations (messages cascade) and struggles (evidence cascades)
export async function clearDataAction() {
  const user = await getDemoUser();
  await db.delete(conversations).where(eq(conversations.userId, user.id));
  await db.delete(struggles).where(eq(struggles.userId, user.id));
  redirect("/");
}
