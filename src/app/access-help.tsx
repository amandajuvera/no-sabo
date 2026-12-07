import { importSampleAction } from "./actions";
import { ThemBubble } from "@/components/ui";

// On a Mac, when the app running Sí Sabo can't read Messages yet
export function FullDiskAccessHelp() {
  return (
    <section className="space-y-4">
      <ThemBubble>
        macOS protege tus Mensajes. Para leer el chat que elijas, dale a la app <strong>Sí Sabo</strong> acceso total al
        disco.
      </ThemBubble>
      <ol className="list-decimal space-y-1.5 pl-6 text-ink-soft">
        <li>
          Abre{" "}
          <a
            href="x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
            className="font-medium text-blue underline underline-offset-4"
          >
            Configuración del Sistema, en Privacidad y seguridad, Acceso total al disco
          </a>
        </li>
        <li>
          Activa <strong className="text-ink">Sí Sabo</strong> (o <strong className="text-ink">Terminal</strong>, si lo
          abriste desde ahí)
        </li>
        <li>En la barra de menú, abre Sí Sabo y elige “Reiniciar”</li>
      </ol>
      <a href="" className="btn btn-ink">
        Ya lo hice, revisar otra vez
      </a>
    </section>
  );
}

// The hosted site can't see anyone's Mac
export function NotOnMac() {
  return (
    <section className="space-y-4">
      <ThemBubble>
        Para aprender de tus mensajes reales, Sí Sabo corre en tu Mac y lee Mensajes ahí.{" "}
        <a href="https://github.com/amandajuvera/no-sabo#readme" className="font-medium text-blue underline underline-offset-4">
          Cómo instalarlo
        </a>
      </ThemBubble>
      <ThemBubble>Mientras tanto, puedes probar con un chat de ejemplo.</ThemBubble>
      <form action={importSampleAction} className="pt-2">
        <button className="btn btn-primary">Probar con el chat de ejemplo</button>
      </form>
    </section>
  );
}
