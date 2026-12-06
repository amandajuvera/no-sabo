"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Lesson, Exercise } from "@/lib/lessons/types";
import { completeLessonAction, dismissStruggleAction, reportExerciseAction } from "../actions";

type Result = Awaited<ReturnType<typeof completeLessonAction>>;

// Case, spacing and punctuation don't matter; accents and spelling do
const normalize = (s: string) =>
  s.toLowerCase().replace(/[¿?¡!.,;:"“”'’]/g, "").replace(/\s+/g, " ").trim();
const stripAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

export function LessonPlayer({
  lessonId,
  struggleId,
  lesson,
  mastery,
}: {
  lessonId: string;
  struggleId: string;
  lesson: Lesson;
  mastery: number;
}) {
  const [step, setStep] = useState(-1); // -1 = intro, then one per exercise
  const [scores, setScores] = useState<number[]>([]);
  const [result, setResult] = useState<Result>(null);
  const [pending, startTransition] = useTransition();
  const total = lesson.exercises.length;

  function record(points: number) {
    const next = [...scores, points];
    setScores(next);
    if (step + 1 < total) setStep(step + 1);
    else {
      setStep(total);
      startTransition(async () => setResult(await completeLessonAction(lessonId, next.reduce((a, b) => a + b, 0) / total)));
    }
  }

  return (
    <div className="space-y-8 pt-4">
      <header className="space-y-3">
        <Link href="/lessons" className="text-sm text-stone-500 hover:text-ink">← Lecciones</Link>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">{lesson.title}</h1>
        <Progress done={Math.max(0, Math.min(step, total))} total={total} />
      </header>

      {step === -1 && (
        <section className="space-y-6">
          <p className="rounded-2xl bg-orange-50 p-5 text-ink">{lesson.why}</p>
          <p className="text-lg leading-relaxed text-stone-700">{lesson.rule}</p>
          {lesson.examples.length > 0 && (
            <ul className="space-y-2">
              {lesson.examples.map((e, i) => (
                <li key={i} className="rounded-xl bg-white p-4 ring-1 ring-stone-200">
                  <div className="font-medium">{e.es}</div>
                </li>
              ))}
            </ul>
          )}
          <button
            onClick={() => setStep(0)}
            className="w-full rounded-xl bg-terracotta px-4 py-3 text-sm font-semibold text-white hover:brightness-110"
          >
            ¡A practicar! ({total} ejercicios)
          </button>
          <NotAMistake struggleId={struggleId} />
        </section>
      )}

      {step >= 0 && step < total && (
        <ExerciseCard
          key={step}
          ex={lesson.exercises[step]}
          n={step + 1}
          total={total}
          onDone={record}
          onReport={() => reportExerciseAction(lessonId, step)}
          struggleId={struggleId}
        />
      )}

      {step === total && (
        <section className="space-y-5 rounded-2xl bg-white p-6 ring-1 ring-stone-200">
          <h2 className="font-serif text-3xl font-semibold">
            {pending || !result ? "Guardando…" : result.passed ? "¡Eso! 🎉" : "Casi, vamos a repasarlo pronto"}
          </h2>
          <p className="text-stone-600">
            {scores.filter((s) => s >= 1).length} de {total} bien.
            {result &&
              ` Dominio: ${Math.round(mastery * 100)}% → ${Math.round(result.mastery * 100)}%. ` +
                (result.days === 1 ? "Lo repasamos mañana." : `Lo repasamos en ${result.days} días.`)}
          </p>
          <p className="rounded-xl bg-orange-50 p-4 text-ink">💬 {lesson.try_it}</p>
          <div className="flex flex-wrap gap-3">
            {result?.nextStruggleId ? (
              <Link href={`/lessons/${result.nextStruggleId}`} className="rounded-xl bg-terracotta px-5 py-3 text-sm font-semibold text-white">
                Siguiente lección →
              </Link>
            ) : (
              <Link href="/lessons" className="rounded-xl bg-terracotta px-5 py-3 text-sm font-semibold text-white">
                Volver a lecciones
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="flex gap-1.5">
      {Array.from({ length: total }, (_, i) => (
        <div key={i} className={`h-1.5 flex-1 rounded-full ${i < done ? "bg-sage" : "bg-stone-200"}`} />
      ))}
    </div>
  );
}

function ExerciseCard({
  ex,
  n,
  total,
  onDone,
  onReport,
  struggleId,
}: {
  ex: Exercise;
  n: number;
  total: number;
  onDone: (points: number) => void;
  onReport: () => Promise<void>;
  struggleId: string;
}) {
  const [reporting, setReporting] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [checked, setChecked] = useState<null | "right" | "accents" | "wrong">(null);
  const [revealed, setRevealed] = useState(false);

  function checkFill() {
    const answers = [ex.answer, ...ex.accept].map(normalize);
    const t = normalize(typed);
    if (answers.includes(t)) setChecked("right");
    else if (answers.map(stripAccents).includes(stripAccents(t))) setChecked("accents");
    else setChecked("wrong");
  }

  return (
    <section className="space-y-5 rounded-2xl bg-white p-6 ring-1 ring-stone-200">
      <div className="text-xs font-medium tracking-wide text-stone-400 uppercase">
        Ejercicio {n} de {total} ·{" "}
        {ex.type === "choice" ? "elige" : ex.type === "fill" ? "completa" : "reescribe tu mensaje"}
      </div>
      <p className="text-xl leading-relaxed">{ex.type === "rewrite" ? `“${ex.prompt}”` : ex.prompt}</p>

      {ex.type === "choice" && (
        <div className="grid gap-2">
          {ex.options.map((o) => {
            const state = picked === null ? "idle" : o === ex.answer ? "right" : o === picked ? "wrong" : "idle";
            return (
              <button
                key={o}
                disabled={picked !== null}
                onClick={() => setPicked(o)}
                className={`rounded-xl px-4 py-3 text-left ring-1 transition ${
                  state === "right"
                    ? "bg-green-50 ring-2 ring-sage"
                    : state === "wrong"
                      ? "bg-red-50 ring-2 ring-red-400"
                      : "ring-stone-300 hover:ring-stone-500"
                }`}
              >
                {o}
              </button>
            );
          })}
        </div>
      )}

      {ex.type === "fill" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!checked) checkFill();
          }}
          className="flex gap-2"
        >
          <input
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={!!checked}
            placeholder="Escribe aquí"
            className="flex-1 rounded-xl border border-stone-300 px-4 py-3 outline-none focus:border-ink"
          />
          {!checked && <button className="rounded-xl bg-ink px-5 text-sm text-white">Revisar</button>}
        </form>
      )}

      {ex.type === "rewrite" && (
        <div className="space-y-3">
          <textarea
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={revealed}
            rows={2}
            placeholder="¿Cómo lo dirías mejor?"
            className="w-full rounded-xl border border-stone-300 px-4 py-3 outline-none focus:border-ink"
          />
          {!revealed && (
            <button onClick={() => setRevealed(true)} className="rounded-xl bg-ink px-5 py-2.5 text-sm text-white">
              Comparar
            </button>
          )}
        </div>
      )}

      {/* feedback */}
      {(picked !== null || checked || revealed) && (
        <div className="space-y-3 border-t border-stone-100 pt-4">
          {ex.type === "choice" && <Verdict ok={picked === ex.answer} />}
          {ex.type === "fill" && checked === "right" && <Verdict ok />}
          {ex.type === "fill" && checked === "accents" && (
            <p className="font-semibold text-amber-700">¡Casi! Fíjate en los acentos: {ex.answer}</p>
          )}
          {ex.type === "fill" && checked === "wrong" && (
            <p className="font-semibold text-red-700">La respuesta: {ex.answer}</p>
          )}
          {ex.type === "rewrite" && <p className="font-medium">Así lo diría alguien nativo: “{ex.answer}”</p>}
          <p className="text-sm text-stone-600">{ex.explanation}</p>

          {ex.type === "rewrite" ? (
            <div className="flex gap-2">
              <button onClick={() => onDone(1)} className="rounded-xl bg-sage px-5 py-2.5 text-sm font-semibold text-white">
                Lo tenía bien
              </button>
              <button onClick={() => onDone(0)} className="rounded-xl px-5 py-2.5 text-sm ring-1 ring-stone-300">
                Todavía no
              </button>
            </div>
          ) : (
            <button
              onClick={() => onDone(ex.type === "choice" ? (picked === ex.answer ? 1 : 0) : checked === "right" ? 1 : checked === "accents" ? 0.5 : 0)}
              className="rounded-xl bg-ink px-5 py-2.5 text-sm text-white"
            >
              Siguiente
            </button>
          )}

          {thanks ? (
            <p className="text-sm text-sage">Gracias, no te lo vamos a volver a poner así. Cuenta como bien.</p>
          ) : !reporting ? (
            <button onClick={() => setReporting(true)} className="block text-xs text-stone-400 underline underline-offset-4 hover:text-ink">
              ¿Algo está mal?
            </button>
          ) : (
            <div className="space-y-2 rounded-xl bg-stone-50 p-3 text-sm">
              <button
                onClick={async () => {
                  await onReport();
                  setThanks(true);
                  setTimeout(() => onDone(1), 1200);
                }}
                className="block text-left font-medium hover:underline"
              >
                Este ejercicio está mal
              </button>
              <NotAMistake struggleId={struggleId} onBefore={onReport} inline />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// "Así se dice en mi familia": hides this struggle and never flags it again
function NotAMistake({ struggleId, onBefore, inline }: { struggleId: string; onBefore?: () => Promise<void>; inline?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          if (onBefore) await onBefore();
          await dismissStruggleAction(struggleId);
          router.push("/lessons");
        })
      }
      className={
        inline
          ? "block text-left font-medium hover:underline"
          : "block w-full text-center text-sm text-stone-500 underline underline-offset-4 hover:text-ink"
      }
    >
      {pending ? "Quitando…" : "Esto no es un error: así se dice en mi familia"}
    </button>
  );
}

function Verdict({ ok }: { ok: boolean }) {
  return ok ? <p className="font-semibold text-sage">¡Bien! ✓</p> : <p className="font-semibold text-red-700">No exactamente</p>;
}
