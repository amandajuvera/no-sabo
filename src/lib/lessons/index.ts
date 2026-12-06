import "server-only";
import { and, asc, desc, eq, lte, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { db, struggles, struggleOccurrences, messages, conversations, lessons, lessonFeedback } from "@/db";
import { getLessonGenerator } from "./generate";
import { Exercise, Lesson, LESSON_VERSION } from "./types";

export * from "./types";

// Struggles due for practice: weakest first
export async function todaysQueue(userId: string, limit = 5) {
  const due = await db
    .select()
    .from(struggles)
    .where(and(eq(struggles.userId, userId), isNull(struggles.dismissedAt), lte(struggles.nextReviewAt, sql`now()`)))
    .orderBy(asc(struggles.mastery), desc(struggles.occurrences))
    .limit(limit);
  const [next] = await db
    .select({ at: struggles.nextReviewAt })
    .from(struggles)
    .where(and(eq(struggles.userId, userId), isNull(struggles.dismissedAt), gt(struggles.nextReviewAt, sql`now()`)))
    .orderBy(asc(struggles.nextReviewAt))
    .limit(1);
  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(struggles)
    .where(and(eq(struggles.userId, userId), isNull(struggles.dismissedAt)));
  return { due, nextAt: next?.at ?? null, total };
}

async function evidenceFor(struggleId: string) {
  return db
    .select({
      body: messages.body,
      span: struggleOccurrences.originalSpan,
      suggestion: struggleOccurrences.suggestion,
      partner: conversations.partnerLabel,
      createdAt: struggleOccurrences.createdAt,
    })
    .from(struggleOccurrences)
    .innerJoin(messages, eq(messages.id, struggleOccurrences.messageId))
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(and(eq(struggleOccurrences.struggleId, struggleId), sql`${struggleOccurrences.kind} <> 'correct_use'`))
    .orderBy(desc(messages.sentAt))
    .limit(5);
}

type LessonResult = NonNullable<Awaited<ReturnType<typeof loadOrGenerate>>>;

// Lessons being written right now, so a click and a background pre-write share one request
const inflight = new Map<string, Promise<LessonResult | null>>();

export function getOrCreateLesson(userId: string, struggleId: string): Promise<LessonResult | null> {
  const key = `${userId}:${struggleId}`;
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = loadOrGenerate(userId, struggleId).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// Writes today's lessons in the background (a few at a time) so they're ready when opened
export async function prewriteLessons(userId: string, count = 5, concurrency = 3) {
  try {
    const { due } = await todaysQueue(userId, count);
    const queue = due.map((s) => s.id);
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        await getOrCreateLesson(userId, id).catch((e) => console.error("prewrite failed", id, e));
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));
  } catch (e) {
    console.error("prewrite failed", e);
  }
}

// Reuses the latest lesson unless new evidence came in, the user reported an exercise,
// or the lesson prompts changed since it was written
async function loadOrGenerate(userId: string, struggleId: string) {
  const [s] = await db
    .select()
    .from(struggles)
    .where(and(eq(struggles.id, struggleId), eq(struggles.userId, userId), isNull(struggles.dismissedAt)));
  if (!s) return null;

  const evidence = await evidenceFor(s.id);
  const [latest] = await db.select().from(lessons).where(eq(lessons.struggleId, s.id)).orderBy(desc(lessons.createdAt)).limit(1);
  const newestEvidence = evidence.reduce((m, e) => (e.createdAt > m ? e.createdAt : m), new Date(0));
  const content = latest?.content as { v?: number } | undefined;
  if (latest && !latest.flaggedAt && content?.v === LESSON_VERSION && latest.createdAt >= newestEvidence) {
    const parsed = Lesson.safeParse(latest.content);
    if (parsed.success) return { struggle: s, lessonId: latest.id, lesson: parsed.data };
  }

  const reported = (await db.select({ exercise: lessonFeedback.exercise }).from(lessonFeedback).where(eq(lessonFeedback.struggleId, s.id)))
    .map((r) => Exercise.safeParse(r.exercise))
    .filter((r) => r.success)
    .map((r) => r.data);

  const others = await db
    .select({ suggestion: struggleOccurrences.suggestion })
    .from(struggleOccurrences)
    .innerJoin(struggles, eq(struggles.id, struggleOccurrences.struggleId))
    .where(and(eq(struggles.userId, userId), isNotNull(struggleOccurrences.suggestion), sql`${struggles.id} <> ${s.id}`))
    .limit(20);

  const lesson = await getLessonGenerator().generate({
    struggle: { key: s.key, label: s.label, category: s.category, explanation: s.explanation },
    partnerLabel: evidence[0]?.partner?.replace(/ \(ejemplo\)$/, "") ?? "tu familia",
    evidence: evidence.map(({ body, span, suggestion }) => ({ body, span, suggestion })),
    otherSuggestions: [...new Set(others.map((o) => o.suggestion!))],
    reported,
  });
  const [row] = await db
    .insert(lessons)
    .values({ struggleId: s.id, content: { ...lesson, v: LESSON_VERSION } })
    .returning({ id: lessons.id });
  return { struggle: s, lessonId: row.id, lesson };
}

// Spaced repetition: a good score raises mastery and pushes the next review out
export async function completeLesson(userId: string, lessonId: string, score: number) {
  const [row] = await db
    .select({ lesson: lessons, struggle: struggles })
    .from(lessons)
    .innerJoin(struggles, eq(struggles.id, lessons.struggleId))
    .where(and(eq(lessons.id, lessonId), eq(struggles.userId, userId)));
  if (!row) return null;

  const s = row.struggle;
  const passed = score >= 0.67;
  const mastery = passed ? Math.min(1, s.mastery + 0.25 * score) : Math.max(0, s.mastery - 0.1);
  const days = !passed ? 1 : mastery < 0.3 ? 1 : mastery < 0.6 ? 3 : mastery < 0.85 ? 7 : 21;

  await db.update(lessons).set({ score, completedAt: new Date() }).where(eq(lessons.id, lessonId));
  await db
    .update(struggles)
    .set({ mastery, nextReviewAt: sql`now() + (${days} || ' days')::interval` })
    .where(eq(struggles.id, s.id));

  const { due } = await todaysQueue(userId, 1);
  return { passed, mastery, days, nextStruggleId: due[0]?.id ?? null };
}

// "This exercise is wrong": remember it so the next lesson avoids it, and rewrite the lesson next time
export async function reportExercise(userId: string, lessonId: string, index: number) {
  const [row] = await db
    .select({ lesson: lessons })
    .from(lessons)
    .innerJoin(struggles, eq(struggles.id, lessons.struggleId))
    .where(and(eq(lessons.id, lessonId), eq(struggles.userId, userId)));
  if (!row) return;
  const ex = Lesson.safeParse(row.lesson.content).data?.exercises[index];
  if (!ex) return;
  await db.insert(lessonFeedback).values({ struggleId: row.lesson.struggleId, lessonId, exercise: ex });
  await db.update(lessons).set({ flaggedAt: new Date() }).where(eq(lessons.id, lessonId));
}

// "This isn't a mistake in my Spanish": hide it everywhere and never flag it again
export async function dismissStruggle(userId: string, struggleId: string) {
  await db
    .update(struggles)
    .set({ dismissedAt: new Date() })
    .where(and(eq(struggles.id, struggleId), eq(struggles.userId, userId)));
}
