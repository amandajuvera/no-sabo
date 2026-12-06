import { Suspense } from "react";
import Link from "next/link";
import { after, connection } from "next/server";
import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, struggles, struggleOccurrences, messages, conversations } from "@/db";
import { requireUser } from "@/lib/session";
import { autoSyncIfDue } from "@/lib/imessageSync";
import { relabelInSpanish } from "@/lib/relabel";
import { prewriteLessons } from "@/lib/lessons";
import { CATEGORY_INFO } from "@/lib/labels";
import { Marked, Meter } from "@/components/ui";
import { clearDataAction } from "../actions";

const ORDER = ["vocab_gap", "grammar", "spelling", "accent", "register"];

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="pt-10 text-ink-soft">Cargando tu español…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  await connection();
  const user = await requireUser();
  after(async () => {
    await autoSyncIfDue(user.id);
    await prewriteLessons(user.id);
  });
  await relabelInSpanish(user.id); // one-time: older labels were in English

  const items = await db
    .select()
    .from(struggles)
    .where(and(eq(struggles.userId, user.id), isNull(struggles.dismissedAt)))
    .orderBy(desc(struggles.occurrences), asc(struggles.label));

  const evidence = await db
    .select({
      struggleId: struggleOccurrences.struggleId,
      kind: struggleOccurrences.kind,
      span: struggleOccurrences.originalSpan,
      suggestion: struggleOccurrences.suggestion,
      body: messages.body,
      sentAt: messages.sentAt,
    })
    .from(struggleOccurrences)
    .innerJoin(messages, eq(messages.id, struggleOccurrences.messageId))
    .innerJoin(struggles, eq(struggles.id, struggleOccurrences.struggleId))
    .where(eq(struggles.userId, user.id))
    .orderBy(asc(messages.sentAt));

  const [{ analyzed }] = await db
    .select({ analyzed: count() })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(and(eq(conversations.userId, user.id), isNotNull(messages.analyzedAt)));

  if (!items.length) {
    return (
      <div className="space-y-5 pt-10">
        <h1 className="display text-5xl font-extrabold">Mi español</h1>
        <p className="max-w-md text-ink-soft">
          {analyzed ? "Leímos tus mensajes y no encontramos nada que practicar. ¡Qué bien!" : "Conecta un chat para ver tu español."}
        </p>
        <Link href="/connect" className="btn btn-primary">
          Conectar un chat
        </Link>
      </div>
    );
  }

  const byStruggle = Map.groupBy(evidence, (e) => e.struggleId);
  const improving = items.filter((s) => s.correctUses > 0).length;

  return (
    <div className="space-y-14 pt-6">
      <header className="space-y-4">
        <h1 className="display text-5xl font-extrabold">Mi español</h1>
        <p className="max-w-lg text-xl leading-snug">
          Leímos <strong>{analyzed}</strong> de tus mensajes. Hay <strong>{items.length}</strong>{" "}
          {items.length === 1 ? "cosa" : "cosas"} por practicar
          {improving ? (
            <>
              {" "}
              y ya vas mejorando en <strong className="text-mint">{improving}</strong>.
            </>
          ) : (
            "."
          )}
        </p>
      </header>

      {ORDER.filter((c) => items.some((s) => s.category === c)).map((cat) => (
        <section key={cat} className="space-y-6">
          <div className="border-b border-line pb-3">
            <h2 className="display text-3xl font-bold">{CATEGORY_INFO[cat].title}</h2>
            <p className="text-ink-soft">{CATEGORY_INFO[cat].blurb}</p>
          </div>
          {items
            .filter((s) => s.category === cat)
            .map((s) => (
              <Struggle key={s.id} s={s} evidence={byStruggle.get(s.id) ?? []} />
            ))}
        </section>
      ))}

      <form action={clearDataAction} className="border-t border-line pt-6">
        <button className="text-sm text-ink-soft underline underline-offset-4 hover:text-coral">
          Borrar todos mis mensajes importados y resultados
        </button>
      </form>
    </div>
  );
}

type Evidence = { kind: string; span: string; suggestion: string | null; body: string; sentAt: string };

function Struggle({ s, evidence }: { s: typeof struggles.$inferSelect; evidence: Evidence[] }) {
  const times = s.occurrences === 1 ? "1 vez" : `${s.occurrences} veces`;
  return (
    <article className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="text-lg font-semibold">{s.label}</h3>
        <span className="text-sm text-ink-soft">
          Salió {times}
          {s.correctUses > 0 && <span className="text-mint">, y ya lo usaste bien {s.correctUses === 1 ? "1 vez" : `${s.correctUses} veces`}</span>}
        </span>
        <span className="ml-auto flex items-center gap-3">
          <Meter value={s.mastery} label="Dominio" />
          <Link href={`/lessons/${s.id}`} className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue">
            Practicar
          </Link>
        </span>
      </div>
      <ul className="space-y-2">
        {evidence.map((e, i) => {
          const right = e.kind === "correct_use";
          return (
            <li key={i} className="flex flex-col items-end gap-1">
              <p className="bubble bubble-me text-[0.95rem]">
                <Marked body={e.body} span={e.span} right={right} />
              </p>
              <span className="pr-2 text-xs text-ink-soft">
                {formatDate(e.sentAt)}
                {right ? (
                  <span className="text-mint">, ¡bien!</span>
                ) : (
                  e.suggestion && (
                    <>
                      , mejor: <span className="font-semibold text-ink">{e.suggestion}</span>
                    </>
                  )
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function formatDate(iso: string) {
  return new Date(iso.replace(" ", "T")).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}
