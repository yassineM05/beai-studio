"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

// Unexpected server or rendering error. The details stay in the server logs;
// the reference lets the school's support find them.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="flex min-h-[60dvh] items-center justify-center px-5 py-10">
      <div role="alert" className="flex max-w-md flex-col items-center text-center">
        <div className="border-danger/25 bg-danger-soft text-danger-fg mb-5 flex size-12 items-center justify-center rounded-xl border">
          <AlertTriangle className="size-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Une erreur est survenue</h1>
        <p className="text-fg-muted mt-2 text-sm">
          La page n&apos;a pas pu s&apos;afficher. Réessayez ; si le problème continue, signalez-le à votre établissement.
        </p>
        {error.digest && <p className="text-fg-subtle mt-3 font-mono text-xs">Référence : {error.digest}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={reset}>
            <RotateCcw /> Réessayer
          </Button>
          <Button asChild variant="secondary">
            <Link href="/">Retour à l&apos;accueil</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
