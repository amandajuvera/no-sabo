import { Suspense } from "react";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, struggleOccurrences, messages } from "@/db";
import { requireUser } from "@/lib/session";
import { getOrCreateLesson, prewriteLessons } from "@/lib/lessons";
import { LessonPlayer } from "./lesson-player";

export default function LessonPage({ params }: PageProps<"/lessons/[id]">) {
  return (
    <Suspense fallback={<Writing />}>
      <LessonLoader params={params} />
    </Suspense>
  );
}

async function LessonLoader({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requireUser();
  after(() => prewriteLessons(user.id)); // get the next lessons ready while you do this one
  const data = await getOrCreateLesson(user.id, id);
  if (!data) notFound();

  // The message this lesson is about, shown at the top of the conversation
  const [quote] = await db
    .select({ body: messages.body, span: struggleOccurrences.originalSpan })
    .from(struggleOccurrences)
    .innerJoin(messages, eq(messages.id, struggleOccurrences.messageId))
    .where(and(eq(struggleOccurrences.struggleId, id), sql`${struggleOccurrences.kind} <> 'correct_use'`))
    .orderBy(desc(messages.sentAt))
    .limit(1);

  return (
    <LessonPlayer
      lessonId={data.lessonId}
      struggleId={data.struggle.id}
      lesson={data.lesson}
      mastery={data.struggle.mastery}
      quote={quote ?? null}
    />
  );
}

function Writing() {
  return (
    <div className="space-y-4 pt-10">
      <div className="flex justify-end">
        <div className="bubble bubble-me h-11 w-56 animate-pulse opacity-60" />
      </div>
      <div className="bubble bubble-them flex items-center gap-1.5" aria-label="Escribiendo">
        <span className="size-2 animate-bounce rounded-full bg-ink-soft [animation-delay:-0.3s]" />
        <span className="size-2 animate-bounce rounded-full bg-ink-soft [animation-delay:-0.15s]" />
        <span className="size-2 animate-bounce rounded-full bg-ink-soft" />
      </div>
      <p className="text-sm text-ink-soft">Escribiendo tu lección con tus propios mensajes…</p>
    </div>
  );
}
