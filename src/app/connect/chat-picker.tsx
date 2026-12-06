"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import type { ChatSummary } from "@/lib/imessage";
import { connectAction, type ConnectState } from "./actions";

export function ChatPicker({ chats, labels }: { chats: ChatSummary[]; labels: string[] }) {
  const [state, action] = useActionState<ConnectState, FormData>(connectAction, undefined);
  const [chatId, setChatId] = useState("");
  const [label, setLabel] = useState("");

  if (!chats.length) return <p className="text-sm text-stone-500">No encontramos más chats recientes.</p>;

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-2">
        {chats.map((c) => {
          const selected = c.id === chatId;
          return (
            <button
              type="button"
              key={c.id}
              onClick={() => {
                setChatId(c.id);
                setLabel(c.name ?? "");
              }}
              className={`flex w-full min-w-0 items-center gap-4 rounded-2xl p-4 text-left ring-1 transition ${
                selected ? "bg-orange-50 ring-2 ring-terracotta" : "bg-white ring-stone-200 hover:ring-stone-400"
              }`}
            >
              <Avatar name={c.name ?? c.id} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-semibold">{c.name ?? formatId(c.id)}</span>
                  <span className="shrink-0 text-xs text-stone-400">{formatDate(c.lastAt)}</span>
                </div>
                {c.name && <div className="text-xs text-stone-400">{formatId(c.id)}</div>}
                <div className="truncate text-sm text-stone-600">{c.preview || "…"}</div>
              </div>
            </button>
          );
        })}
      </div>

      {chatId && (
        <div className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
          <input type="hidden" name="chatId" value={chatId} />
          <label className="block">
            <span className="mb-1 block text-sm font-medium">¿Cómo le dices?</span>
            <input
              name="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Mamá"
              list="existing-labels"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 outline-none focus:border-ink"
            />
            <datalist id="existing-labels">
              {labels.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
            <span className="mt-1 block text-xs text-stone-500">
              Si usas el mismo nombre que otra conexión, se juntan (por ejemplo, si tu mamá te escribe desde un teléfono y un correo).
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Empezar con los mensajes de…</span>
            <select name="since" defaultValue="3m" className="rounded-lg border border-stone-300 px-3 py-2">
              <option value="1m">el último mes</option>
              <option value="3m">los últimos 3 meses</option>
              <option value="6m">los últimos 6 meses</option>
              <option value="1y">el último año</option>
              <option value="all">todo</option>
            </select>
          </label>
          <p className="text-xs text-stone-500">
            Solo se analizan tus mensajes; los suyos sirven nada más de contexto. Puedes desconectar cuando quieras.
          </p>
          <Submit />
          {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
        </div>
      )}
    </form>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      className="w-full rounded-xl bg-terracotta px-4 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
    >
      {pending ? "Leyendo tus mensajes… (la primera vez puede tardar unos minutos)" : "Conectar y analizar"}
    </button>
  );
}

function Avatar({ name }: { name: string }) {
  const initial = name.replace(/^\+?\d+$/, "#").trim().charAt(0).toUpperCase() || "#";
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-stone-100 font-serif text-lg font-semibold text-stone-600">
      {initial}
    </span>
  );
}

function formatId(id: string) {
  const d = id.replace(/\D/g, "");
  if (!id.includes("@") && d.length === 11 && d.startsWith("1")) return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  return id;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}
