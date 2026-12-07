import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { listConnections } from "@/lib/imessageSync";
import { Logo } from "@/components/ui";
import { DOWNLOAD_URL } from "./access-help";

export default function Home() {
  return (
    <>
      <Suspense fallback={null}>
        <SignedInRedirect />
      </Suspense>

      <section className="grid gap-12 pt-8 sm:pt-14">
        <div className="space-y-6">
          <h1 className="display text-[3.4rem] font-extrabold sm:text-[4.6rem]">
            Aprende del español que ya hablas.
          </h1>
          <p className="max-w-md text-lg text-ink-soft">
            Sí Sé lee tus mensajes con tu familia, marca lo que se te complica y te da lecciones de dos minutos hechas
            con tus propias frases.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href={DOWNLOAD_URL} className="btn btn-primary">
              Descargar para Mac
            </a>
            <Link href="/entrar" className="btn btn-quiet">
              Ya tengo cuenta
            </Link>
          </div>
        </div>

        <DemoThread />
      </section>

      <section className="mt-20 grid gap-8 text-[0.95rem] sm:grid-cols-3">
        <Point title="Tu español de verdad">Las lecciones salen de lo que escribiste, no de un libro de texto.</Point>
        <Point title="El spanglish está bien">Solo marcamos el inglés cuando te faltó la palabra en español.</Point>
        <Point title="Privado">Lee un solo chat que tú eliges. Solo se analizan tus mensajes.</Point>
      </section>
    </>
  );
}

async function SignedInRedirect() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return null;
  const conns = await listConnections(user.id);
  redirect(conns.length ? "/lessons" : "/connect");
}

// The one orchestrated moment: a text thread gets marked up
function DemoThread() {
  return (
    <div
      className="space-y-2.5 rounded-[2rem] bg-white p-5 shadow-[0_1px_0_var(--color-line),0_20px_50px_-20px_rgba(46,75,219,0.25)] sm:p-7"
      aria-label="Ejemplo"
    >
      <div className="flex items-center gap-2 pb-2 text-sm font-semibold">
        <span className="display flex size-8 items-center justify-center rounded-full bg-cloud font-bold text-blue">M</span>
        Mamá
      </div>
      <div className="demo-step flex justify-start" style={{ animationDelay: "0.2s" }}>
        <p className="bubble bubble-them">¿Ya llegaste mija?</p>
      </div>
      <div className="demo-step flex justify-end" style={{ animationDelay: "0.8s" }}>
        <p className="bubble bubble-me">
          sí ma, ya{" "}
          <mark className="marker demo-sweep bg-transparent" style={{ animationDelay: "1.6s" }}>
            llegue
          </mark>{" "}
          a la casa
        </p>
      </div>
      <div className="demo-step flex items-end gap-2 pt-3" style={{ animationDelay: "2.4s" }}>
        <Logo size={26} />
        <p className="bubble bubble-them">
          Casi: <strong>llegué</strong>. Sin acento es otra palabra (“cuando llegue”).
        </p>
      </div>
    </div>
  );
}

function Point({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="display mb-1 text-xl font-bold">{title}</h2>
      <p className="text-ink-soft">{children}</p>
    </div>
  );
}
