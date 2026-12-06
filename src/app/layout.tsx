import type { Metadata } from "next";
import Link from "next/link";
import { GeistSans } from "geist/font/sans";
import "@fontsource-variable/fraunces";
import "./globals.css";

export const metadata: Metadata = {
  title: "Herencia: Spanish for heritage speakers",
  description: "Learn from the Spanish you already speak with your family.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-6">
          <Link href="/" className="font-serif text-2xl font-semibold tracking-tight">
            Herencia<span className="text-terracotta">.</span>
          </Link>
          <nav className="flex gap-5 text-sm text-stone-600">
            <Link href="/" className="hover:text-ink">Import</Link>
            <Link href="/dashboard" className="hover:text-ink">My Spanish</Link>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 px-6 pb-20">{children}</main>
      </body>
    </html>
  );
}
