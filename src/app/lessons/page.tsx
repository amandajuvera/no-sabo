import { Suspense } from "react";
import Link from "next/link";
import { after, connection } from "next/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, struggleOccurrences, messages } from "@/db";
import { getDemoUser } from "@/lib/importChat";
import { autoSyncIfDue } from "@/lib/imessageSync";
import { prewriteLessons, todaysQueue } from "@/lib/lessons";
import { relabelInSpanish } from "@/lib/relabel";
import { CATEGORY_TAG } from "@/lib/labels";

export default function LessonsPage() {
  return (
    <Suspense fallback={<p className="pt-10 text-stone-500">Cargando tus lecciones…</p>}>
      <Lessons />
    </Suspense>
  );
}

async function Lessons() {
  await connection();
  const user = await getDemoUser();
  // In the background: pull in new texts, then write today's lessons so they open instantly
  after(async () => {
    await autoSyncIfDue();
    await prewriteLessons(user.id);
  });
  await relabelInSpanish(user.id); // one-time: older labels were in English
  const { due, nextAt, total } = await todaysQueue(user.id, 5);

  if (!total) {
    return (
      <div className="space-y-3 pt-10">
        <h1 className="font-serif text-3xl font-semibold">Todavía no hay lecciones</h1>
        <p className="text-stone-600">Conecta un chat y tus lecciones van a salir de lo que tú escribes.</p>
        <Link href="/connect" className="inline-block rounded-xl bg-terracotta px-5 py-3 text-sm font-semibold text-white">
          Conectar iMessage
        </Link>
      </div>
    );
  }

  // One real message per struggle, to show where each lesson comes from
  const ids = due.map((s) => s.id);
  const quotes = ids.length
    ? await db
        .selectDistinctOn([struggleOccurrences.struggleId], {
          struggleId: struggleOccurrences.struggleId,
          span: struggleOccurrences.originalSpan,
          body: messages.body,
        })
        .from(struggleOccurrences)
        .innerJoin(messages, eq(messages.id, struggleOccurrences.messageId))
        .where(and(inArray(struggleOccurrences.struggleId, ids), sql`${struggleOccurrences.kind} <> 'correct_use'`))
        .orderBy(struggleOccurrences.struggleId, desc(messages.sentAt))
    : [];
  const quoteFor = new Map(quotes.map((q) => [q.struggleId, q]));

  return (
    <div className="space-y-8 pt-4">
      <section>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">Lecciones de hoy</h1>
        <p className="mt-1 text-stone-600">Cortitas, de dos minutos, y hechas con lo que tú escribiste.</p>
      </section>

      {due.length ? (
        <ol className="space-y-3">
          {due.map((s, i) => {
            const q = quoteFor.get(s.id);
            return (
              <li key={s.id}>
                <Link
                  href={`/lessons/${s.id}`}
                  className="flex items-center gap-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200 transition hover:ring-terracotta"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-orange-50 font-serif font-semibold text-terracotta">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{s.label}</span>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-500">
                        {CATEGORY_TAG[s.category]}
                      </span>
                    </div>
                    {q && <p className="truncate text-sm text-stone-500">Escribiste: “{q.body}”</p>}
                  </div>
                  <span className="shrink-0 text-sm font-medium text-terracotta">Empezar →</span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
          <h2 className="font-serif text-2xl font-semibold">¡Ya terminaste por hoy! 🎉</h2>
          <p className="mt-1 text-stone-600">
            {nextAt
              ? `Tu próxima lección es el ${new Date(nextAt).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })}.`
              : "Sigue platicando con tu familia y aquí van a salir nuevas lecciones."}
          </p>
          <Link href="/dashboard" className="mt-3 inline-block text-sm font-medium text-terracotta underline underline-offset-4">
            Practicar otra cosa en Mi español
          </Link>
        </div>
      )}
    </div>
  );
}
