import { cn } from "@/lib/utils";

/**
 * BEAI mark: two arcs (agent + twin) meeting around a point of presence.
 * Uses currentColor plus the two path accents.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden fill="none">
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <path d="M9 21.5C9 15.5 12.2 10 16 10" stroke="var(--cobalt)" strokeWidth="2.6" strokeLinecap="round" className="[stroke:#7C95FF]" />
      <path d="M23 10.5C23 16.5 19.8 22 16 22" stroke="var(--ember)" strokeWidth="2.6" strokeLinecap="round" className="[stroke:#FF9363]" />
      <circle cx="16" cy="16" r="2.4" className="fill-[var(--inverse-fg)]" />
    </svg>
  );
}

export function Logo({ className, withWordmark = true }: { className?: string; withWordmark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-fg", className)}>
      <LogoMark className="text-inverse" />
      {withWordmark && (
        <span className="flex items-baseline gap-1 text-[15px] font-semibold tracking-tight">
          BEAI
          <span className="font-serif text-[17px] font-normal italic tracking-normal text-fg-muted">Classe</span>
        </span>
      )}
    </span>
  );
}
