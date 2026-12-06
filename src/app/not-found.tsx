import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-5 pt-10">
      <h1 className="display text-5xl font-extrabold">No encontramos esa página</h1>
      <p className="text-ink-soft">Puede que esa lección ya no exista.</p>
      <Link href="/lessons" className="btn btn-primary">
        Ir a mis lecciones
      </Link>
    </div>
  );
}
