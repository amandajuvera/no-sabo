"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import type { ChatSummary } from "@/lib/imessage";
import { Initial } from "@/components/ui";
import { connectAction, type ConnectState } from "./actions";

export function ChatPicker({ chats, labels }: { chats: ChatSummary[]; labels: string[] }) {
  const [state, action] = useActionState<ConnectState, FormData>(connectAction, undefined);
  const [chatId, setChatId] = useState("");
  const [label, setLabel] = useState("");

  if (!chats.length) return <p className="text-ink-soft">No encontramos más chats recientes.</p>;

  return (
    <form action={action} className="space-y-6">
      <ul className="divide-y divide-line border-y border-line" aria-label="Chats recientes">
        {chats.map((c) => {
          const selected = c.id === chatId;
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setChatId(c.id);
                  setLabel(c.name ?? "");
                }}
                className={`my-1 flex w-full min-w-0 items-center gap-4 rounded-2xl px-3 py-3 text-left transition-colors ${
                  selected ? "bg-blue text-white" : "hover:bg-cloud"
                }`}
              >
                <Initial name={c.name ?? c.id} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-semibold">{c.name ?? formatId(c.id)}</span>
                    <span className={`shrink-0 text-xs ${selected ? "text-white/75" : "text-ink-soft"}`}>{formatDate(c.lastAt)}</span>
                  </div>
                  <div className={`truncate text-sm ${selected ? "text-white/85" : "text-ink-soft"}`}>{c.preview || "…"}</div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {chatId && (
        <div className="reply-in space-y-5">
          <input type="hidden" name="chatId" value={chatId} />
          <label className="block">
            <span className="mb-1.5 block font-medium">¿Cómo le dices?</span>
            <input
              name="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Mamá"
              list="existing-labels"
              className="field max-w-xs"
            />
            <datalist id="existing-labels">
              {labels.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
            <span className="mt-1.5 block text-sm text-ink-soft">
              Con el mismo nombre que otro chat, se juntan (por ejemplo, si te escribe desde un teléfono y un correo).
            </span>
          </label>
          <label className="block">
            <span className="mb-1.5 block font-medium">Empezar con los mensajes de</span>
            <select name="since" defaultValue="3m" className="field max-w-xs">
              <option value="1m">el último mes</option>
              <option value="3m">los últimos 3 meses</option>
              <option value="6m">los últimos 6 meses</option>
              <option value="1y">el último año</option>
              <option value="all">siempre</option>
            </select>
          </label>
          <p className="text-sm text-ink-soft">Solo se analizan tus mensajes. Los suyos sirven de contexto. Puedes desconectar cuando quieras.</p>
          <Submit />
          {state?.error && (
            <p role="alert" className="font-medium text-coral">
              {state.error}
            </p>
          )}
        </div>
      )}
    </form>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <div className="space-y-2">
      <button disabled={pending} className="btn btn-primary">
        {pending ? "Leyendo tus mensajes…" : "Conectar y analizar"}
      </button>
      {pending && <p className="text-sm text-ink-soft">La primera vez puede tardar unos minutos.</p>}
    </div>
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
