import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Bot, GraduationCap, Landmark } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Badge, EmptyState, UserAvatar } from "@/components/ui/display";
import { cn } from "@/lib/utils";
import { lifeSpan } from "@/lib/years";
import { studentTeacherScope } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Mes professeurs" };

const VIEWS = [
  { id: "mes-profs", label: "Mes professeurs" },
  { id: "historiques", label: "Figures historiques" },
  { id: "matieres", label: "Par matière" },
] as const;

type Card = {
  id: string;
  kind: string;
  displayName: string;
  honorific: string | null;
  subjects: string[];
  era: string | null;
  birthYear: number | null;
  deathYear: number | null;
};

function TeacherCard({ t }: { t: Card }) {
  const historical = t.kind === "HISTORICAL";
  return (
    <Link
      href={`/eleve/professeurs/${t.id}`}
      className="group border-line bg-surface hover:border-line-strong focus-visible:outline-cobalt flex flex-col gap-3 rounded-xl border p-4 shadow-xs transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <div className="flex items-center gap-3">
        <UserAvatar name={t.displayName} size={44} />
        <div className="min-w-0">
          <div className="truncate font-medium">
            {t.honorific ? `${t.honorific} ` : ""}
            {t.displayName}
          </div>
          <div className="text-fg-muted truncate text-xs">
            {historical
              ? [t.era, lifeSpan(t.birthYear, t.deathYear)].filter(Boolean).map((part) => `${part} · `)
              : ""}
            {t.subjects.join(", ")}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge size="sm" tone="inverse">
          <Bot /> Avatar IA
        </Badge>
        {historical && (
          <Badge size="sm" tone="ember">
            Personnage reconstitué par IA
          </Badge>
        )}
      </div>
      <span className="text-fg-muted group-hover:text-fg mt-auto inline-flex items-center gap-1 text-[13px] font-medium transition-colors">
        Entrer en classe <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

export default async function StudentHome({
  searchParams,
}: {
  searchParams: Promise<{ vue?: string }>;
}) {
  const user = await requirePageUser(["STUDENT"]);
  const { vue } = await searchParams;
  const view = VIEWS.some((v) => v.id === vue) ? vue : "mes-profs";

  const select = { id: true, kind: true, displayName: true, honorific: true, subjects: true, era: true, birthYear: true, deathYear: true };
  const visible = studentTeacherScope(user);
  const [mine, historical, all] = await Promise.all([
    db.teacher.findMany({
      where: {
        AND: [visible, { kind: "REAL", assignments: { some: { classroom: { enrollments: { some: { userId: user.id } } } } } }],
      },
      select,
      orderBy: { displayName: "asc" },
    }),
    db.teacher.findMany({ where: { AND: [visible, { kind: "HISTORICAL" }] }, select, orderBy: { displayName: "asc" } }),
    db.teacher.findMany({ where: visible, select, orderBy: { displayName: "asc" } }),
  ]);

  const bySubject = new Map<string, Card[]>();
  for (const t of all) for (const s of t.subjects) bySubject.set(s, [...(bySubject.get(s) ?? []), t]);

  return (
    <PageContainer>
      <PageHeader
        title="Mes professeurs"
        description="Posez vos questions à l'avatar de vos professeurs ou d'une grande figure de l'histoire."
      />
      <nav aria-label="Affichage" className="border-line mb-6 flex gap-1 border-b">
        {VIEWS.map((v) => (
          <Link
            key={v.id}
            href={`/eleve?vue=${v.id}`}
            aria-current={view === v.id ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              view === v.id ? "border-fg text-fg" : "text-fg-muted hover:text-fg border-transparent",
            )}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      {view === "mes-profs" &&
        (mine.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((t) => (
              <TeacherCard key={t.id} t={t} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<GraduationCap />}
            title="Aucun avatar pour l'instant"
            description="Les avatars de vos professeurs apparaîtront ici dès que votre établissement les aura publiés."
          />
        ))}

      {view === "historiques" &&
        (historical.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {historical.map((t) => (
              <TeacherCard key={t.id} t={t} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Landmark />}
            title="Bientôt : les grandes figures"
            description="Pythagore, Newton, Ibn Khaldoun, Marie Curie… arriveront ici."
          />
        ))}

      {view === "matieres" &&
        (bySubject.size ? (
          <div className="flex flex-col gap-8">
            {[...bySubject.entries()]
              .sort(([a], [b]) => a.localeCompare(b, "fr"))
              .map(([subject, list]) => (
                <section key={subject}>
                  <h2 className="mb-3 text-sm font-semibold">{subject}</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {list.map((t) => (
                      <TeacherCard key={t.id} t={t} />
                    ))}
                  </div>
                </section>
              ))}
          </div>
        ) : (
          <EmptyState icon={<GraduationCap />} title="Aucune matière pour l'instant" />
        ))}
    </PageContainer>
  );
}
