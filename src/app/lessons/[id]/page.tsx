import { Suspense } from "react";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { getDemoUser } from "@/lib/importChat";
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
  const user = await getDemoUser();
  after(() => prewriteLessons(user.id)); // get the next lessons ready while you do this one
  const data = await getOrCreateLesson(user.id, id);
  if (!data) notFound();
  return <LessonPlayer lessonId={data.lessonId} struggleId={data.struggle.id} lesson={data.lesson} mastery={data.struggle.mastery} />;
}

function Writing() {
  return (
    <div className="space-y-3 pt-10">
      <div className="h-8 w-2/3 animate-pulse rounded-lg bg-stone-200" />
      <p className="text-stone-500">Escribiendo tu lección con tus propios mensajes…</p>
    </div>
  );
}
