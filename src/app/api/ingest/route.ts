// Receives messages from the Sí Sé Mac app (a linked Mac's token → that person's account).
// Also accepts INGEST_TOKEN from the developer command-line sync (mac-sync/), which imports
// into the first account on a local install.
import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, conversations } from "@/db";
import { importMessages } from "@/lib/importChat";
import { getOwnerUser } from "@/lib/session";
import { deviceFromRequest } from "@/lib/devices";
import { prewriteLessons } from "@/lib/lessons";

export const maxDuration = 300; // analyzing a batch can take a minute or two

const Body = z.object({
  partnerLabel: z.string().min(1).max(80),
  source: z.literal("imessage"),
  messages: z
    .array(
      z.object({
        sender: z.enum(["self", "partner"]),
        sentAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/),
        body: z.string().min(1).max(10_000),
      }),
    )
    .max(500),
});

function cliTokenOk(req: Request) {
  const expected = process.env.INGEST_TOKEN;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function userIdFor(req: Request): Promise<string | null> {
  const device = await deviceFromRequest(req);
  if (device) return device.user.id;
  if (cliTokenOk(req)) return (await getOwnerUser())?.id ?? null;
  return null;
}

export async function POST(req: Request) {
  const userId = await userIdFor(req);
  if (!userId) return Response.json({ error: "Esta Mac ya no está conectada a una cuenta." }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Bad request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }

  try {
    const summary = await importMessages({ userId, ...parsed.data });
    await db
      .update(conversations)
      .set({ lastSyncedAt: new Date(), source: "imessage" })
      .where(and(eq(conversations.userId, userId), eq(conversations.partnerLabel, parsed.data.partnerLabel)));
    after(() => prewriteLessons(userId)); // lessons ready by the time they open the website
    return Response.json(summary);
  } catch (e) {
    console.error("ingest failed", e);
    return Response.json({ error: e instanceof Error ? e.message : "Import failed" }, { status: 500 });
  }
}
