import type { ReactNode } from "react";

// Logo: a speech bubble holding an ñ
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 3C8.8 3 3 8 3 14.3c0 3.6 1.9 6.8 4.9 8.9L6.6 28.4c-.2.6.5 1.1 1 .7l5.4-3.4c1 .2 2 .3 3 .3 7.2 0 13-5 13-11.7S23.2 3 16 3z" fill="var(--color-blue)" />
      <text x="16" y="19.6" textAnchor="middle" fontSize="15" fontWeight="800" fill="white" fontFamily="var(--font-display)">
        ñ
      </text>
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <Logo />
      <span className="display text-[1.45rem] font-extrabold whitespace-nowrap">sí sabo</span>
    </span>
  );
}

// A message with one part highlighted, the way Sí Sabo marks up your texts
export function Marked({ body, span, right }: { body: string; span: string; right?: boolean }) {
  const i = span ? body.indexOf(span) : -1;
  if (i < 0) return <>{body}</>;
  return (
    <>
      {body.slice(0, i)}
      <mark className={`marker ${right ? "marker-right" : ""} bg-transparent`}>{span}</mark>
      {body.slice(i + span.length)}
    </>
  );
}

export function MeBubble({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex justify-end">
      <p className={`bubble bubble-me ${className}`}>{children}</p>
    </div>
  );
}

export function ThemBubble({ children, className = "", from }: { children: ReactNode; className?: string; from?: string }) {
  return (
    <div className="flex flex-col items-start gap-1">
      {from && <span className="pl-3 text-xs text-ink-soft">{from}</span>}
      <div className={`bubble bubble-them ${className}`}>{children}</div>
    </div>
  );
}

export function Initial({ name, size = 40 }: { name: string; size?: number }) {
  const ch = /^\+?\d/.test(name) ? "#" : name.trim().charAt(0).toUpperCase() || "#";
  return (
    <span
      style={{ width: size, height: size }}
      className="display flex shrink-0 items-center justify-center rounded-full bg-cloud text-lg font-bold text-blue"
    >
      {ch}
    </span>
  );
}

export function Meter({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2" title={label}>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-line" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="h-full rounded-full bg-mint" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-ink-soft tabular-nums">{pct}%</span>
    </div>
  );
}
