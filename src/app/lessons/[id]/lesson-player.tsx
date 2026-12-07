"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Lesson, Exercise } from "@/lib/lessons/types";
import { Logo, Marked } from "@/components/ui";
import { completeLessonAction, dismissStruggleAction, reportExerciseAction } from "../actions";

type Result = Awaited<ReturnType<typeof completeLessonAction>>;

// Case, spacing and punctuation don't matter; accents and spelling do
const normalize = (s: string) =>
  s.toLowerCase().replace(/[¿?¡!.,;:"“”'’]/g, "").replace(/\s+/g, " ").trim();
const stripAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

// Sí Sabo's side of the conversation
function Coach({ children, tone, className = "" }: { children: React.ReactNode; tone?: "right" | "wrong" | "almost"; className?: string }) {
  const accent = tone === "right" ? "ring-2 ring-mint/50" : tone === "wrong" ? "ring-2 ring-coral/40" : tone === "almost" ? "ring-2 ring-marker" : "";
  return (
    <div className={`reply-in flex items-end gap-2 ${className}`}>
      <span className="shrink-0 pb-0.5">
        <Logo size={26} />
      </span>
      <div className={`bubble bubble-them ${accent}`}>{children}</div>
    </div>
  );
}

function Mine({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`reply-in flex justify-end ${className}`}>
      <p className="bubble bubble-me">{children}</p>
    </div>
  );
}

export function LessonPlayer({
  lessonId,
  struggleId,
  lesson,
  mastery,
  quote,
}: {
  lessonId: string;
  struggleId: string;
  lesson: Lesson;
  mastery: number;
  quote: { body: string; span: string } | null;
}) {
  const [step, setStep] = useState(-1); // -1 = intro, then one per exercise, then done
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
      <header className="flex items-center gap-4">
        <Link href="/lessons" className="rounded-full p-2 text-ink-soft hover:bg-cloud hover:text-ink" aria-label="Volver a lecciones">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <h1 className="display min-w-0 flex-1 text-2xl leading-tight font-extrabold sm:text-3xl">{lesson.title}</h1>
        <Progress done={Math.max(0, Math.min(step, total))} total={total} />
      </header>

      {step === -1 && (
        <section className="space-y-3">
          {quote && (
            <Mine>
              <Marked body={quote.body} span={quote.span} />
            </Mine>
          )}
          <Coach>{lesson.why}</Coach>
          <Coach>{lesson.rule}</Coach>
          {lesson.examples.length > 0 && (
            <Coach>
              <ul className="space-y-1.5">
                {lesson.examples.map((e, i) => (
                  <li key={i} className="font-medium">
                    {e.es}
                  </li>
                ))}
              </ul>
            </Coach>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-4">
            <NotAMistake struggleId={struggleId} />
            <button onClick={() => setStep(0)} className="btn btn-primary">
              Practicar
            </button>
          </div>
        </section>
      )}

      {step >= 0 && step < total && (
        <ExerciseTurn
          key={step}
          ex={lesson.exercises[step]}
          onDone={record}
          onReport={() => reportExerciseAction(lessonId, step)}
          struggleId={struggleId}
        />
      )}

      {step === total && (
        <section className="space-y-3">
          <Coach tone={result?.passed ? "right" : undefined}>
            <p className="display text-2xl font-extrabold">
              {pending || !result ? "Guardando…" : result.passed ? "¡Eso!" : "Casi. Lo repasamos pronto."}
            </p>
            <p className="mt-1">
              {scores.filter((s) => s >= 1).length} de {total} bien.
              {result &&
                ` Dominio: de ${Math.round(mastery * 100)}% a ${Math.round(result.mastery * 100)}%. ` +
                  (result.days === 1 ? "Lo repasamos mañana." : `Lo repasamos en ${result.days} días.`)}
            </p>
          </Coach>
          <Coach>{lesson.try_it}</Coach>
          <div className="flex justify-end pt-4">
            {result?.nextStruggleId ? (
              <Link href={`/lessons/${result.nextStruggleId}`} className="btn btn-primary">
                Siguiente lección
              </Link>
            ) : (
              <Link href="/lessons" className="btn btn-primary">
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
    <div className="flex shrink-0 gap-1" aria-label={`${done} de ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`size-2.5 rounded-full ${i < done ? "bg-mint" : "bg-line"}`} />
      ))}
    </div>
  );
}

function ExerciseTurn({
  ex,
  onDone,
  onReport,
  struggleId,
}: {
  ex: Exercise;
  onDone: (points: number) => void;
  onReport: () => Promise<void>;
  struggleId: string;
}) {
  const [sent, setSent] = useState<string | null>(null); // what you answered
  const [typed, setTyped] = useState("");
  const [verdict, setVerdict] = useState<null | "right" | "almost" | "wrong" | "compare">(null);
  const [reporting, setReporting] = useState(false);
  const [thanks, setThanks] = useState(false);

  const ask =
    ex.type === "choice" ? ex.prompt : ex.type === "fill" ? `Completa: ${ex.prompt}` : `¿Cómo lo dirías mejor? “${ex.prompt}”`;

  function send(answer: string) {
    if (!answer.trim() || sent !== null) return;
    setSent(answer);
    if (ex.type === "choice") setVerdict(answer === ex.answer ? "right" : "wrong");
    else if (ex.type === "rewrite") setVerdict("compare");
    else {
      const answers = [ex.answer, ...ex.accept].map(normalize);
      const t = normalize(answer);
      if (answers.includes(t)) setVerdict("right");
      else if (answers.map(stripAccents).includes(stripAccents(t))) setVerdict("almost");
      else setVerdict("wrong");
    }
  }

  const points = verdict === "right" ? 1 : verdict === "almost" ? 0.5 : 0;

  return (
    <section className="space-y-3">
      <Coach>{ask}</Coach>

      {/* Your turn */}
      {sent === null && ex.type === "choice" && (
        <div className="flex flex-col items-end gap-2 pt-1">
          {ex.options.map((o) => (
            <button key={o} onClick={() => send(o)} className="bubble bubble-option">
              {o}
            </button>
          ))}
        </div>
      )}
      {sent === null && ex.type !== "choice" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(typed);
          }}
          className="composer mt-2"
        >
          {ex.type === "fill" ? (
            <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Escribe la respuesta" aria-label="Tu respuesta" />
          ) : (
            <textarea
              autoFocus
              rows={1}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(typed);
                }
              }}
              placeholder="Escríbelo a tu manera"
              aria-label="Tu versión"
            />
          )}
          <button disabled={!typed.trim()} className="btn btn-primary px-4 py-2 text-sm">
            Enviar
          </button>
        </form>
      )}

      {sent !== null && <Mine className={verdict === "wrong" ? "nudge" : ""}>{sent}</Mine>}

      {/* Sí Sabo answers */}
      {verdict === "right" && (
        <Coach tone="right">
          <strong>¡Bien!</strong> {ex.explanation}
        </Coach>
      )}
      {verdict === "almost" && (
        <Coach tone="almost">
          <strong>¡Casi!</strong> Fíjate en los acentos: <strong>{ex.answer}</strong>. {ex.explanation}
        </Coach>
      )}
      {verdict === "wrong" && (
        <Coach tone="wrong">
          Era <strong>{ex.answer}</strong>. {ex.explanation}
        </Coach>
      )}
      {verdict === "compare" && (
        <Coach>
          Así lo diría alguien nativo: <strong>“{ex.answer}”</strong>. {ex.explanation}
        </Coach>
      )}

      {verdict && (
        <div className="space-y-4 pt-3">
          <div className="flex flex-wrap justify-end gap-2">
            {verdict === "compare" ? (
              <>
                <button onClick={() => onDone(0)} className="btn btn-quiet">
                  Todavía no
                </button>
                <button onClick={() => onDone(1)} className="btn btn-primary">
                  Lo tenía bien
                </button>
              </>
            ) : (
              <button onClick={() => onDone(points)} className="btn btn-primary">
                Siguiente
              </button>
            )}
          </div>

          <div className="flex flex-col items-end gap-1.5 text-sm">
            {thanks ? (
              <p className="text-mint">Gracias. No te lo vamos a volver a poner así, y cuenta como bien.</p>
            ) : !reporting ? (
              <button onClick={() => setReporting(true)} className="text-ink-soft underline underline-offset-4 hover:text-ink">
                ¿Algo está mal?
              </button>
            ) : (
              <>
                <button
                  onClick={async () => {
                    await onReport();
                    setThanks(true);
                    setTimeout(() => onDone(1), 1200);
                  }}
                  className="font-medium hover:underline"
                >
                  Este ejercicio está mal
                </button>
                <NotAMistake struggleId={struggleId} onBefore={onReport} />
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

// "Así se dice en mi familia": hides this struggle and never flags it again
function NotAMistake({ struggleId, onBefore }: { struggleId: string; onBefore?: () => Promise<void> }) {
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
      className="text-sm text-ink-soft underline underline-offset-4 hover:text-ink"
    >
      {pending ? "Quitando…" : "Esto no es un error: así se dice en mi familia"}
    </button>
  );
}
