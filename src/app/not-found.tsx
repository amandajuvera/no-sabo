import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-3 pt-10">
      <h1 className="font-serif text-3xl font-semibold">No encontramos esa página</h1>
      <p className="text-stone-600">Puede que esa lección ya no exista.</p>
      <Link href="/lessons" className="inline-block text-sm font-medium text-terracotta underline underline-offset-4">
        Ir a mis lecciones
      </Link>
    </div>
  );
}
