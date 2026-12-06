"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { parseWhatsApp } from "@/lib/whatsapp";
import { importChatAction, type ImportState } from "./actions";

type Preview = { senders: string[]; count: number; first: string; last: string };

export function UploadForm() {
  const [state, action] = useActionState<ImportState, FormData>(importChatAction, undefined);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [selfName, setSelfName] = useState("");
  const [partner, setPartner] = useState("");

  // Parse in the browser first so you can confirm which sender is you
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setPreview(null);
    setParseError(null);
    if (!f) return;
    const r = parseWhatsApp(await f.text());
    if (!r.messages.length) {
      setParseError("That doesn't look like a WhatsApp export. Use Export chat → Without media.");
      return;
    }
    setPreview({
      senders: r.senders,
      count: r.messages.length,
      first: r.messages[0].sentAt.slice(0, 10),
      last: r.messages.at(-1)!.sentAt.slice(0, 10),
    });
    setSelfName(r.senders[0] ?? "");
    setPartner(r.senders[1] ?? "");
  }

  return (
    <form action={action} className="space-y-5">
      <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-stone-300 bg-white px-6 py-8 text-center transition hover:border-terracotta hover:bg-orange-50/40">
        <input type="file" name="file" accept=".txt,text/plain" onChange={onFile} className="sr-only" />
        <span className="block text-base font-medium text-ink">
          {preview ? "✓ Chat loaded. Choose a different file" : "Choose your WhatsApp export (.txt)"}
        </span>
        <span className="mt-1 block text-sm text-stone-500">Nothing is analyzed until you press Analyze</span>
      </label>

      {parseError && <p className="text-sm text-red-700">{parseError}</p>}

      {preview && (
        <div className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
          <p className="text-sm text-stone-600">
            {preview.count} messages · {preview.first} to {preview.last}
          </p>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink">Which one is you?</legend>
            <div className="flex flex-wrap gap-2">
              {preview.senders.map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => {
                    setSelfName(s);
                    setPartner(preview.senders.find((x) => x !== s) ?? "");
                  }}
                  className={`rounded-full px-4 py-1.5 text-sm ring-1 transition ${
                    selfName === s ? "bg-ink text-white ring-ink" : "bg-white text-ink ring-stone-300 hover:ring-stone-500"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <input type="hidden" name="selfName" value={selfName} />
          </fieldset>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink">Who are you talking to?</span>
            <input
              name="partnerLabel"
              value={partner}
              onChange={(e) => setPartner(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-ink"
            />
          </label>

          <p className="text-xs text-stone-500">
            Only your own messages are analyzed. {partner ? `${partner}’s` : "Their"} messages are used just for context.
          </p>
          <Submit />
        </div>
      )}

      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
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
      {pending ? "Reading your messages…" : "Analyze my Spanish"}
    </button>
  );
}
