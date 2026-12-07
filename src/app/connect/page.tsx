import { Suspense } from "react";
import { connection } from "next/server";
import { checkAccess, listChats } from "@/lib/imessage";
import { listConnections } from "@/lib/imessageSync";
import { requireUser } from "@/lib/session";
import { Initial } from "@/components/ui";
import { ChatPicker } from "./chat-picker";
import { FullDiskAccessHelp, MacApp } from "../access-help";
import { listDevices } from "@/lib/devices";
import { and, desc, eq } from "drizzle-orm";
import { db, conversations } from "@/db";
import {
  syncNowAction,
  toggleAutoSyncAction,
  disconnectAction,
} from "./actions";

export default function ConnectPage() {
  return (
    <Suspense
      fallback={<p className="pt-10 text-ink-soft">Buscando tus Mensajes…</p>}
    >
      <Connect />
    </Suspense>
  );
}

async function Connect() {
  await connection();
  const user = await requireUser();
  const [access, localConns, devices, synced] = await Promise.all([
    checkAccess(),
    listConnections(user.id),
    listDevices(user.id),
    // Chats sent by the Mac app (on the website, the Mac keeps track of which chats)
    db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.userId, user.id),
          eq(conversations.source, "imessage"),
        ),
      )
      .orderBy(desc(conversations.lastSyncedAt)),
  ]);
  const onMac = access.status !== "not_mac";
  const conns = onMac ? localConns : synced;
  const firstName = user.displayName?.split(" ")[0];

  return (
    <div className="space-y-12 pt-6">
      <header className="space-y-3">
        <h1 className="display text-5xl font-extrabold">
          {conns.length
            ? "Tus chats"
            : `Hola${firstName ? `, ${firstName}` : ""}`}
        </h1>
        <p className="max-w-lg text-ink-soft">
          {conns.length
            ? onMac
              ? "Sí Sé lee solo estos chats y los actualiza cada vez que abres la app."
              : "Estos chats llegan desde la app Sí Sé de tu Mac, que los mantiene al día."
            : "¿Con quién te escribes en español? Elige ese chat y Sí Sé aprende de lo que ya escribes."}
        </p>
      </header>

      {conns.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {conns.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 py-4">
              <Initial name={c.partnerLabel} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{c.partnerLabel}</div>
                <div className="text-sm text-ink-soft">
                  {c.lastSyncedAt
                    ? `Actualizado ${timeAgo(c.lastSyncedAt)}`
                    : "Sin actualizar"}
                  {c.autoSync ? "" : ", actualización automática apagada"}
                </div>
              </div>
              {onMac && (
                <div className="flex items-center gap-1 text-sm">
                  <form action={syncNowAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="btn btn-quiet px-4 py-2">
                      Actualizar
                    </button>
                  </form>
                  <form action={toggleAutoSyncAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="rounded-full px-3 py-2 text-ink-soft hover:text-ink">
                      {c.autoSync ? "Apagar automático" : "Prender automático"}
                    </button>
                  </form>
                  <form action={disconnectAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="rounded-full px-3 py-2 text-ink-soft hover:text-coral">
                      Desconectar
                    </button>
                  </form>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {access.status === "not_mac" && <MacApp devices={devices} />}
      {access.status === "no_permission" && <FullDiskAccessHelp />}
      {access.status === "ok" && <Picker connected={conns} />}
    </div>
  );
}

async function Picker({
  connected,
}: {
  connected: Awaited<ReturnType<typeof listConnections>>;
}) {
  const chats = await listChats(25);
  const taken = new Set(connected.flatMap((c) => c.chatIds ?? []));
  return (
    <section className="space-y-4">
      {connected.length > 0 && (
        <h2 className="display text-2xl font-bold">Agregar a alguien más</h2>
      )}
      <ChatPicker
        chats={chats.filter((c) => !taken.has(c.id))}
        labels={connected.map((c) => c.partnerLabel)}
      />
    </section>
  );
}

function timeAgo(d: Date) {
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "hace un momento";
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  return `el ${d.toLocaleDateString("es-MX", { day: "numeric", month: "short" })}`;
}
