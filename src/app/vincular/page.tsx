import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { getPendingLink, normalizeCode } from "@/lib/devices";
import { Logo } from "@/components/ui";
import { approveLinkAction, enterCodeAction } from "./actions";

// "Connect this Mac": the Sí Sé Mac app opens this page with a code
export default function LinkMacPage({ searchParams }: PageProps<"/vincular">) {
  return (
    <div className="mx-auto max-w-md pt-10">
      <Suspense fallback={<p className="text-ink-soft">Un momento…</p>}>
        <LinkMac searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function LinkMac({ searchParams }: { searchParams: PageProps<"/vincular">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const raw = typeof sp.code === "string" ? sp.code : "";
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?next=${encodeURIComponent(`/vincular${raw ? `?code=${raw}` : ""}`)}`);

  if (sp.listo) {
    return (
      <section className="space-y-5">
        <Logo size={44} />
        <h1 className="display text-5xl font-extrabold">¡Tu Mac quedó conectada!</h1>
        <p className="text-lg text-ink-soft">Vuelve a la app Sí Sé para elegir con quién te escribes en español.</p>
        <Link href="/connect" className="btn btn-quiet">
          Ver mis chats
        </Link>
      </section>
    );
  }

  const code = raw ? normalizeCode(raw) : null;
  const link = code ? await getPendingLink(code) : null;

  if (!code || !link || link.approvedBy) {
    return (
      <section className="space-y-5">
        <h1 className="display text-5xl font-extrabold">Conecta tu Mac</h1>
        <p className="text-ink-soft">
          {sp.error === "vencido" || (code && !link)
            ? "Ese código ya venció. En la app Sí Sé, pide uno nuevo."
            : "Escribe el código que aparece en la app Sí Sé de tu Mac."}
        </p>
        <form action={enterCodeAction} className="flex gap-2">
          <input
            name="code"
            placeholder="ABCD-2345"
            autoComplete="off"
            autoCapitalize="characters"
            className="field max-w-[12rem] text-center font-mono text-lg tracking-widest uppercase"
          />
          <button className="btn btn-primary">Continuar</button>
        </form>
        {sp.error === "codigo" && <p className="font-medium text-coral">Ese código no se ve bien. Son 8 letras y números.</p>}
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <Logo size={44} />
      <h1 className="display text-5xl font-extrabold">¿Conectar tu Mac?</h1>
      <p className="text-lg text-ink-soft">
        <strong className="text-ink">{link.deviceName}</strong> va a poder enviar a tu cuenta (<span className="text-ink">{user.email}</span>) el chat
        que elijas en la app. Puedes desconectarla cuando quieras desde Chats.
      </p>
      <p className="text-ink-soft">
        Revisa que la app muestre el mismo código: <strong className="font-mono text-xl tracking-widest whitespace-nowrap text-ink">{code}</strong>
      </p>
      <form action={approveLinkAction}>
        <input type="hidden" name="code" value={code} />
        <button className="btn btn-primary">Conectar mi Mac</button>
      </form>
    </section>
  );
}
