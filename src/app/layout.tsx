import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { GeistSans } from "geist/font/sans";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "./globals.css";
import { Wordmark } from "@/components/ui";
import { getCurrentUser } from "@/lib/session";
import { signOutAction } from "./actions";

export const metadata: Metadata = {
  title: "Sí Sabo: español para hablantes de herencia",
  description: "Aprende del español que ya hablas con tu familia.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${GeistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="mx-auto flex w-full max-w-2xl items-center justify-between gap-4 px-5 py-5">
          <Link href="/" aria-label="Sí Sabo, inicio">
            <Wordmark />
          </Link>
          <Suspense fallback={null}>
            <Nav />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-24">{children}</main>
      </body>
    </html>
  );
}

async function Nav() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link href="/entrar" className="text-sm font-medium text-ink-soft hover:text-ink">
        Entrar
      </Link>
    );
  }
  return (
    <nav className="flex items-center gap-2 text-sm">
      <div className="hidden items-center gap-1 sm:flex">
        <NavLink href="/lessons">Lecciones</NavLink>
        <NavLink href="/dashboard">Mi español</NavLink>
        <NavLink href="/connect">Chats</NavLink>
      </div>
      {/* On phones the sections live in a tab bar at the bottom, where thumbs are */}
      <div className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        <TabLink href="/lessons">Lecciones</TabLink>
        <TabLink href="/dashboard">Mi español</TabLink>
        <TabLink href="/connect">Chats</TabLink>
      </div>
      <details className="relative ml-1">
        <summary
          className="display flex size-9 cursor-pointer list-none items-center justify-center rounded-full bg-ink text-sm font-bold text-white"
          aria-label="Tu cuenta"
        >
          {(user.displayName || user.email).charAt(0).toUpperCase()}
        </summary>
        <div className="absolute right-0 z-10 mt-2 w-56 rounded-2xl border border-line bg-white p-2 shadow-[0_8px_30px_rgba(28,27,58,0.12)]">
          <p className="truncate px-3 pt-1 pb-2 text-xs text-ink-soft">{user.email}</p>
          <form action={signOutAction}>
            <button className="w-full rounded-xl px-3 py-2 text-left hover:bg-cloud">Salir</button>
          </form>
        </div>
      </details>
    </nav>
  );
}

function TabLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="py-3.5 text-center text-sm font-medium text-ink-soft active:text-blue">
      {children}
    </Link>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-full px-2.5 py-1.5 text-ink-soft hover:bg-cloud hover:text-ink sm:px-3">
      {children}
    </Link>
  );
}
