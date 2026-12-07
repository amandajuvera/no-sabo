import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth-form";
import { getCurrentUser } from "@/lib/session";

export default function SignInPage({ searchParams }: PageProps<"/entrar">) {
  return (
    <div className="mx-auto max-w-sm pt-10">
      <h1 className="display mb-2 text-5xl font-extrabold">Qué gusto verte</h1>
      <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-cloud" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/entrar">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : undefined;
  if (await getCurrentUser()) redirect(next ?? "/lessons");
  return (
    <>
      <p className="mb-8 text-ink-soft">
        {next?.startsWith("/vincular") ? "Entra para conectar tu Mac." : "Entra para seguir con tus lecciones."}
      </p>
      <AuthForm mode="signin" next={next} />
    </>
  );
}
