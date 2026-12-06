import { Suspense } from "react";
import { connection } from "next/server";
import { checkAccess, listChats } from "@/lib/imessage";
import { listConnections } from "@/lib/imessageSync";
import { ChatPicker } from "./chat-picker";
import { FullDiskAccessHelp, NotOnMac } from "../access-help";
import { syncNowAction, toggleAutoSyncAction, disconnectAction } from "./actions";

export default function ConnectPage() {
  return (
    <Suspense fallback={<p className="pt-10 text-stone-500">Buscando tus Mensajes…</p>}>
      <Connect />
    </Suspense>
  );
}

async function Connect() {
  await connection();
  const access = await checkAccess();

  return (
    <div className="space-y-10 pt-4">
      <section className="space-y-2">
        <h1 className="font-serif text-4xl font-semibold tracking-tight">Conecta tus mensajes</h1>
        <p className="max-w-xl text-stone-600">
          Elige a la persona con quien te escribes en español. No Sabo lee solo esa conversación de Mensajes en esta Mac
          y la actualiza cada vez que abres la app. No lee nada más.
        </p>
      </section>

      {access.status === "not_mac" && <NotOnMac />}
      {access.status === "no_permission" && <FullDiskAccessHelp />}
      {access.status === "ok" && <Connected />}
      {access.status === "ok" && <Picker />}
    </div>
  );
}

async function Connected() {
  const conns = await listConnections();
  if (!conns.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-serif text-2xl font-semibold">Conectados</h2>
      {conns.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
          <div>
            <div className="font-semibold">{c.partnerLabel}</div>
            <div className="text-xs text-stone-500">
              {c.lastSyncedAt ? `Sincronizado ${timeAgo(c.lastSyncedAt)}` : "Sin sincronizar"}
              {" · "}
              {c.autoSync ? "se sincroniza al abrir la app" : "sincronización automática apagada"}
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <form action={syncNowAction}>
              <input type="hidden" name="id" value={c.id} />
              <button className="rounded-full bg-ink px-4 py-1.5 text-white hover:opacity-90">Sincronizar</button>
            </form>
            <form action={toggleAutoSyncAction}>
              <input type="hidden" name="id" value={c.id} />
              <button className="rounded-full px-3 py-1.5 text-stone-600 ring-1 ring-stone-300 hover:ring-stone-500">
                {c.autoSync ? "Apagar automático" : "Prender automático"}
              </button>
            </form>
            <form action={disconnectAction}>
              <input type="hidden" name="id" value={c.id} />
              <button className="px-2 py-1.5 text-stone-500 hover:text-red-700">Desconectar</button>
            </form>
          </div>
        </div>
      ))}
    </section>
  );
}

async function Picker() {
  const [chats, conns] = await Promise.all([listChats(25), listConnections()]);
  const connected = new Set(conns.flatMap((c) => c.chatIds ?? []));
  return (
    <section className="space-y-3">
      <h2 className="font-serif text-2xl font-semibold">{connected.size ? "Agregar a alguien más" : "¿Con quién te escribes en español?"}</h2>
      <ChatPicker chats={chats.filter((c) => !connected.has(c.id))} labels={conns.map((c) => c.partnerLabel)} />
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
