# BEAI Classe

Des avatars 3D parlants de vrais professeurs (avec leur consentement signé) ou de grandes figures historiques, qui répondent aux questions des élèves avec la voix, le visage et les manières de la personne.

Application Next.js full-stack. **Aucun fournisseur d'IA n'est branché** : chaque brique IA (avatar 3D, clonage de voix, extraction des manières, LLM, recherche dans les supports) passe par une interface (port) avec une implémentation de démonstration (`mock`), choisie par variable d'environnement. Brancher un vrai modèle se fait sans toucher au reste du code : écrire l'adaptateur, l'inscrire au catalogue, changer une variable (guide [`docs/BRANCHER_UN_MODELE.md`](docs/BRANCHER_UN_MODELE.md)).

## État d'avancement

| Phase | Contenu | État |
| ----- | ------- | ---- |
| **P1** | Base de données, connexion et rôles, isolement par établissement, formulaire admin, consentement, téléversements chiffrés et validés, journal d'audit | **Fait** |
| **P2** | 10 interfaces IA, registre par variable d'environnement, adaptateurs de démonstration, tests de contrat, guide de branchement | **Fait** |
| **P3** | File de traitement pg-boss et worker séparé (reprises, annulation, notifications, statut visible par l'admin), publication, éditeur du profil de manières, réponses JSON envoyées segment par segment et plafonnées par le profil | **Fait** |
| **P4** | Salle de classe 3D, moteur d'animation (`AnimationDirector` : visèmes, expressions, clignements, regard, gestes, repos, tableau), voix synthétique filigranée, question au micro avec transcription, réécoute, historique par professeur | **Fait** |
| **P5** | Figures historiques : fiche (époque, dates, sources biographiques), portrait de référence, voix choisie dans la bibliothèque, manières générées depuis les sources ou rédigées par l'admin, réponses dans le style de l'époque avec bandeau et notes modernes | **Fait** |
| **P6** | Jeu de démonstration (`npm run seed` : deux établissements, un compte par rôle, Mme Claire Martin, professeure fictive avec un consentement de démonstration, et Pythagore, publiés et prêts à répondre), tests de bout en bout Playwright, contrôle d'accessibilité, pages d'erreur en français, schémas documentés, notes de mise en production | **Fait** (à valider) |

## Démarrer

Prérequis : Node 24, Docker, et **ffmpeg** (fournit `ffprobe`, qui lit les durées et dimensions des fichiers ; sous Windows : `winget install Gyan.FFmpeg`).

```bash
npm install                 # génère aussi le client Prisma
cp .env.example .env.local  # puis remplissez les secrets (commandes indiquées dans le fichier)
npm run db:up               # Postgres 17 + pgvector sur le port 5433 (crée aussi la base de test)
npm run db:migrate          # applique les migrations
npm run seed                # jeu de démonstration : écoles, comptes, deux avatars publiés
npm run dev                 # http://localhost:3000
npm run worker              # dans un second terminal : exécute les traitements IA
```

Si `ffprobe` n'est pas dans le `PATH`, indiquez son chemin dans `FFPROBE_PATH`.

Le seed fabrique ses fichiers de démonstration avec ffmpeg (photos unies, une tonalité pure à la place d'un enregistrement de voix, PDF), puis fait passer les deux avatars par le vrai parcours : consentement, téléversements chiffrés et validés, génération, validation des manières, publication, avec les moteurs IA configurés (simulés par défaut). Les traitements tournent dans le processus du seed : le worker n'est pas nécessaire. Il peut être relancé : il complète ce qui manque sans rien dupliquer, et ne recrée jamais un avatar dont le consentement a été retiré.

### Comptes de démonstration

Mot de passe commun : `SEED_PASSWORD` s'il est défini, sinon la valeur par défaut écrite dans `prisma/demo/seed-demo.ts`.

| Compte | Rôle | Ce qu'on y voit |
| ------ | ---- | --------------- |
| `admin@beai.test` | Administrateur de la plateforme (Alex Morgan) | toutes les écoles, figures historiques, moteurs IA, journal |
| `direction@lycee-demo.test` | Administratrice du Lycée de démonstration, Lyon (Nadia Benali) | fiche, traitements et manières de Mme Claire Martin, classes, invitations |
| `direction@college-demo.test` | Administrateur du Collège de démonstration, Nantes (Paul Girard) | une autre école : rien de ce qui appartient au lycée |
| `claire.martin@lycee-demo.test` | Professeure de physique-chimie (Mme Claire Martin) | « Mon avatar », et le retrait de son propre consentement |
| `eleve@lycee-demo.test` | Élève de 2nde B (Léa Dubois) | Mme Claire Martin et Pythagore |
| `hugo.lambert@lycee-demo.test` | Élève de 2nde B (Hugo Lambert) | Mme Claire Martin et Pythagore |
| `ines.moreau@lycee-demo.test` | Élève de Terminale 2 (Inès Moreau) | Mme Claire Martin et Pythagore |
| `eleve@college-demo.test` | Élève de 3e A au collège (Tom Petit) | Pythagore seulement |

**Avatars publiés.** *Mme Claire Martin* est une professeure **fictive** : son consentement, ses photos et sa voix sont des fichiers de démonstration, aucune personne réelle n'est représentée. Son cours « Le circuit électrique » est indexé ; demandez-lui « C'est quoi la loi d'Ohm ? ». Elle enseigne en 2nde B et en Terminale 2, et son avatar est rattaché au compte `claire.martin@lycee-demo.test`. *Pythagore* est proposé à toute la plateforme, avec ses sources biographiques, une voix de la bibliothèque et une fiche sur son théorème ; demandez-lui « Est-ce que tout est nombre ? ».

Codes de classe pour l'inscription des élèves : `DEMO-2NDB` (2nde B) et `DEMO-TERM` (Terminale 2) au lycée, `DEMO-COLL` (3e A) au collège.

En développement, les e-mails (codes de vérification, invitations) ne partent pas : ils s'affichent sur [/dev/emails](http://localhost:3000/dev/emails).

## Scripts

| Commande | Rôle |
| -------- | ---- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run worker` | Worker des traitements IA (pg-boss), à lancer à côté du serveur |
| `npm test` | Tests unitaires, de contrat et d'intégration (Vitest) |
| `npm run test:e2e` | Build de production, puis tests de bout en bout (Playwright) |
| `npm run test:contract` | Tests de contrat des adaptateurs IA configurés |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:migrate` / `db:deploy` | Migrations (dev / production) |
| `npm run seed` (ou `db:seed`) | Jeu de démonstration, relançable (refusé en production) |
| `npm run db:studio` | Prisma Studio |

## Tests

`npm test` lance les tests sur la base **`beai_test`** (`DATABASE_URL_TEST`), jamais sur la base de développement : le setup refuse une URL qui ne vise pas une base de test. Il applique les migrations, génère les fichiers d'essai avec ffmpeg (photos, voix, vidéo, PDF) dans un dossier temporaire, et utilise un dossier de stockage et des clés jetables.

Ce qui est couvert :

- **Critères d'acceptation P1** (`tests/integration/teacher-lifecycle.test.ts`) : un admin crée un professeur avec tous ses fichiers ; sans consentement, téléversements biométriques et génération sont refusés et journalisés ; le retrait du consentement supprime fichiers, chiffrés, avatar, voix, manières, index, conversations et tâches, en gardant la preuve du consentement et le journal.
- **Isolement** : un admin d'un autre établissement reçoit « introuvable » sur tout ; un élève ne voit que les avatars publiés de son école et les figures historiques.
- **Connexion** : inscription avec code de classe, vérification de l'e-mail par code, invitation du personnel, rôle non modifiable par l'utilisateur.
- **Chiffrement** : aller-retour, détection d'altération, mauvaise clé maître, liens signés (expiration, autre utilisateur, signature modifiée).
- **Validation des fichiers** : format lu dans les octets (pas l'extension), dimensions, durées, taille maximale en flux.
- **Contrats IA** (`tests/contract/`) : pour chaque interface, ce que tout adaptateur doit respecter (GLB animable, chronologies de visèmes, flux de réponse, vecteurs, garde-fous, filigrane, annulation). Ils tournent sur chaque adaptateur du catalogue dont les réglages sont présents.
- **Registre IA** (`tests/unit/ai-registry.test.ts`) : changement d'adaptateur par variable, nom inconnu, réglage manquant sans fuite de secret, résultats non conformes rejetés, délais, annulation, repli de synchronisation labiale.
- **Critères d'acceptation P3** (`tests/integration/pipeline.test.ts`) : de la demande à « publié » (avatar chiffré, voix, brouillon de manières, cours indexé, vidéo brute supprimée, notification) ; reprise automatique après une erreur passagère ; échec définitif puis relance par l'admin ; annulation d'un traitement en cours ; résultat jeté et voix supprimée chez le fournisseur si le consentement est retiré pendant le traitement ; portée du consentement revérifiée ; support ajouté après coup ; figure historique.
- **Manières et réponses** (`tests/integration/tutor.test.ts`) : brouillons versionnés, une seule version validée, plages incohérentes refusées ; réponse en flux appuyée sur le cours et conservée ; valeurs du modèle ramenées dans les plages et corrections notées ; garde-fou sur la question et sur la réponse ; visibilité ; aperçu admin sans trace. Règles détaillées dans `tests/unit/clamp.test.ts`, extraction et découpage des supports dans `tests/unit/knowledge.test.ts`, prompt dans `tests/unit/tutor-prompt.test.ts`.
- **Worker** (`tests/integration/worker.test.ts`) : de bout en bout avec la vraie file pg-boss (schéma `pgboss_test`), et réparation d'un envoi manqué par le réconciliateur.
- **Critères d'acceptation P4** (`tests/integration/classroom.test.ts`) : une question déclenche une réponse parlée (audio filigrané, mots et visèmes alignés) avec l'avatar de démonstration ; voix de repli si la voix du professeur manque ou vient d'un autre fournisseur ; réponse écrite conservée si la synthèse échoue ; annonce d'ouverture (professeur réel et figure historique) ; historique, suppression et réécoute réservés à l'élève ; transcription d'une question orale (formats refusés, trop longue, trop lourde, vide) sans aucun fichier audio laissé sur le disque.
- **Critères d'acceptation P5** (`tests/integration/historical.test.ts`) : époque obligatoire, dates cohérentes, champs réservés aux figures historiques, modification partielle sans perte ; bibliothèque de voix (liste, échantillon filigrané, choix qui remplace le précédent, journal, voix inconnue, professeur réel, autre école) ; manières tirées des sources (citations comprises), refusées sans présentation ni sources, ou rédigées par l'admin sans extraction ; publication impossible sans voix ; en classe, Pythagore parle avec la voix choisie, dans le style de son époque, avec une note moderne là où le savoir a changé et un aveu d'ignorance pour une notion postérieure à sa mort ; le modèle reçoit l'époque, les dates et les repères biographiques, les élèves jamais les sources. Note moderne retirée d'un professeur réel dans `tests/unit/clamp.test.ts`, personnages de démonstration dans `tests/unit/ai-mocks.test.ts`.
- **Jeu de démonstration** (`tests/integration/seed.test.ts`) : le seed publie Mme Claire Martin (consentement actif, fichiers chiffrés, voix clonée, manières validées, deux classes, compte professeur lié) et Pythagore (voix de bibliothèque) ; Léa voit les deux, Tom seulement Pythagore ; l'avatar répond en citant son cours ; une seconde exécution ne duplique rien, ne ressuscite pas un consentement retiré et complète un brouillon laissé par une version précédente.
- **Schémas documentés** (`tests/unit/readme-schemas.test.ts`) : les exemples JSON de ce README sont validés par les schémas Zod du code, sans champ inconnu ni manquant.
- **Moteur d'animation** (`tests/unit/animation.test.ts`), testé **sans React ni three.js** : il n'importe que des modules purs (vérifié par le test). Visèmes synchronisés avec l'audio, enchaînement et interruption des segments, recalage sur les mots de la voix du navigateur, clignements (fréquence du profil, irrégularité, modificateur du segment, reproductibles par graine), regard vers le tableau ou l'élève, gestes (amplitude du profil, main dominante, pointage du tableau, salut), repos (posture et position des bras du profil, respiration, balancement), expressions, hochements, tableau (écriture progressive, LaTeX lisible, surlignage, effacement). Les positions des mains sont vérifiées par cinématique directe sur le squelette du mannequin.

Si votre volume Postgres existait avant l'ajout de `docker/init-test-db.sql`, créez la base de test une fois :

```bash
docker compose exec db createdb -U beai beai_test
```

### Tests de bout en bout

`npm run test:e2e` construit l'application (`next build`) puis lance Playwright. Le serveur des tests (`e2e/serve.ts`) est une application à part, aussi proche que possible de la production : la base **`beai_e2e`** (`DATABASE_URL_E2E`, sinon celle de `DATABASE_URL` renommée) est supprimée, recréée, migrée et remplie par le jeu de démonstration ; puis `next start` (port 3100, `E2E_PORT`) et le worker démarrent avec les moteurs IA simulés (`AI_ALLOW_MOCKS=true`), des secrets tirés au hasard et un stockage temporaire. Les bases de développement et de test ne sont jamais touchées (le nom de la base doit contenir « e2e »), et l'utilisateur Postgres doit pouvoir créer une base, ce qui est le cas avec le conteneur du projet. Les sessions des comptes de démonstration sont ouvertes une fois par l'API (`e2e/sessions.setup.ts`) en respectant la limitation des connexions, comme en production.

Navigateur : le **Microsoft Edge** installé sur la machine (`channel: "msedge"`), donc aucun téléchargement. `E2E_BROWSER_CHANNEL=chrome` utilise Google Chrome, `E2E_BROWSER_CHANNEL=chromium` le Chromium de Playwright (après `npx playwright install chromium`). Pour relancer sans reconstruire : `npx playwright test` ; pour voir les journaux du serveur : `E2E_SERVER_LOGS=1` ; rapport : `npx playwright show-report` (traces et captures des échecs dans `test-results/`).

| Fichier | Parcours |
| ------- | -------- |
| `e2e/auth.spec.ts` | redirection vers la connexion puis vers la page demandée, mauvais mot de passe, inscription avec un code de classe (un code inconnu est refusé), vérification de l'adresse avec le code reçu |
| `e2e/classroom.spec.ts` | l'élève entre en classe ; Mme Claire Martin répond en citant son cours, avec une question de vérification et la réécoute ; historique et suppression d'une conversation ; Pythagore : bandeau, dates, note moderne |
| `e2e/admin-teacher.spec.ts` | la direction crée un professeur fictif : consentement signé, photos, voix, support, génération par le worker, validation des manières, classes, publication ; un élève lui pose une question sur le cours ; retrait du consentement : l'avatar disparaît et sa page répond 404 |
| `e2e/historical.spec.ts` | la plateforme crée une figure historique (sources, portrait, voix de la bibliothèque, manières générées), qu'un élève d'une autre école retrouve |
| `e2e/isolation.spec.ts` | élève d'une autre école : avatar du lycée introuvable, par la page comme par l'API ; élève tenu hors de l'administration ; professeure sur « Mon avatar » ; visiteur sans accès aux API |
| `e2e/accessibility.spec.ts` | pages principales de chaque rôle : chaque contrôle a un nom accessible (arbre d'accessibilité calculé par le navigateur), chaque image un texte alternatif, chaque page un seul titre principal |

## Architecture

```
prisma/                  schéma, migrations, seed (demo/ : jeu de démonstration, cours, sources)
src/app/                 pages (App Router) et routes d'API
  admin/                 back-office : professeurs, assistant de création, établissements, journal
  eleve/  prof/          espaces élève et professeur
  (auth)/                connexion, inscription, vérification, mot de passe oublié
  api/                   API JSON ; erreurs { error: { code, message, details } }
src/server/              code serveur uniquement (imports relatifs en .ts : exécutable par Node sans build)
  auth/                  Better Auth, règles d'autorisation pures (permissions.ts), session
  storage/               chiffrement d'enveloppe, stockage des objets chiffrés
  uploads/               réception en flux, détection du format, ffprobe, validation
  teachers/              création, fichiers, consentement, génération, publication, retrait,
                         voix de bibliothèque des figures historiques (voice.ts)
  jobs/                  file pg-boss (queue.ts), exécution d'une tâche (runner.ts, steps.ts),
                         fin de génération (settle.ts), worker et réconciliateur (worker.ts)
  knowledge/             extraction du texte des supports, découpage, index pgvector
  manners/               versions du profil de manières (brouillon, validation)
  tutor/                 prompt versionné, plafonnement par le profil, réponse en flux,
                         voix des segments (speech.ts), salle de classe : accueil, historique,
                         réécoute, transcription (classroom.ts)
  ai/                    couche IA : ports/ (interfaces), catalog.ts, registry.ts, guarded.ts,
                         formats/ (GLB, WAV), adapters/mock/ (démonstration)
  audit.ts  mail.ts  env.ts  db.ts
src/lib/                 schémas Zod et règles partagés client/serveur (lib/ai : visèmes, durées
                         des mots, manières, réponse du tuteur, voix)
  animation/             moteur d'animation pur (AnimationDirector), sans React ni three.js
src/features/            composants d'interface par domaine (classroom/ : scène 3D, squelette, tableau)
src/worker/main.ts       point d'entrée de `npm run worker`
src/proxy.ts             redirection vers /connexion des espaces protégés
tests/                   Vitest : unitaires, contrats IA, intégration
e2e/                     Playwright : serveur dédié (serve.ts), sessions, parcours, accessibilité
docs/                    BRANCHER_UN_MODELE.md
```

Pile : Next.js 16, React 19, TypeScript strict, Tailwind 4, Prisma 7 (adaptateur `pg`), pgvector, pg-boss, Better Auth, Zod, three.js et @react-three/fiber (salle de classe), Vitest, Playwright.

## Pipeline de génération

« Lancer la génération » (fiche du professeur ou assistant) crée une ligne `GenerationJob` par traitement : avatar 3D, clonage de la voix (professeur réel), extraction des manières (pour une figure historique : génération depuis la présentation et les sources, ou aucune si l'admin les rédige), et indexation de chaque support de cours. Les lignes sont la source de vérité ; chacune est envoyée à **pg-boss** (dans PostgreSQL, schéma `PGBOSS_SCHEMA`) avec un identifiant fixé à l'avance, ce qui rend un double envoi sans effet.

Le **worker** (`npm run worker`, processus séparé) exécute les tâches : il revérifie le consentement et sa portée, appelle l'adaptateur IA configuré, puis écrit le résultat dans une transaction qui vérifie une dernière fois que la tâche est toujours voulue. Une tâche annulée ou un consentement retiré pendant l'appel interrompt le traitement en quelques secondes ; un résultat arrivé trop tard est jeté (fichier chiffré effacé, voix supprimée chez le fournisseur).

- **Reprises** : une erreur passagère (service indisponible, délai dépassé) est retentée automatiquement (2 reprises, attente de 15 s puis doublée) ; une erreur définitive (photo inexploitable…) passe la tâche en échec avec un message lisible. L'admin peut **relancer** une tâche en échec ou annulée, ou **annuler** une tâche en cours.
- **Réconciliation** : si la file était injoignable au moment de la demande, la ligne reste « en attente » et le worker l'envoie à son démarrage puis toutes les 30 s ; une tâche abandonnée par la file (worker arrêté trop longtemps) est marquée en échec.
- **Fin de génération** : quand toutes les tâches d'une demande sont terminées, le professeur passe « à valider », « en échec » ou revient en brouillon (annulation). Le demandeur reçoit une notification (cloche de l'interface) et un e-mail (sur `/dev/emails` en développement). Un support qui n'a pas pu être indexé ne bloque pas l'avatar : il est signalé.
- **Statut visible** : la fiche du professeur affiche chaque tâche (progression, essais, fournisseur, avertissements, erreur) et l'état du worker (« Worker actif » / « Worker arrêté »), rafraîchis automatiquement.
- **Vidéo brute** : avec `DELETE_RAW_VIDEO_AFTER_EXTRACTION=true` (par défaut), la vidéo de cours est supprimée (ligne et fichier chiffré) dès que le profil de manières en est extrait ; seule la description dérivée est conservée.
- **Publication** : l'avatar n'est visible des élèves qu'après validation par l'admin, qui exige génération terminée, avatar et voix prêts et un profil de manières validé. Un avatar publié ne peut pas être régénéré sans être d'abord dépublié.

## Profil de manières

Page « Profil de manières » (`/admin/professeurs/[id]/manieres`) : l'admin relit le brouillon extrait ou rédigé par l'IA (avec sa confiance et ses avertissements), corrige chaque valeur (voix, visage, corps, discours, tempérament), enregistre un brouillon et valide la version que l'avatar utilisera. Les versions sont conservées ; une seule est validée à la fois, une ancienne peut être réactivée. Les incohérences (amplitude minimale supérieure à la maximale, familles de gestes ne totalisant pas 100 %…) sont refusées. Le panneau « Tester l'avatar » pose une question avec le profil affiché, même non enregistré, et montre la réponse segment par segment avec les corrections appliquées ; rien n'est conservé.

### Schéma `MannerProfile` (version 1.0)

Défini dans `src/lib/ai/manner-profile.ts` (Zod). Les bornes ci-dessous servent à la fois de validation, de limites de l'éditeur et de plages de plafonnement des réponses. Toute modification incompatible change `schemaVersion` et impose de migrer les profils enregistrés. Le profil sert à trois choses : le prompt (manière d'expliquer, tutoiement, expressions), le **plafonnement** de chaque segment de réponse (`src/server/tutor/clamp.ts`), et l'**animation** (`AnimationDirector` : clignements, regard, gestes, repos).

| Champ | Valeurs | Sens |
| ----- | ------- | ---- |
| `schemaVersion` | `"1.0"` | version du schéma |
| `audio.speechRateWpm` | 80 à 220 | débit en mots par minute quand il explique |
| `audio.pauses.perMinute`, `.meanDurationMs` | 0 à 40 ; 100 à 3000 ms | fréquence et durée des pauses |
| `audio.fillerWords.words`, `.perMinute` | 10 mots au plus ; 0 à 20 | mots de remplissage (« donc », « bon ») et leur fréquence |
| `audio.pitch.meanHz`, `.rangeSemitones` | 60 à 400 Hz ; 0 à 24 demi-tons | hauteur moyenne de la voix et son amplitude |
| `audio.intonation` | `flat`, `moderate`, `expressive` | relief de l'intonation |
| `audio.energy` | 0 à 10 | énergie vocale |
| `audio.emphasisStyles` | `volume`, `pitch`, `slowdown`, `pause`, `repetition` | façons d'insister sur un mot |
| `face.blink.perMinute`, `.meanDurationMs` | 2 à 40 ; 80 à 400 ms | clignements |
| `face.eyebrowRaisesPerMinute`, `face.smilesPerMinute` | 0 à 30 ; 0 à 20 | haussements de sourcils, sourires |
| `face.gaze.towardStudent`, `.towardBoard` | 0 à 1, somme ≤ 1 | part du temps de parole à regarder l'élève, le tableau |
| `face.gaze.thinking` | `up`, `side`, `down` | regard quand il réfléchit |
| `face.head.nodsPerMinute`, `.tiltsPerMinute` | 0 à 30 ; 0 à 20 | hochements, inclinaisons de la tête |
| `face.neutralExpression` | `neutral`, `slight_smile`, `serious`, `attentive` | visage au repos |
| `body.dominantHand` | `left`, `right`, `both` | main des gestes |
| `body.gesturesPerMinute` | 0 à 40 | fréquence des gestes |
| `body.amplitude.min`, `.max` | 0 à 1, min ≤ max | amplitude des gestes (0 : immobile, 1 : bras tendus) |
| `body.gestureTypes.rhythmic`, `.deictic`, `.iconic`, `.metaphoric` | 0 à 1, total 100 % | familles de gestes (battement, pointage, forme, idée) |
| `body.restingHands` | `by_sides`, `clasped_front`, `on_desk`, `holding_marker`, `in_pockets` | position des mains au repos |
| `body.selfTouchPerMinute` | 0 à 10 | gestes d'auto-contact |
| `body.posture` | `upright`, `relaxed`, `leaning_forward` | posture |
| `body.movement` | `stationary`, `paces`, `moves_to_board` | déplacements |
| `body.sway` | 0 à 1 | balancement au repos |
| `verbal.catchphrases` | 12 au plus, 80 caractères chacune | expressions favorites |
| `verbal.explanationStructure` | `example_first`, `rule_first`, `question_led`, `step_by_step` | façon de construire une explication |
| `verbal.comprehensionChecks`, `.analogies`, `.rhetoricalQuestions` | `rare`, `sometimes`, `often` | habitudes pédagogiques |
| `verbal.humor` | 0 à 10 | humour |
| `verbal.address` | `tu`, `vous` | forme d'adresse à l'élève |
| `verbal.encouragements` | 12 au plus | encouragements habituels |
| `emotion.energy`, `.enthusiasm`, `.patience`, `.strictness`, `.warmth` | 0 à 10 | tempérament de base |

Règles entre champs, vérifiées quand un admin enregistre (un brouillon produit par l'IA peut les enfreindre, il est corrigé à la relecture) : amplitude minimale ≤ maximale ; regard élève + tableau ≤ 100 % ; familles de gestes à 100 % (± 5 points) dès qu'il y a des gestes. Exemple complet, le profil par défaut de l'éditeur :

<!-- exemple-schema: MannerProfile -->
```json
{
  "schemaVersion": "1.0",
  "audio": {
    "speechRateWpm": 145,
    "pauses": { "perMinute": 12, "meanDurationMs": 650 },
    "fillerWords": { "words": ["donc", "alors", "bon"], "perMinute": 3 },
    "pitch": { "meanHz": 160, "rangeSemitones": 7 },
    "intonation": "moderate",
    "energy": 6,
    "emphasisStyles": ["slowdown", "pause"]
  },
  "face": {
    "blink": { "perMinute": 17, "meanDurationMs": 160 },
    "eyebrowRaisesPerMinute": 6,
    "smilesPerMinute": 3,
    "gaze": { "towardStudent": 0.65, "towardBoard": 0.25, "thinking": "up" },
    "head": { "nodsPerMinute": 8, "tiltsPerMinute": 3 },
    "neutralExpression": "attentive"
  },
  "body": {
    "dominantHand": "right",
    "gesturesPerMinute": 12,
    "amplitude": { "min": 0.2, "max": 0.6 },
    "gestureTypes": { "rhythmic": 0.35, "deictic": 0.3, "iconic": 0.2, "metaphoric": 0.15 },
    "restingHands": "clasped_front",
    "selfTouchPerMinute": 1,
    "posture": "upright",
    "movement": "moves_to_board",
    "sway": 0.3
  },
  "verbal": {
    "catchphrases": ["Vous me suivez ?", "Prenons un exemple concret."],
    "explanationStructure": "example_first",
    "comprehensionChecks": "often",
    "analogies": "sometimes",
    "rhetoricalQuestions": "sometimes",
    "humor": 3,
    "address": "vous",
    "encouragements": ["Très bonne question.", "Vous y êtes presque."]
  },
  "emotion": { "energy": 6, "enthusiasm": 6, "patience": 8, "strictness": 4, "warmth": 7 }
}
```

Avec le profil, chaque version enregistre son origine (extraite d'une vidéo, générée depuis les sources, rédigée par l'admin), la confiance de l'IA par section et ses avertissements.

## Réponses de l'avatar

`POST /api/teachers/[id]/ask` (élève, `{ question, conversationId?, speech? }`) répond en **NDJSON** (`application/x-ndjson`), un objet par ligne, envoyé dès qu'il est prêt :

| Événement | Contenu |
| --------- | ------- |
| `start` | version du prompt, fournisseur, extraits de cours retenus, version du profil de manières, voix utilisée (`voice` : clonée, bibliothèque ou repli, et si elle est simulée) |
| `guard` | la question ou la réponse a été recadrée par le garde-fou (catégories) |
| `segment` | un segment validé par le schéma JSON (texte, prosodie, émotion, visage, regard, tête, geste, tableau, citations), les corrections appliquées et sa voix (`speech` : audio en base64, durée, mots et visèmes horodatés, filigrane) ; `speech: null` avec `speechError` si la synthèse a échoué, la réponse écrite continuant |
| `done` | question de vérification, émotion globale, nombre de corrections, conversation et message enregistrés |
| `error` | message lisible si le modèle échoue en cours de route |

Chaque réponse suit le même chemin : garde-fou sur la question (une demande hors cadre reçoit une réponse de repli sans appeler le modèle) ; recherche des passages du cours du professeur (pgvector) ; **prompt versionné** (`src/server/tutor/prompt.ts`, indépendant du fournisseur : sujet, niveau, profil de manières, extraits) ; flux du TutorLLM configuré, chaque segment étant validé par le schéma, **plafonné** par le profil de manières puis contrôlé par le garde-fou avant d'être envoyé.

Le plafonnement (`src/server/tutor/clamp.ts`) ramène le débit, la hauteur et le volume dans les plages du professeur, limite le nombre, l'amplitude et la famille des gestes, n'autorise que ses expressions favorites (une par réponse), tempère émotions, sourcils, sourires et mouvements de tête. Chaque correction est envoyée et conservée avec la réponse. L'échange de l'élève est enregistré avec la version du prompt, la version du profil, le fournisseur et les corrections. `POST /api/admin/teachers/[id]/preview` fait de même pour l'admin, sans rien enregistrer ni synthétiser de voix.

**Voix.** Chaque segment est synthétisé dès sa validation (`src/server/tutor/speech.ts`), avec la prosodie plafonnée. La voix est choisie ainsi : la voix prête du professeur si elle vient du fournisseur configuré (une voix clonée exige en plus un professeur réel dont le consentement actif couvre la voix) ; sinon la première voix de bibliothèque de la langue, signalée comme « voix de synthèse générique ». Tout audio produit est **filigrané** (générateur, professeur, type de voix, date) quand le format le permet. Avec `speech: false`, rien n'est synthétisé (mode « voix du navigateur » ou « sans le son »).

### Schéma de la réponse du modèle (`TutorResponse`, version 1.0)

Défini dans `src/lib/ai/tutor-response.ts` (Zod) : le modèle ne répond jamais en texte libre. Les clés sont en `snake_case` parce que c'est le modèle qui écrit l'objet. `tutorResponseJsonSchema()` et `tutorSegmentJsonSchema()` en donnent le JSON Schema pour les fournisseurs qui imposent une sortie structurée. L'adaptateur envoie les segments **un par un**, dès qu'ils sont complets, puis la fin de réponse (`check_understanding`, `global_emotion`) ; la plateforme valide chaque segment, le plafonne par le profil de manières et le passe au garde-fou avant de l'envoyer à l'élève.

| Champ | Valeurs | Sens |
| ----- | ------- | ---- |
| `schema_version` | `"1.0"` | version du schéma |
| `segments` | 1 à 24 (moins si le profil le plafonne) | la réponse, phrase par phrase ou idée par idée |
| `check_understanding` | 300 caractères au plus, ou `null` | question de vérification posée à l'élève (cliquable en classe) |
| `global_emotion` | une émotion (ci-dessous) | ton général de la réponse |

Un segment :

| Champ | Valeurs | Sens |
| ----- | ------- | ---- |
| `text` | 1 à 1200 caractères | ce que l'avatar dit (sous-titres et synthèse vocale) |
| `prosody.rate`, `.pitch`, `.volume` | 0,5 à 2 ; −12 à +12 demi-tons ; 0,2 à 2 | débit, hauteur et volume relatifs à la voix habituelle (1, 0, 1) |
| `prosody.emphasis_words` | 10 au plus, mots du `text` | mots appuyés |
| `pause_after_ms` | 0 à 5000 (300 par défaut) | silence après le segment |
| `emotion` | `neutral`, `joyful`, `enthusiastic`, `curious`, `thoughtful`, `encouraging`, `concerned`, `surprised`, `serious`, `amused` | émotion du segment |
| `face.expression` | `neutral`, `smile`, `broad_smile`, `thinking`, `surprised`, `concerned`, `serious`, `playful` | expression (limitée aux favorites du profil) |
| `face.eyebrows` | `neutral`, `raised`, `furrowed`, `inner_up`, `one_raised` | sourcils |
| `face.blink_rate_modifier` | 0 à 3 (1 par défaut) | multiplie la fréquence de clignement du profil |
| `gaze` | `student`, `board`, `thinking_up`, `thinking_side`, `down` | direction du regard |
| `head` | `still`, `nod`, `shake`, `tilt_left`, `tilt_right`, `lean_forward` | mouvement de tête |
| `gesture` | objet ou `null` | geste : `type` (`rhythmic`, `deictic`, `iconic`, `metaphoric`), `description` (200 caractères au plus), `hand` (`left`, `right`, `both`, `dominant`), `amplitude` (0 à 1, ramenée dans la plage du profil), `start_word` (mot du `text` où le geste frappe) |
| `board_action` | objet ou `null` | tableau : `type` (`write`, `draw`, `highlight`, `point`, `clear`), `content` (500 caractères au plus), `format` (`text`, `latex`, `shape`) |
| `catchphrase_used` | texte ou `null` | expression favorite employée (fréquence plafonnée) |
| `modern_note` | 600 caractères au plus, ou `null` | figures historiques seulement : ce que l'on sait aujourd'hui ; retirée pour un professeur réel |
| `citations` | 5 au plus : `doc_id`, `quote` (500 caractères au plus) | extraits du cours utilisés ; seuls les extraits fournis au modèle sont acceptés |

Les champs qui ont une valeur par défaut (prosodie, pause, clignement, `gesture`, `board_action`, `catchphrase_used`, `modern_note`, `citations`) peuvent être omis par le modèle. Exemple de réponse complète de Mme Claire Martin à « C'est quoi la loi d'Ohm ? » :

<!-- exemple-schema: TutorResponse -->
```json
{
  "schema_version": "1.0",
  "segments": [
    {
      "text": "Très bonne question. La loi d'Ohm relie trois grandeurs : la tension, la résistance et l'intensité.",
      "prosody": { "rate": 1, "pitch": 1, "volume": 1, "emphasis_words": ["tension", "résistance", "intensité"] },
      "pause_after_ms": 400,
      "emotion": "enthusiastic",
      "face": { "expression": "smile", "eyebrows": "raised", "blink_rate_modifier": 1 },
      "gaze": "student",
      "head": "nod",
      "gesture": {
        "type": "metaphoric",
        "description": "présente les trois grandeurs, paumes ouvertes",
        "hand": "both",
        "amplitude": 0.45,
        "start_word": "relie"
      },
      "board_action": null,
      "catchphrase_used": null,
      "modern_note": null,
      "citations": []
    },
    {
      "text": "Pour un conducteur ohmique, la tension à ses bornes est proportionnelle à l'intensité qui le traverse : U égale R fois I. Vous me suivez ?",
      "prosody": { "rate": 0.9, "pitch": 0, "volume": 1, "emphasis_words": ["proportionnelle"] },
      "pause_after_ms": 700,
      "emotion": "thoughtful",
      "face": { "expression": "neutral", "eyebrows": "neutral", "blink_rate_modifier": 0.8 },
      "gaze": "board",
      "head": "still",
      "gesture": {
        "type": "deictic",
        "description": "montre la formule au tableau",
        "hand": "dominant",
        "amplitude": 0.5,
        "start_word": "tension"
      },
      "board_action": { "type": "write", "content": "U = R \\times I", "format": "latex" },
      "catchphrase_used": "Vous me suivez ?",
      "modern_note": null,
      "citations": [
        {
          "doc_id": "cours-circuits-electriques",
          "quote": "Pour un conducteur ohmique, la tension à ses bornes est proportionnelle à l'intensité du courant qui le traverse : U = R × I."
        }
      ]
    }
  ],
  "check_understanding": "Si la résistance double et que la tension reste la même, que devient l'intensité ?",
  "global_emotion": "encouraging"
}
```

Pour une figure historique, un segment dont le savoir est dépassé porte par exemple `"modern_note": "On sait aujourd'hui que la racine carrée de 2 n'est pas un rapport de nombres entiers : c'est un nombre irrationnel."`. La réponse envoyée à l'élève (NDJSON ci-dessus) reprend chaque segment après plafonnement, avec les corrections appliquées et sa voix.

## Salle de classe

Depuis « Mes professeurs », chaque carte ouvre `/eleve/professeurs/[id]` : l'avatar en pied devant un tableau, dans une scène three.js (@react-three/fiber, chargée uniquement côté navigateur). Deux plans de caméra : « Large » (avatar et tableau) et « Visage ».

- **Ouverture** : « Entrer en classe » débloque le son et joue l'**annonce** : l'avatar dit qu'il est une IA (créée avec l'accord du professeur, ou personnage reconstitué pour une figure historique) et qu'il peut se tromper. Elle est rejouée à chaque séance.
- **Question** au clavier ou au **micro** (60 s au plus, arrêt automatique) : l'enregistrement est envoyé à `POST /api/teachers/[id]/transcribe`, le texte transcrit est placé dans le champ pour être relu avant l'envoi. Le fichier audio n'est jamais conservé (voir le modèle de sécurité).
- **Réponse** : sous-titres avec le mot prononcé mis en valeur, transcription complète dans le panneau de conversation, « note moderne » des figures historiques, question de vérification cliquable, bouton **Réécouter**.
- **Voix** (choix mémorisé dans le navigateur) : « Voix de l'avatar » (l'audio du serveur, joué par Web Audio et calé sur l'horloge de l'animation) ; « Voix du navigateur (démo) », lisible tant que la voix de démonstration n'est qu'un son, qui n'utilise que les voix installées sur l'ordinateur et recale l'animation sur chaque mot prononcé ; « Sans le son » (sous-titres seuls).
- **Historique** par professeur : reprendre ou supprimer une conversation ; seul l'élève qui l'a eue la voit.

**Moteur d'animation** (`src/lib/animation/`). `AnimationDirector` est du TypeScript pur : il reçoit les segments (avec leurs visèmes et les horaires des mots) et rend, pour un instant donné, les poids des formes du visage, les rotations des os et l'état du tableau. La scène 3D se contente d'appliquer cette image à chaque frame (`src/features/classroom/rig.ts`). Il gère :

- visèmes en fondu enchaîné, légèrement en avance sur le son ;
- expressions et sourcils du segment, sourires et haussements de sourcils limités par le profil ;
- clignements irréguliers à la fréquence du profil (doubles, au changement de regard) ;
- regard vers l'élève ou le tableau, micro-saccades, coups d'œil ;
- hochements, négations, inclinaisons ;
- gestes animés dans le code (battement, offre, forme, salut, pointage du tableau ou de l'élève), avec préparation, maintien et retour, amplitude et main dominante du profil ;
- repos : posture, position des bras (mains jointes, sur le bureau, marqueur, poches), respiration et balancement ;
- tableau : écriture progressive, formules LaTeX rendues lisibles, figures, surlignage.

Aucun fichier d'animation tiers n'est téléchargé.

| Route (élève) | Rôle |
| ------------- | ---- |
| `GET /api/teachers/[id]/greeting` | annonce d'ouverture (segment et voix) |
| `POST /api/teachers/[id]/transcribe` | transcription d'une question orale (corps : l'audio brut) |
| `GET /api/teachers/[id]/conversations` | historique avec ce professeur |
| `GET` / `DELETE /api/conversations/[id]` | messages d'une conversation / suppression |
| `GET /api/messages/[id]/replay` | réécoute d'une réponse (NDJSON, voix resynthétisée) |

## Figures historiques

« Figure historique » (liste des professeurs) ouvre `/admin/professeurs/nouveau?type=historique`. Pas de photo ni de voix réelle, pas de consentement : un personnage reconstitué.

- **Fiche** : nom, époque et lieu (obligatoire, montrés aux élèves), années de naissance et de mort (avant ou après J.-C., stockées signées : -570 pour 570 av. J.-C. ; la mort ne précède pas la naissance et n'est pas dans le futur), matières, niveaux, langues, présentation (montrée aux élèves) et **sources biographiques** (20 000 caractères au plus : faits, œuvres, caractère, façon d'enseigner, citations attestées entre « » ; jamais montrées aux élèves). Un administrateur de la plateforme choisit si la figure est proposée à toute la plateforme ou à une seule école. Ces champs sont refusés pour un professeur réel.
- **Assistant** en cinq étapes : portrait ou statue de référence → voix → manières → supports de cours (facultatifs) → récapitulatif et lancement.
- **Voix** : choisie dans la bibliothèque du moteur de voix configuré (`listVoices` dans la langue de la figure), après écoute d'un échantillon synthétisé et filigrané. Le choix est enregistré comme voix « bibliothèque » (fournisseur, version, identifiant), remplace le précédent et est journalisé. Si le moteur change et ne propose plus cette voix, la fiche le signale et les élèves entendent une voix générique jusqu'au nouveau choix.
- **Manières** : **générées** par l'IA à partir de la présentation et des sources (les citations entre « » deviennent des expressions favorites ; la génération est refusée sans présentation ni sources), ou **rédigées** par l'admin dans l'éditeur du profil de manières, sans aucune extraction. Dans les deux cas, l'admin relit et valide une version avant publication.
- **Publication** : avatar prêt, voix choisie dans la bibliothèque, profil de manières validé.
- **Réponses** : le prompt fait parler la figure à la première personne, avec les idées, le vocabulaire et les références de son époque, sans rien savoir de ce qui a suivi sa mort ; il reçoit l'époque, les dates, la présentation et les sources (tronquées à 4 000 caractères). Quand le savoir de l'époque est dépassé, la figure répond comme elle l'aurait fait et le segment porte une **note moderne** (`modern_note`) qui dit ce que l'on sait aujourd'hui ; une notion inconnue de son temps est avouée comme telle, la note moderne donnant la réponse actuelle. `modern_note` est réservé aux figures historiques : le plafonnement le retire (et le note) pour un professeur réel.
- **Côté élève** : époque et dates sur la carte, bandeau « Personnage reconstitué par IA » permanent, note moderne sous le segment dans la conversation et au-dessus des sous-titres pendant qu'il est dit.

La démonstration contient un personnage écrit à la main, **Pythagore** (théorème, nombres et racine de 2, cosmos, musique), avec ses notes modernes ; toute autre figure reçoit les réponses générales introduites dans la voix d'un personnage d'autrefois.

| Route (admin) | Rôle |
| ------------- | ---- |
| `GET /api/admin/teachers/[id]/voice` | voix de la bibliothèque et voix choisie |
| `PUT /api/admin/teachers/[id]/voice` | choisir une voix (`{ voiceId }`) |
| `POST /api/admin/teachers/[id]/voice/preview` | échantillon de la voix (audio filigrané, mots horodatés) |
| `POST /api/admin/teachers/[id]/generation` | lancer la génération (`{ manners: "generate" \| "manual" }`, figures historiques) |

## Modèle de sécurité

**Consentement d'abord.** Pour un professeur réel, aucune photo, voix ou vidéo n'est acceptée tant qu'un consentement signé n'est pas enregistré (document signé téléversé, autorisations visage, voix et manières obligatoires ; vidéo et supports facultatifs). Chaque téléversement vérifie que l'autorisation correspondante a été donnée. La génération est refusée sans consentement actif, et chaque refus est journalisé. Consentement, téléversement, génération et retrait sont sérialisés par un verrou sur la ligne du professeur : un retrait ne peut pas se glisser au milieu d'une génération.

**Retrait.** L'administration ou le professeur lui-même peut retirer le consentement. Sont supprimés dans une transaction : fichiers bruts, avatar, voix clonée, manières, index des supports, conversations des élèves avec l'avatar, rattachements aux classes ; les tâches en cours sont annulées et vidées de leurs données ; les objets chiffrés sont effacés du disque, et la voix clonée est supprimée chez le fournisseur qui l'a créée (un échec est signalé et journalisé pour être relancé). Sont conservés : la fiche du professeur (marquée « consentement retiré »), l'enregistrement du consentement avec son document signé, et le journal d'audit, qui constituent la preuve légale. Un nouveau consentement exige un nouveau document signé.

**Chiffrement au repos.** Chaque fichier est chiffré en AES-256-GCM avec sa propre clé, elle-même chiffrée par la clé maître `STORAGE_MASTER_KEY` (chiffrement d'enveloppe). Le texte clair ne vit que le temps de la validation, dans `storage/tmp`, puis est supprimé. Une altération du fichier chiffré est détectée au déchiffrement.

**Validation des fichiers.** Le nom et le type déclarés ne sont pas crus : le format est lu dans les octets du fichier, les dimensions et durées par ffprobe, la taille est plafonnée pendant la réception.

| Fichier | Formats | Taille max | Contraintes |
| ------- | ------- | ---------- | ----------- |
| Consentement signé | PDF, JPG, PNG | 10 Mo | — |
| Photo du visage, photo en pied | JPG, PNG, WebP | 20 Mo | plus petit côté ≥ 512 px |
| Échantillon de voix | WAV, MP3, M4A, WebM, OGG, FLAC | 50 Mo | 30 s à 5 min (1 à 3 min conseillées) ; enregistrable dans le navigateur |
| Vidéo de cours (facultative) | MP4, MOV, WebM | 1 Go | 3 à 10 min |
| Supports de cours (facultatifs) | PDF, PPTX, DOCX, TXT, MD | 50 Mo | plusieurs fichiers |
| Portrait de référence (figure historique) | JPG, PNG, WebP | 20 Mo | plus petit côté ≥ 256 px |
| Question orale de l'élève | WebM, OGG, WAV, MP4/M4A, MP3 | 10 Mo | 60 s au plus ; jamais conservée |

Les tailles se règlent par variables d'environnement (`UPLOAD_MAX_*_MB`).

**Accès aux fichiers.** Les fichiers biométriques ne sont lisibles que par les administrateurs de l'établissement du professeur et par le professeur lui-même. On y accède par un lien signé, lié à un fichier, à un utilisateur et valable 5 minutes ; la route vérifie aussi la session et les droits, et chaque consultation est journalisée.

**Isolement par établissement.** Un administrateur d'établissement ne voit que son école ; tout ce qui appartient à une autre école répond « introuvable », pour ne pas en révéler l'existence. Un élève ne voit que les avatars publiés de son école et les figures historiques de la plateforme. L'inscription publique est réservée aux élèves et exige un code de classe, qui fixe leur école ; le personnel est invité par un administrateur.

**Journal d'audit.** Inscriptions, consentements, fichiers téléversés, refusés, consultés ou supprimés, générations demandées, refusées, terminées ou annulées, tâches relancées, publications, profils de manières enregistrés ou validés, retraits : chaque action sensible est enregistrée avec son auteur, son établissement, l'adresse IP et le navigateur. Les interventions du garde-fou ne gardent que les catégories, jamais le texte de l'élève. Le journal n'est jamais modifié par l'application.

**Transparence.** Dans la salle de classe, la mention « Avatar IA » reste affichée en permanence, et une figure historique porte en plus « Personnage reconstitué par IA » avec un bandeau qui le rappelle et des « notes modernes » quand le savoir de son époque est dépassé ; ses sources biographiques ne servent qu'au modèle et ne sont jamais envoyées aux élèves. Chaque séance s'ouvre sur une annonce parlée où l'avatar se présente comme une IA qui peut se tromper. Les réponses de démonstration sont marquées « Réponses simulées », et le choix de voix indique si l'élève entend une voix générique, la voix de son navigateur ou une voix de démonstration. L'audio synthétisé porte un filigrane.

**Questions orales.** L'enregistrement de l'élève est reçu dans un fichier temporaire (taille plafonnée pendant la réception), son format est lu dans les octets et sa durée par ffprobe, il est transcrit puis **supprimé dans tous les cas**, succès ou erreur. Seul le texte, relu par l'élève et envoyé par lui, est enregistré avec la conversation.

## Mise en production

```bash
npm ci
npm run build
npm run db:deploy                # applique les migrations, sans en créer
npm start                        # serveur web (port : PORT, 3000 par défaut)
NODE_ENV=production npm run worker   # processus séparé, mêmes variables d'environnement
```

- **Secrets** : `BETTER_AUTH_SECRET`, `FILE_LINK_SECRET` et `STORAGE_MASTER_KEY` tirés au hasard (commandes dans `.env.example`), gardés hors du dépôt, dans le gestionnaire de secrets de l'hébergeur. `STORAGE_MASTER_KEY` se sauvegarde à part : sans elle, les fichiers chiffrés sont illisibles.
- **Adresse publique** : `BETTER_AUTH_URL` est l'adresse HTTPS du site ; l'origine des requêtes est vérifiée par rapport à elle et les cookies de session deviennent sécurisés.
- **Proxy HTTPS** : l'application se place derrière un proxy qui termine TLS et transmet l'adresse du client dans `X-Forwarded-For`. La limitation des tentatives (connexion, inscription, codes) et le journal d'audit s'en servent ; sans elle, tous les visiteurs partagent le même compteur.
- **Stockage** : `STORAGE_DIR` sur un volume persistant et sauvegardé (il ne contient que des fichiers chiffrés) ; ffmpeg installé (`FFPROBE_PATH`).
- **Base** : PostgreSQL 17 avec pgvector ; la file pg-boss vit dans la même base (`PGBOSS_SCHEMA`). Ses sauvegardes contiennent la preuve des consentements et le journal d'audit.
- **Moteurs IA** : `npm start` refuse de démarrer avec les adaptateurs de démonstration. Branchez de vrais modèles (`docs/BRANCHER_UN_MODELE.md`), ou mettez `AI_ALLOW_MOCKS=true` pour une démonstration, les réponses restant marquées « simulées ».
- **Données de démonstration** : le seed refuse de tourner avec `NODE_ENV=production`.

Reste à faire avant d'ouvrir le service à de vrais utilisateurs, hors du périmètre actuel :

- **Envoi des e-mails** : seul le mode `dev` existe (messages enregistrés en base ; la page `/dev/emails` est désactivée en production). Sans transport réel (SMTP ou service d'envoi, à ajouter derrière `MAIL_PROVIDER` dans `src/server/mail.ts`), ni les codes de vérification ni les invitations n'arrivent.
- **Premier administrateur** : le seed étant refusé en production, il faut un moyen de créer le premier compte administrateur de la plateforme (par exemple un script en ligne de commande), qui invitera ensuite les autres.
