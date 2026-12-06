import { Suspense } from "react";
import Link from "next/link";
import { after, connection } from "next/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, struggleOccurrences, messages } from "@/db";
import { requireUser } from "@/lib/session";
import { autoSyncIfDue } from "@/lib/imessageSync";
import { prewriteLessons, todaysQueue } from "@/lib/lessons";
import { relabelInSpanish } from "@/lib/relabel";
import { CATEGORY_TAG } from "@/lib/labels";
import { Marked } from "@/components/ui";

export default function LessonsPage() {
  return (
    <Suspense fallback={<p className="pt-10 text-ink-soft">Cargando tus lecciones…</p>}>
      <Lessons />
    </Suspense>
  );
}

async function Lessons() {
  await connection();
  const user = await requireUser();
  // In the background: pull in new texts, then write today's lessons so they open instantly
  after(async () => {
    await autoSyncIfDue(user.id);
    await prewriteLessons(user.id);
  });
  await relabelInSpanish(user.id); // one-time: older labels were in English
  const { due, nextAt, total } = await todaysQueue(user.id, 5);
  const today = new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });

  if (!total) {
    return (
      <div className="space-y-5 pt-10">
        <h1 className="display text-5xl font-extrabold">Todavía no hay lecciones</h1>
        <p className="max-w-md text-ink-soft">Conecta un chat y tus lecciones van a salir de lo que tú escribes.</p>
        <Link href="/connect" className="btn btn-primary">
          Conectar un chat
        </Link>
      </div>
    );
  }

  // One real message per struggle: that's what each lesson is about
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
    <div className="space-y-10 pt-6">
      <header className="space-y-2">
        <p className="text-ink-soft first-letter:uppercase">{today}</p>
        <h1 className="display text-5xl font-extrabold">{due.length ? `${due.length} para hoy` : "Listo por hoy"}</h1>
      </header>

      {due.length ? (
        <ul className="space-y-7">
          {due.map((s) => {
            const q = quoteFor.get(s.id);
            return (
              <li key={s.id}>
                <Link href={`/lessons/${s.id}`} className="group block space-y-2 rounded-3xl p-1 outline-offset-4">
                  {q && (
                    <div className="flex justify-end">
                      <p className="bubble bubble-me transition-transform group-hover:-translate-y-0.5">
                        <Marked body={q.body} span={q.span} />
                      </p>
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-3 pr-1 text-sm">
                    <span className="text-ink-soft">{CATEGORY_TAG[s.category]}</span>
                    <span className="font-semibold">{s.label}</span>
                    <span className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-white group-hover:bg-blue">
                      Empezar
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="space-y-4">
          <p className="max-w-md text-lg text-ink-soft">
            {nextAt
              ? `Ya terminaste. La próxima lección es el ${new Date(nextAt).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })}.`
              : "Ya terminaste. Sigue platicando con tu familia y aquí van a salir lecciones nuevas."}
          </p>
          <Link href="/dashboard" className="btn btn-quiet">
            Ver mi español
          </Link>
        </div>
      )}
    </div>
  );
}
