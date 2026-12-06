// Receives messages from the Mac iMessage sync (mac-sync/sync.mjs).
// Protected by a shared secret until the app has real accounts.
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { importMessages } from "@/lib/importChat";
import { getOwnerUser } from "@/lib/session";

export const maxDuration = 300; // analysis of a big first sync can take a while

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
    .max(5000),
});

function authorized(req: Request) {
  const expected = process.env.INGEST_TOKEN;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!process.env.INGEST_TOKEN) {
    return Response.json({ error: "Sync is turned off on this server (INGEST_TOKEN not set)." }, { status: 503 });
  }
  if (!authorized(req)) return Response.json({ error: "Wrong or missing sync token." }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Bad request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }

  // The CLI has no session: it imports into the first account on this install
  const owner = await getOwnerUser();
  if (!owner) return Response.json({ error: "Create an account in the app first." }, { status: 409 });

  try {
    const summary = await importMessages({ userId: owner.id, ...parsed.data });
    return Response.json(summary);
  } catch (e) {
    console.error("ingest failed", e);
    return Response.json({ error: e instanceof Error ? e.message : "Import failed" }, { status: 500 });
  }
}
