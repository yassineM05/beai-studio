import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeCheck, Landmark, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { homeFor } from "@/server/auth/permissions";
import { getSessionUser } from "@/server/auth/session";

const POINTS = [
  {
    icon: BadgeCheck,
    title: "Vos vrais professeurs",
    text: "Leur visage, leur voix et leurs manières, uniquement avec leur consentement signé.",
  },
  {
    icon: Landmark,
    title: "Les grandes figures",
    text: "Pythagore, Ibn Khaldoun, Marie Curie… reconstitués par IA et clairement signalés comme tels.",
  },
  {
    icon: ShieldCheck,
    title: "Un cadre sûr",
    text: "Chaque avatar est marqué « IA ». Les données biométriques sont chiffrées et supprimées à la demande.",
  },
];

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role));

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" className="w-fit rounded-md" aria-label="Accueil">
          <Logo />
        </Link>
        <main id="main" className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
        <p className="text-fg-subtle text-xs">© 2026 BEAI · Building Ethical AI</p>
      </div>
      <aside className="bg-inverse text-inverse-fg relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-end lg:p-14">
        <div
          aria-hidden
          className="absolute inset-0 opacity-60 [background:radial-gradient(60%_50%_at_70%_20%,rgb(124_149_255/0.35),transparent),radial-gradient(50%_40%_at_20%_80%,rgb(255_147_99/0.25),transparent)]"
        />
        <div className="relative max-w-md">
          <p className="font-serif text-4xl leading-tight italic">
            « Posez votre question, votre professeur vous répond. »
          </p>
          <ul className="mt-10 flex flex-col gap-6">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-3.5">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <p.icon className="size-4" />
                </span>
                <span>
                  <span className="block text-sm font-medium">{p.title}</span>
                  <span className="mt-0.5 block text-sm opacity-70">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
