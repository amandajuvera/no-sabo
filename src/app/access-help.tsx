import { importSampleAction, revokeDeviceAction } from "./actions";
import { ThemBubble } from "@/components/ui";

// On a Mac, when the app running Sí Sé can't read Messages yet
export function FullDiskAccessHelp() {
  return (
    <section className="space-y-4">
      <ThemBubble>
        macOS protege tus Mensajes. Para leer el chat que elijas, dale a la app{" "}
        <strong>Sí Sé</strong> acceso total al disco.
      </ThemBubble>
      <ol className="list-decimal space-y-1.5 pl-6 text-ink-soft">
        <li>
          Abre{" "}
          <a
            href="x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
            className="font-medium text-blue underline underline-offset-4"
          >
            Configuración del Sistema, en Privacidad y seguridad, Acceso total
            al disco
          </a>
        </li>
        <li>
          Activa <strong className="text-ink">Sí Sé</strong> (o{" "}
          <strong className="text-ink">Terminal</strong>, si lo abriste desde
          ahí)
        </li>
        <li>En la barra de menú, abre Sí Sé y elige “Reiniciar”</li>
      </ol>
      <a href="" className="btn btn-ink">
        Ya lo hice, revisar otra vez
      </a>
    </section>
  );
}

export const DOWNLOAD_URL = "/download/SiSe.dmg";

// Not running on the person's Mac (the website): the Sí Sé Mac app sends their chat here
export function MacApp({
  devices,
}: {
  devices: { id: string; name: string; lastSeenAt: Date | null }[];
}) {
  if (devices.length) {
    return (
      <section className="space-y-4">
        <h2 className="display text-2xl font-bold">Tu Mac</h2>
        <ul className="divide-y divide-line border-y border-line">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-4 py-4">
              <span className="display flex size-10 items-center justify-center rounded-full bg-cloud text-lg font-bold text-blue">
                ⌘
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{d.name}</div>
                <div className="text-sm text-ink-soft">
                  {d.lastSeenAt
                    ? `Envió mensajes por última vez el ${d.lastSeenAt.toLocaleDateString("es-MX", { day: "numeric", month: "short" })}`
                    : "Conectada, todavía sin mensajes"}
                </div>
              </div>
              <form action={revokeDeviceAction}>
                <input type="hidden" name="id" value={d.id} />
                <button className="rounded-full px-3 py-2 text-sm text-ink-soft hover:text-coral">
                  Desconectar
                </button>
              </form>
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink-soft">
          Para elegir otros chats, abre la app Sí Sé en tu Mac.
        </p>
      </section>
    );
  }
  return (
    <section className="space-y-5">
      <ThemBubble>
        Sí Sé aprende del chat que elijas en Mensajes. Para eso, instala la app
        en tu Mac.
      </ThemBubble>
      <ol className="list-decimal space-y-1.5 pl-6 text-ink-soft">
        <li>Descarga Sí Sé y arrástrala a Aplicaciones</li>
        <li>Ábrela y conecta tu cuenta</li>
        <li>Elige con quién te escribes en español</li>
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <a href={DOWNLOAD_URL} className="btn btn-primary">
          Descargar para Mac
        </a>
        <form action={importSampleAction}>
          <button className="btn btn-quiet">
            Probar con un chat de ejemplo
          </button>
        </form>
      </div>
      <p className="text-sm text-ink-soft">Necesitas macOS 13 o más nuevo.</p>
    </section>
  );
}
