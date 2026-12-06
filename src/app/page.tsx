import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { checkAccess } from "@/lib/imessage";
import { listConnections } from "@/lib/imessageSync";
import { FullDiskAccessHelp, NotOnMac } from "./access-help";

export default function Home() {
  return (
    <div className="space-y-10 pt-6">
      <section className="space-y-4">
        <h1 className="font-serif text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
          Aprende del español
          <br />
          que ya hablas.
        </h1>
        <p className="max-w-xl text-lg text-stone-600">
          No Sabo lee tus mensajes con tu familia, encuentra las palabras que te salen en inglés, la ortografía que se te
          complica y la gramática que evitas, y te da lecciones cortitas hechas con tus propias frases.
        </p>
      </section>

      <Suspense fallback={null}>
        <Start />
      </Suspense>

      <section className="grid gap-4 border-t border-stone-200 pt-8 text-sm text-stone-600 sm:grid-cols-3">
        <Point title="Tu español de verdad">Las lecciones salen de lo que tú escribiste, no de un libro de texto.</Point>
        <Point title="El spanglish está bien">Mezclar idiomas es normal. Solo marcamos el inglés cuando te faltó la palabra.</Point>
        <Point title="Privado">Lee un solo chat que tú eliges, en tu Mac. Solo se analizan tus mensajes.</Point>
      </section>
    </div>
  );
}

async function Start() {
  await connection();
  const access = await checkAccess();
  if (access.status === "not_mac") return <NotOnMac />;
  if (access.status === "no_permission") return <FullDiskAccessHelp />;

  const conns = await listConnections();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {conns.length ? (
        <>
          <Link href="/lessons" className="rounded-xl bg-terracotta px-5 py-3 text-sm font-semibold text-white hover:brightness-110">
            Lecciones de hoy
          </Link>
          <Link href="/connect" className="rounded-xl px-5 py-3 text-sm font-medium ring-1 ring-stone-300 hover:ring-stone-500">
            Chats conectados
          </Link>
        </>
      ) : (
        <Link href="/connect" className="rounded-xl bg-terracotta px-5 py-3 text-sm font-semibold text-white hover:brightness-110">
          Conectar iMessage
        </Link>
      )}
    </div>
  );
}

function Point({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 font-semibold text-ink">{title}</div>
      {children}
    </div>
  );
}
