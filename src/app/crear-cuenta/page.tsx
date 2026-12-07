import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth-form";
import { getCurrentUser } from "@/lib/session";

export default function SignUpPage({ searchParams }: PageProps<"/crear-cuenta">) {
  return (
    <div className="mx-auto max-w-sm pt-10">
      <h1 className="display mb-2 text-5xl font-extrabold">Crea tu cuenta</h1>
      <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-cloud" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/crear-cuenta">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : undefined;
  if (await getCurrentUser()) redirect(next ?? "/lessons");
  return (
    <>
      <p className="mb-8 text-ink-soft">
        {next?.startsWith("/vincular")
          ? "Después conectamos tu Mac, y tus lecciones salen de tus mensajes."
          : "Tus lecciones y tu progreso se guardan aquí."}
      </p>
      <AuthForm mode="signup" next={next} />
    </>
  );
}
