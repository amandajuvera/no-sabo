import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth-form";
import { getCurrentUser } from "@/lib/session";

export default function SignInPage() {
  return (
    <div className="mx-auto max-w-sm pt-10">
      <h1 className="display mb-2 text-5xl font-extrabold">Qué gusto verte</h1>
      <p className="mb-8 text-ink-soft">Entra para seguir con tus lecciones.</p>
      <Suspense fallback={null}>
        <SignedInRedirect to="/lessons" />
      </Suspense>
      <AuthForm mode="signin" />
    </div>
  );
}

async function SignedInRedirect({ to }: { to: string }) {
  await connection();
  if (await getCurrentUser()) redirect(to);
  return null;
}
