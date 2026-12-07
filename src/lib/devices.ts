import "server-only";
// Linking the Sí Sé Mac app to an account, the same way TVs link to streaming accounts:
// the app asks for a code, opens the website, the person approves, the app picks up a token.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db, devices, deviceLinks, users } from "@/db";

const LINK_TTL_MS = 15 * 60 * 1000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function newCode() {
  const pick = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${pick()}-${pick()}`;
}

export function normalizeCode(raw: string) {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : null;
}

// Step 1 (the app): start a link request
export async function startLink(deviceName: string) {
  await db.delete(deviceLinks).where(lt(deviceLinks.expiresAt, new Date())); // tidy up old ones
  const pollSecret = randomBytes(24).toString("base64url");
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const inserted = await db
      .insert(deviceLinks)
      .values({
        code,
        pollSecretHash: sha256(pollSecret),
        deviceName: deviceName.slice(0, 80) || "Mac",
        expiresAt: new Date(Date.now() + LINK_TTL_MS),
      })
      .onConflictDoNothing()
      .returning({ code: deviceLinks.code });
    if (inserted.length) return { code, pollSecret, expiresInSeconds: LINK_TTL_MS / 1000 };
  }
  throw new Error("Could not create a link code");
}

export async function getPendingLink(code: string) {
  const [link] = await db
    .select()
    .from(deviceLinks)
    .where(and(eq(deviceLinks.code, code), gt(deviceLinks.expiresAt, new Date())));
  return link ?? null;
}

// Step 2 (the website, signed in): approve the request, creating the device and its token
export async function approveLink(code: string, userId: string) {
  const link = await getPendingLink(code);
  if (!link || link.approvedBy) return false;
  const token = `sise_${randomBytes(32).toString("base64url")}`;
  await db.insert(devices).values({ userId, name: link.deviceName, tokenHash: sha256(token) });
  const updated = await db
    .update(deviceLinks)
    .set({ approvedBy: userId, token })
    .where(and(eq(deviceLinks.code, code), isNull(deviceLinks.approvedBy)))
    .returning({ code: deviceLinks.code });
  return updated.length > 0;
}

// Step 3 (the app): poll until approved; the token is handed over exactly once
export async function pollLink(code: string, pollSecret: string) {
  const [link] = await db.select().from(deviceLinks).where(eq(deviceLinks.code, code));
  if (!link) return { status: "expired" as const };
  const a = Buffer.from(sha256(pollSecret));
  const b = Buffer.from(link.pollSecretHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { status: "expired" as const };
  if (link.expiresAt < new Date() && !link.token) return { status: "expired" as const };
  if (!link.approvedBy || !link.token) return { status: "pending" as const };

  await db.delete(deviceLinks).where(eq(deviceLinks.code, code));
  const [u] = await db.select({ email: users.email, name: users.displayName }).from(users).where(eq(users.id, link.approvedBy));
  return { status: "approved" as const, token: link.token, email: u?.email ?? "", name: u?.name ?? "" };
}

// Every sync request: which person does this Mac belong to?
export async function deviceFromRequest(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!token.startsWith("sise_")) return null;
  const [row] = await db
    .select({ device: devices, user: users })
    .from(devices)
    .innerJoin(users, eq(users.id, devices.userId))
    .where(and(eq(devices.tokenHash, sha256(token)), isNull(devices.revokedAt)));
  if (!row) return null;
  await db.update(devices).set({ lastSeenAt: sql`now()` }).where(eq(devices.id, row.device.id));
  return row;
}

export async function listDevices(userId: string) {
  return db
    .select({ id: devices.id, name: devices.name, createdAt: devices.createdAt, lastSeenAt: devices.lastSeenAt })
    .from(devices)
    .where(and(eq(devices.userId, userId), isNull(devices.revokedAt)))
    .orderBy(devices.createdAt);
}

export async function revokeDevice(userId: string, deviceId: string) {
  await db
    .update(devices)
    .set({ revokedAt: new Date() })
    .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)));
}
