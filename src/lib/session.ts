import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq, isNull, sql } from "drizzle-orm";
import { db, users } from "@/db";
import { auth } from "./auth";

// Before accounts existed, everything belonged to this placeholder user
const LEGACY_DEMO_EMAIL = "demo@nosabo.local";

export type AppUser = typeof users.$inferSelect;

// The signed-in person, or null. Cached per request.
export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const [existing] = await db.select().from(users).where(eq(users.authUserId, session.user.id));
  if (existing) return existing;

  // First account ever on this install: take over the data imported before accounts existed
  const [{ linked }] = await db.select({ linked: sql<number>`count(*)::int` }).from(users).where(sql`${users.authUserId} is not null`);
  if (linked === 0) {
    const [adopted] = await db
      .update(users)
      .set({ authUserId: session.user.id, email: session.user.email, displayName: session.user.name })
      .where(eq(users.email, LEGACY_DEMO_EMAIL))
      .returning();
    if (adopted) return adopted;
  }

  const [created] = await db
    .insert(users)
    .values({ authUserId: session.user.id, email: session.user.email, displayName: session.user.name })
    .onConflictDoUpdate({ target: users.email, set: { authUserId: session.user.id } })
    .returning();
  return created;
});

// For pages and actions that need an account: sends signed-out visitors to sign in
export async function requireUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  return user;
}

// The command-line sync (mac-sync/) has no session: it imports into the first account on this install
export async function getOwnerUser(): Promise<AppUser | null> {
  const [owner] = await db.select().from(users).where(sql`${users.authUserId} is not null`).orderBy(users.createdAt).limit(1);
  if (owner) return owner;
  const [legacy] = await db.select().from(users).where(isNull(users.authUserId)).limit(1);
  return legacy ?? null;
}
