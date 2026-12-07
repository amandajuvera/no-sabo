import {
  pgTable, uuid, text, timestamp, integer, real, jsonb, boolean, uniqueIndex, index,
} from "drizzle-orm/pg-core";

// ---------- accounts (managed by Better Auth) ----------

export const authUser = pgTable("auth_user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const authSession = pgTable("auth_session", {
  id: text().primaryKey(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  token: text().notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  ipAddress: text(),
  userAgent: text(),
  userId: text().notNull().references(() => authUser.id, { onDelete: "cascade" }),
});

export const authAccount = pgTable("auth_account", {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text().notNull().references(() => authUser.id, { onDelete: "cascade" }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: timestamp({ withTimezone: true }),
  refreshTokenExpiresAt: timestamp({ withTimezone: true }),
  scope: text(),
  password: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const authVerification = pgTable("auth_verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// ---------- app data ----------

// One row per person using Sí Sé, linked to their account
export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  authUserId: text().unique().references(() => authUser.id, { onDelete: "cascade" }),
  email: text().notNull().unique(),
  displayName: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// One imported chat, e.g. "Mamá" on WhatsApp
export const conversations = pgTable("conversations", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  partnerLabel: text().notNull(),
  selfName: text().notNull(), // the user's name as it appears in the export
  source: text().notNull().default("whatsapp"),
  importedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  // iMessage connection (set when connected from the Connect page)
  chatIds: text().array(), // Messages chat identifiers (phone numbers / emails)
  lastRowId: integer().notNull().default(0), // last Messages row synced
  autoSync: boolean().notNull().default(true), // sync whenever the app is opened
  lastSyncedAt: timestamp({ withTimezone: true }),
});

// Partner messages are kept only as context for the detector and are never analyzed
export const messages = pgTable(
  "messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid().notNull().references(() => conversations.id, { onDelete: "cascade" }),
    sender: text({ enum: ["self", "partner"] }).notNull(),
    sentAt: timestamp({ mode: "string" }).notNull(), // local time, no timezone in exports
    body: text().notNull(),
    bodyHash: text().notNull(),
    analyzedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    // Re-importing the same export doesn't create duplicates
    uniqueIndex("messages_dedupe").on(t.conversationId, t.sentAt, t.sender, t.bodyHash),
    index("messages_conv_time").on(t.conversationId, t.sentAt),
  ],
);

export const CATEGORIES = ["vocab_gap", "spelling", "accent", "grammar", "register"] as const;

// One row per thing the user struggles with, e.g. "vocab:deadline", "accent:esta"
export const struggles = pgTable(
  "struggles",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    key: text().notNull(),
    category: text({ enum: CATEGORIES }).notNull(),
    label: text().notNull(),
    explanation: text(),
    occurrences: integer().notNull().default(0),
    correctUses: integer().notNull().default(0),
    mastery: real().notNull().default(0),
    firstSeenAt: timestamp({ mode: "string" }).notNull(),
    lastSeenAt: timestamp({ mode: "string" }).notNull(),
    nextReviewAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    labelsEs: boolean().notNull().default(false), // label/explanation already in Spanish
    dismissedAt: timestamp({ withTimezone: true }), // user said "this isn't a mistake"
  },
  (t) => [
    uniqueIndex("struggles_user_key").on(t.userId, t.key),
    index("struggles_due").on(t.userId, t.nextReviewAt),
  ],
);

// Evidence: which message showed the struggle (or showed it fixed)
export const struggleOccurrences = pgTable("struggle_occurrences", {
  id: uuid().primaryKey().defaultRandom(),
  struggleId: uuid().notNull().references(() => struggles.id, { onDelete: "cascade" }),
  messageId: uuid().notNull().references(() => messages.id, { onDelete: "cascade" }),
  kind: text({ enum: ["error", "gap", "correct_use"] }).notNull(),
  originalSpan: text().notNull(),
  suggestion: text(),
  confidence: real().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// Generated mini lessons
export const lessons = pgTable("lessons", {
  id: uuid().primaryKey().defaultRandom(),
  struggleId: uuid().notNull().references(() => struggles.id, { onDelete: "cascade" }),
  content: jsonb().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp({ withTimezone: true }),
  score: real(),
  flaggedAt: timestamp({ withTimezone: true }), // user reported an exercise; regenerate next time
});

// Exercises the user reported as wrong, fed back into the next lesson for that struggle
export const lessonFeedback = pgTable("lesson_feedback", {
  id: uuid().primaryKey().defaultRandom(),
  struggleId: uuid().notNull().references(() => struggles.id, { onDelete: "cascade" }),
  lessonId: uuid().references(() => lessons.id, { onDelete: "set null" }),
  exercise: jsonb().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// ---------- Macs linked to an account (the Sí Sé Mac app) ----------

// A Mac that can send messages for this person. The app holds the token; we keep only its hash.
export const devices = pgTable("devices", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text().notNull(),
  tokenHash: text().notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp({ withTimezone: true }),
  revokedAt: timestamp({ withTimezone: true }),
});

// A pending "link this Mac" request: the app shows a code, the person approves it on the website
export const deviceLinks = pgTable("device_links", {
  code: text().primaryKey(),
  pollSecretHash: text().notNull(),
  deviceName: text().notNull(),
  approvedBy: uuid().references(() => users.id, { onDelete: "cascade" }),
  token: text(), // handed to the app once, then cleared
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});
