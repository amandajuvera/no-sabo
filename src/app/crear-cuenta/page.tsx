import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth-form";
import { getCurrentUser } from "@/lib/session";

export default function SignUpPage() {
  return (
    <div className="mx-auto max-w-sm pt-10">
      <h1 className="display mb-2 text-5xl font-extrabold">Crea tu cuenta</h1>
      <p className="mb-8 text-ink-soft">Tus lecciones y tu progreso se guardan aquí.</p>
      <Suspense fallback={null}>
        <SignedInRedirect />
      </Suspense>
      <AuthForm mode="signup" />
    </div>
  );
}

async function SignedInRedirect() {
  await connection();
  if (await getCurrentUser()) redirect("/lessons");
  return null;
}
