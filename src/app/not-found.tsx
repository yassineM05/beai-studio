import type { Metadata } from "next";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page introuvable" };

// Also shown for an avatar the user may not see (another school, consent
// withdrawn): the answer does not reveal whether it exists.
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col px-5 py-6 sm:px-10">
      <Link href="/" className="w-fit rounded-md" aria-label="Accueil">
        <Logo />
      </Link>
      <main id="main" className="flex flex-1 items-center justify-center py-10">
        <div className="flex max-w-md flex-col items-center text-center">
          <div className="border-line bg-surface text-fg-muted mb-5 flex size-12 items-center justify-center rounded-xl border shadow-xs">
            <SearchX className="size-5" />
          </div>
          <p className="text-fg-subtle font-mono text-xs">404</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">Page introuvable</h1>
          <p className="text-fg-muted mt-2 text-sm">
            Cette page n&apos;existe pas, n&apos;est plus disponible ou ne vous est pas accessible.
          </p>
          <Button asChild className="mt-6">
            <Link href="/">Retour à l&apos;accueil</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
