import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BadgeCheck, Landmark, Mic, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { homeFor } from "@/server/auth/permissions";
import { getSessionUser } from "@/server/auth/session";

const FEATURES = [
  {
    icon: BadgeCheck,
    title: "Vos professeurs, en 3D",
    text: "Avec leur accord signé, l'établissement crée un avatar qui a leur visage, leur voix et leur façon d'expliquer.",
  },
  {
    icon: Landmark,
    title: "Les grandes figures de l'histoire",
    text: "Interrogez Pythagore, Newton, Ibn Khaldoun ou Marie Curie. Chaque réponse rappelle ce que la science a appris depuis.",
  },
  {
    icon: Mic,
    title: "À l'écrit ou à l'oral",
    text: "Tapez ou dites votre question. L'avatar répond à voix haute, au tableau, avec ses gestes et ses expressions.",
  },
  {
    icon: ShieldCheck,
    title: "Transparent et réversible",
    text: "Tout avatar est signalé comme IA. Un professeur peut retirer son consentement : son avatar et ses données sont supprimés.",
  },
];

export default async function HomePage() {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role));

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <Button asChild variant="ghost" size="sm">
          <Link href="/connexion">Se connecter</Link>
        </Button>
      </header>
      <main id="main" className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <section className="py-16 sm:py-24">
          <p className="text-cobalt-fg text-sm font-medium">Pour les établissements scolaires</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-6xl">
            Posez votre question.{" "}
            <span className="text-fg-muted font-serif font-normal italic">
              Votre professeur vous répond.
            </span>
          </h1>
          <p className="text-fg-muted mt-6 max-w-2xl text-lg text-pretty">
            Des avatars 3D parlants de vos professeurs et de grandes figures historiques, disponibles
            à tout moment pour réexpliquer un cours.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/inscription">
                Rejoindre ma classe <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/connexion">J&apos;ai déjà un compte</Link>
            </Button>
          </div>
        </section>
        <section className="grid gap-4 pb-24 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="border-line bg-surface rounded-2xl border p-6 shadow-xs">
              <f.icon className="text-fg-muted size-5" />
              <h2 className="mt-4 font-semibold tracking-tight">{f.title}</h2>
              <p className="text-fg-muted mt-1.5 text-sm leading-relaxed">{f.text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
