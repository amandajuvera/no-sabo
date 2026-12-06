import { UploadForm } from "./upload-form";
import { importSampleAction } from "./actions";

export default function Home() {
  return (
    <div className="space-y-10 pt-6">
      <section className="space-y-4">
        <h1 className="font-serif text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
          Learn from the Spanish
          <br />
          you already speak.
        </h1>
        <p className="max-w-xl text-lg text-stone-600">
          Import your chats with family. Herencia finds the words you reach for in English, the spellings that trip you
          up, and the grammar you avoid, then teaches you from your own sentences.
        </p>
      </section>

      <section className="grid gap-8 sm:grid-cols-[1fr_1.2fr]">
        <ol className="space-y-4 text-sm text-stone-600">
          <li>
            <span className="font-semibold text-ink">1. Export a chat.</span> In WhatsApp, open the chat → tap the
            name → <em>Export chat</em> → <em>Without media</em>.
          </li>
          <li>
            <span className="font-semibold text-ink">2. Upload the .txt.</span> Unzip it first if your phone made a
            .zip.
          </li>
          <li>
            <span className="font-semibold text-ink">3. See your Spanish.</span> Mixing languages is normal, so we only
            flag English when it looks like you were missing the word.
          </li>
        </ol>
        <UploadForm />
      </section>

      <form action={importSampleAction} className="border-t border-stone-200 pt-6 text-sm text-stone-600">
        No export handy?{" "}
        <button className="font-medium text-terracotta underline underline-offset-4 hover:brightness-110">
          Try it with a sample chat
        </button>
      </form>
    </div>
  );
}
