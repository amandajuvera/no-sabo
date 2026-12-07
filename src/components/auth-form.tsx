"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

const ERRORS: Record<string, string> = {
  USER_ALREADY_EXISTS: "Ya hay una cuenta con ese correo. Entra con tu contraseña.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Ya hay una cuenta con ese correo. Entra con tu contraseña.",
  INVALID_EMAIL_OR_PASSWORD: "El correo o la contraseña no coinciden.",
  INVALID_EMAIL: "Ese correo no se ve bien. Revísalo.",
  PASSWORD_TOO_SHORT: "La contraseña necesita al menos 8 caracteres.",
};

// Only same-site paths, so a link can't send people elsewhere after signing in
const safeNext = (n?: string) => (n && n.startsWith("/") && !n.startsWith("//") ? n : undefined);

export function AuthForm({ mode, next }: { mode: "signin" | "signup"; next?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const signup = mode === "signup";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email")).trim();
    const password = String(f.get("password"));
    const { error } = signup
      ? await authClient.signUp.email({ name: String(f.get("name")).trim() || email.split("@")[0], email, password })
      : await authClient.signIn.email({ email, password });
    setPending(false);
    if (error) {
      setError(ERRORS[error.code ?? ""] ?? "Algo falló. Inténtalo otra vez.");
      return;
    }
    router.push(safeNext(next) ?? (signup ? "/connect" : "/lessons"));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {signup && (
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">¿Cómo te llamas?</span>
          <input name="name" autoComplete="given-name" className="field" />
        </label>
      )}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Correo</span>
        <input name="email" type="email" required autoComplete="email" className="field" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Contraseña</span>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={signup ? "new-password" : "current-password"}
          className="field"
        />
        {signup && <span className="mt-1.5 block text-xs text-ink-soft">Al menos 8 caracteres.</span>}
      </label>
      {error && (
        <p role="alert" data-auth-error className="text-sm font-medium text-coral">
          {error}
        </p>
      )}
      <button disabled={pending} className="btn btn-primary w-full">
        {pending ? (signup ? "Creando tu cuenta…" : "Entrando…") : signup ? "Crear cuenta" : "Entrar"}
      </button>
      <p className="text-center text-sm text-ink-soft">
        {signup ? (
          <>
            ¿Ya tienes cuenta?{" "}
            <Link href={next ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar"} className="font-medium text-blue underline underline-offset-4">
              Entra
            </Link>
          </>
        ) : (
          <>
            ¿Primera vez?{" "}
            <Link href={next ? `/crear-cuenta?next=${encodeURIComponent(next)}` : "/crear-cuenta"} className="font-medium text-blue underline underline-offset-4">
              Crea tu cuenta
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
