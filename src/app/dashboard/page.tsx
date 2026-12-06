import { Suspense } from "react";
import Link from "next/link";
import { after, connection } from "next/server";
import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, struggles, struggleOccurrences, messages, conversations } from "@/db";
import { getDemoUser } from "@/lib/importChat";
import { autoSyncIfDue } from "@/lib/imessageSync";
import { relabelInSpanish } from "@/lib/relabel";
import { prewriteLessons } from "@/lib/lessons";
import { clearDataAction } from "../actions";
import { CATEGORY_INFO } from "@/lib/labels";

const ORDER = ["vocab_gap", "grammar", "spelling", "accent", "register"];

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="pt-10 text-stone-500">Cargando tu español…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  await connection(); // always fresh per request
  const user = await getDemoUser();
  after(async () => {
    await autoSyncIfDue(); // pull in new texts in the background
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
      <div className="space-y-3 pt-10">
        <h1 className="font-serif text-3xl font-semibold">Todavía no hay nada</h1>
        <p className="text-stone-600">
          {analyzed ? "Leímos tus mensajes y no encontramos nada que corregir. ¡Qué bien!" : "Conecta un chat para ver tu español."}
        </p>
        <Link href="/connect" className="inline-block text-sm font-medium text-terracotta underline underline-offset-4">
          Conectar iMessage
        </Link>
      </div>
    );
  }

  const byStruggle = Map.groupBy(evidence, (e) => e.struggleId);
  const improving = items.filter((s) => s.correctUses > 0).length;

  return (
    <div className="space-y-10 pt-4">
      <section>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">Mi español</h1>
        <div className="mt-5 grid grid-cols-3 gap-3">
          <Stat value={analyzed} label="mensajes tuyos leídos" />
          <Stat value={items.length} label="cosas por practicar" />
          <Stat value={improving} label="ya vas mejorando" accent />
        </div>
      </section>

      {ORDER.filter((c) => items.some((s) => s.category === c)).map((cat) => (
        <section key={cat} className="space-y-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold">{CATEGORY_INFO[cat].title}</h2>
            <p className="text-sm text-stone-500">{CATEGORY_INFO[cat].blurb}</p>
          </div>
          <div className="space-y-3">
            {items
              .filter((s) => s.category === cat)
              .map((s) => (
                <StruggleCard key={s.id} s={s} evidence={byStruggle.get(s.id) ?? []} />
              ))}
          </div>
        </section>
      ))}

      <form action={clearDataAction} className="border-t border-stone-200 pt-6">
        <button className="text-sm text-stone-500 underline underline-offset-4 hover:text-red-700">
          Borrar todos mis mensajes importados y resultados
        </button>
      </form>
    </div>
  );
}

function Stat({ value, label, accent }: { value: number; label: string; accent?: boolean }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      <div className={`font-serif text-3xl font-semibold ${accent ? "text-sage" : ""}`}>{value}</div>
      <div className="text-xs text-stone-500">{label}</div>
    </div>
  );
}

type Evidence = { kind: string; span: string; suggestion: string | null; body: string; sentAt: string };

function StruggleCard({ s, evidence }: { s: typeof struggles.$inferSelect; evidence: Evidence[] }) {
  const pct = Math.round(s.mastery * 100);
  return (
    <article className="rounded-2xl bg-white p-5 ring-1 ring-stone-200">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold">{s.label}</h3>
          <p className="text-xs text-stone-500">
            Salió {s.occurrences}× {s.correctUses > 0 && <span className="text-sage">· bien usado {s.correctUses}×</span>}
          </p>
        </div>
        <div className="w-24 shrink-0 text-right">
          <div className="h-1.5 overflow-hidden rounded-full bg-stone-100">
            <div className="h-full rounded-full bg-sage" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-[11px] text-stone-400">dominio {pct}%</span>
          <Link href={`/lessons/${s.id}`} className="mt-1 block text-xs font-medium text-terracotta hover:underline">
            Practicar →
          </Link>
        </div>
      </header>

      <ul className="mt-4 space-y-2.5">
        {evidence.map((e, i) => (
          <li key={i} className="text-sm">
            <Quote body={e.body} span={e.span} correct={e.kind === "correct_use"} />
            <div className="mt-0.5 flex gap-2 text-xs">
              <span className="text-stone-400">{formatDate(e.sentAt)}</span>
              {e.kind === "correct_use" ? (
                <span className="text-sage">✓ ¡bien!</span>
              ) : (
                e.suggestion && (
                  <span className="text-stone-600">
                    → <span className="font-medium text-ink">{e.suggestion}</span>
                  </span>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}

// Shows the message with the flagged part highlighted, so you see it in context
function Quote({ body, span, correct }: { body: string; span: string; correct: boolean }) {
  const i = body.indexOf(span);
  const mark = correct ? "bg-green-100 text-green-900" : "bg-orange-100 text-orange-900";
  if (i < 0) return <p className="text-stone-700">“{body}”</p>;
  return (
    <p className="text-stone-700">
      “{body.slice(0, i)}
      <mark className={`rounded px-0.5 ${mark}`}>{span}</mark>
      {body.slice(i + span.length)}”
    </p>
  );
}

function formatDate(iso: string) {
  return new Date(iso.replace(" ", "T")).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}
