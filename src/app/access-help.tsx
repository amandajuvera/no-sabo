import { importSampleAction } from "./actions";

// Shown on a Mac when the app that runs No Sabo can't read Messages yet
export function FullDiskAccessHelp() {
  return (
    <div className="space-y-4 rounded-2xl bg-white p-6 ring-1 ring-stone-200">
      <h2 className="font-serif text-2xl font-semibold">Primero, un permiso</h2>
      <p className="text-stone-600">
        macOS protege tus Mensajes. Para que No Sabo pueda leer el chat que elijas, dale a <strong>Terminal</strong> (la
        app donde corre No Sabo) acceso total al disco.
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
        <li>
          Abre{" "}
          <a
            href="x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
            className="font-medium text-terracotta underline underline-offset-4"
          >
            Configuración del Sistema → Privacidad y seguridad → Acceso total al disco
          </a>
        </li>
        <li>Activa <strong>Terminal</strong></li>
        <li>Cierra Terminal (⌘Q), ábrela otra vez y vuelve a iniciar No Sabo</li>
      </ol>
      <a href="" className="inline-block rounded-full bg-ink px-4 py-2 text-sm text-white">
        Ya lo hice, revisar otra vez
      </a>
    </div>
  );
}

// The hosted site can't see anyone's Mac
export function NotOnMac() {
  return (
    <div className="space-y-4 rounded-2xl bg-white p-6 ring-1 ring-stone-200">
      <h2 className="font-serif text-2xl font-semibold">Funciona en tu Mac</h2>
      <p className="text-stone-600">
        Para aprender de tus mensajes reales, No Sabo corre en tu propia Mac y lee Mensajes ahí. Tus conversaciones
        solo salen de tu compu para analizarlas.{" "}
        <a href="https://github.com/amandajuvera/no-sabo#readme" className="text-terracotta underline underline-offset-4">
          Cómo instalarlo
        </a>
        .
      </p>
      <form action={importSampleAction}>
        <button className="rounded-xl bg-terracotta px-4 py-3 text-sm font-semibold text-white hover:brightness-110">
          Probar con un chat de ejemplo
        </button>
      </form>
    </div>
  );
}
