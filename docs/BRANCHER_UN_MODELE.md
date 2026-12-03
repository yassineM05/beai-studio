# Brancher un modèle d'IA

BEAI Studio n'intègre aucun fournisseur d'IA. Chaque fonction d'IA est une **interface** (un _port_) ; une **implémentation** (un _adaptateur_) la réalise pour un fournisseur donné. Aujourd'hui, seuls les adaptateurs de démonstration `mock` existent : ils n'appellent aucun service et ne téléchargent aucun modèle.

Brancher un vrai modèle revient à écrire un adaptateur, à l'inscrire au catalogue et à changer **une variable d'environnement**. Aucun autre fichier de l'application n'est modifié.

---

## 1. Vue d'ensemble

```
Application (génération, salle de classe…)
        │  ai().voice.synthesize(…)
        ▼
src/server/ai/registry.ts      choisit l'adaptateur selon VOICE_PROVIDER
        │
src/server/ai/guarded.ts       délai maximal, annulation, erreurs uniformes,
        │                      vérification de chaque résultat (contrat)
        ▼
src/server/ai/adapters/<fournisseur>/…   votre code
```

| Fichier                             | Rôle                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `src/server/ai/ports/*.ts`          | Les interfaces et leurs contrats (commentaires en tête de chaque type).       |
| `src/lib/ai/*.ts`                   | Schémas partagés : visèmes et timings, profil de manières, réponse du tuteur. |
| `src/server/ai/catalog.ts`          | Liste des adaptateurs par port, leurs réglages, les délais par défaut.        |
| `src/server/ai/registry.ts`         | `ai()`, `adapterFor()`, `aiStatus()`, vérification au démarrage.              |
| `src/server/ai/guarded.ts`          | Contrôles appliqués à **tout** adaptateur (vous n'avez pas à les refaire).    |
| `src/server/ai/adapters/mock/*`     | Les adaptateurs de démonstration : de bons exemples complets.                 |
| `tests/contract/*.contract.test.ts` | Les tests de contrat, que tout adaptateur doit passer.                        |

Le code de l'application n'importe jamais un adaptateur : il appelle `ai()` (l'adaptateur configuré) ou `adapterFor(port, nom)` quand le fournisseur est imposé par une donnée enregistrée (une voix clonée chez X se supprime chez X).

## 2. Les variables de sélection

Une variable par port, `mock` par défaut. Les valeurs se mettent dans `.env.local` (jamais dans le dépôt), puis on redémarre le serveur.

| Port          | Variable                   | Interface                        | Délai max. par appel |
| ------------- | -------------------------- | -------------------------------- | -------------------- |
| `avatar`      | `AVATAR_PROVIDER`          | `AvatarGenerator` (`avatar.ts`)  | 15 min               |
| `voiceCloner` | `VOICE_CLONER_PROVIDER`    | `VoiceCloner` (`voice.ts`)       | 5 min                |
| `voice`       | `VOICE_PROVIDER`           | `VoiceProvider` (`voice.ts`)     | 60 s                 |
| `lipSync`     | `LIPSYNC_PROVIDER`         | `LipSyncAligner` (`voice.ts`)    | 60 s                 |
| `stt`         | `STT_PROVIDER`             | `SpeechToText`                   | 60 s                 |
| `manners`     | `MANNER_PROVIDER`          | `MannerExtractor`                | 15 min               |
| `tutor`       | `TUTOR_LLM_PROVIDER`       | `TutorLLM`                       | 120 s (flux entier)  |
| `embeddings`  | `EMBEDDING_PROVIDER`       | `EmbeddingProvider`              | 60 s                 |
| `guard`       | `CONTENT_GUARD_PROVIDER`   | `ContentGuard` (`safety.ts`)     | 15 s                 |
| `watermark`   | `AUDIO_WATERMARK_PROVIDER` | `AudioWatermarker` (`safety.ts`) | 30 s                 |

Au démarrage (`src/instrumentation.ts`), le serveur vérifie chaque port : un nom inconnu ou un réglage manquant l'empêche de servir les pages (erreur 500) et affiche un message clair dans le terminal (la liste des valeurs possibles, le nom des variables fautives, **jamais leur valeur**). En production (`npm start`), les adaptateurs de démonstration sont refusés, sauf `AI_ALLOW_MOCKS=true` pour une démonstration.

La page **Administration → Moteurs IA** (`/admin/moteurs-ia`) montre l'adaptateur actif de chaque port, sa version et s'il s'agit d'une simulation.

## 3. Brancher un modèle, pas à pas

### Étape 1 — Écrire l'adaptateur

Créez `src/server/ai/adapters/<fournisseur>/<port>.ts`, une fonction `create…` qui reçoit ses réglages et renvoie un objet conforme à l'interface. Imports relatifs avec l'extension `.ts`, comme le reste de `src/server`.

Squelette **fictif**, pour la synthèse vocale d'un service HTTP imaginaire (`mon-fournisseur`, adresse et format inventés) ; il ne correspond à aucun fournisseur réel :

```ts
// src/server/ai/adapters/mon-fournisseur/voice.ts — EXEMPLE FICTIF
import type { SpeechRequest, SpeechResult, VoiceProvider } from "../../ports/index.ts";
import { AiError, throwIfAborted, type CallOptions } from "../../types.ts";

export type MonFournisseurConfig = { baseUrl: string; apiKey: string };

export function createMonFournisseurVoice(config: MonFournisseurConfig): VoiceProvider {
  return {
    info: () => ({
      provider: "mon-fournisseur", // = nom dans le catalogue et valeur de VOICE_PROVIDER
      version: "2026-01", // version du modèle, enregistrée avec chaque fichier produit
      simulated: false,
      capabilities: ["library_voices", "cloned_voices", "fr"],
    }),

    async listVoices(language, options) {
      throwIfAborted(options?.signal);
      // … appel de la liste des voix, puis conversion en LibraryVoice[]
      return [];
    },

    async synthesize(request: SpeechRequest, options?: CallOptions): Promise<SpeechResult> {
      const response = await fetch(`${config.baseUrl}/synthese`, {
        method: "POST",
        headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          voix: request.voiceId,
          texte: request.text,
          debit: request.prosody.rate,
        }),
        signal: options?.signal, // indispensable : l'annulation doit couper la requête
      });
      if (response.status === 400)
        throw new AiError("invalid_input", "Texte refusé par le service.");
      if (!response.ok)
        throw new AiError("unavailable", `Service indisponible (${response.status}).`);
      const audio = new Uint8Array(await response.arrayBuffer());
      return {
        audio: { data: audio, mimeType: "audio/wav", durationMs: 0 /* à lire dans l'en-tête */ },
        words: [], // timings fournis par le service, sinon []
        phonemes: [],
        visemes: null, // null : le registre calcule les visèmes avec LIPSYNC_PROVIDER
        timingSource: "provider",
      };
    },
  };
}
```

Pas de SDK obligatoire : `fetch` suffit le plus souvent. Si un SDK est nécessaire, ajoutez-le volontairement, en connaissance de cause (licence, taille, données envoyées).

### Étape 2 — Déclarer ses réglages

Les réglages viennent des variables d'environnement, validées par un schéma Zod. Nommez-les avec un préfixe propre au fournisseur.

### Étape 3 — L'inscrire au catalogue

Dans `src/server/ai/catalog.ts`, ajoutez une entrée au tableau du port :

```ts
voice: [
  defineAdapter({ port: "voice", name: "mock", /* … */ }),
  defineAdapter({
    port: "voice",
    name: "mon-fournisseur",
    description: "Synthèse vocale de Mon Fournisseur.",
    simulated: false,
    config: z
      .object({ MON_FOURNISSEUR_URL: z.url(), MON_FOURNISSEUR_CLE: z.string().min(20) })
      .transform((e) => ({ baseUrl: e.MON_FOURNISSEUR_URL, apiKey: e.MON_FOURNISSEUR_CLE })),
    // timeoutMs: 120_000, // facultatif : remplace le délai par défaut du port
    create: (c) => createMonFournisseurVoice(c),
  }),
],
```

### Étape 4 — Le sélectionner

Dans `.env.local` :

```
VOICE_PROVIDER=mon-fournisseur
MON_FOURNISSEUR_URL=https://…
MON_FOURNISSEUR_CLE=…
```

Redémarrez, puis vérifiez la page **Moteurs IA**. Revenir à la démonstration : `VOICE_PROVIDER=mock`.

### Étape 5 — Passer les tests de contrat

```
npm run test:contract
```

Les tests de `tests/contract/` tournent sur **chaque adaptateur du catalogue dont les réglages sont présents** dans l'environnement ; les autres apparaissent comme ignorés. Un adaptateur réel n'est prêt que lorsqu'il les passe tous. Ces tests appellent vraiment le service : ils peuvent coûter des crédits, utilisez un compte de test.

## 4. Ce que le registre garantit, ce que l'adaptateur doit faire

Le registre (`guarded.ts`) s'applique à tous les adaptateurs. Il :

- coupe tout appel au délai maximal du port, **même si l'adaptateur ignore le signal** ;
- convertit toute erreur en `AiError` marquée du port et du fournisseur (une exception quelconque devient `unavailable`, réessayable) ;
- vérifie chaque résultat (schémas Zod, chronologies, GLB…) et lève `contract_violation` sinon ;
- découpe les gros volumes de textes à vectoriser selon `maxBatchSize` ;
- calcule les visèmes avec `LIPSYNC_PROVIDER` quand la synthèse n'en fournit pas ;
- relit la liste des expressions directement dans le GLB de l'avatar.

L'adaptateur, lui, doit :

1. **Respecter `options.signal`** : le passer à `fetch`, ou appeler `throwIfAborted(signal)` entre deux étapes. Un retrait de consentement annule les traitements en cours.
2. **Lever des `AiError` explicites** quand il sait ce qui se passe : `invalid_input` (demande refusée, inutile de réessayer), `unavailable` (panne passagère, quota), `unsupported` (fonction non proposée par ce fournisseur).
3. **Renseigner `info()`** : `provider` identique au nom du catalogue, `version` du modèle (elle est enregistrée avec chaque fichier produit), `simulated: false`.
4. **Ne rien conserver** : les fichiers reçus (`MediaFile`) sont des copies déchiffrées temporaires, supprimées par l'appelant ; l'audio d'un élève ne doit pas être gardé.

### Codes d'erreur

| Code                 | Signification                                    | Réessayé (P3) |
| -------------------- | ------------------------------------------------ | ------------- |
| `invalid_input`      | La demande est invalide pour ce modèle.          | non           |
| `contract_violation` | Le résultat ne respecte pas le contrat.          | non           |
| `unavailable`        | Service injoignable, erreur 5xx, quota.          | oui           |
| `timeout`            | Délai maximal dépassé.                           | oui           |
| `aborted`            | Annulé par l'application (consentement retiré…). | non           |
| `unsupported`        | Fonction non proposée par ce fournisseur.        | non           |
| `not_configured`     | Adaptateur inconnu ou réglage manquant.          | non           |

Dans le pipeline de génération, une erreur réessayable relance la tâche automatiquement : 3 essais au total, 15 s d'attente doublées à chaque fois (5 min au plus). Une autre erreur (ou une erreur inattendue après 3 essais) passe la tâche en échec, avec le message de l'`AiError` affiché à l'administrateur : écrivez-le en français, sans détail technique ni secret.

## 5. Interface par interface

### AvatarGenerator — `ports/avatar.ts`

Photos (visage + en pied) ou portrait de référence → avatar 3D. Le fichier rendu doit être :

- un **GLB** (glTF 2.0 binaire), textures **intégrées** (aucune URI externe) ;
- en T-pose, axe Y vers le haut, regard vers +Z, en mètres ;
- avec un squelette (`skin`) dont les os portent les **noms Mixamo** (`mixamorig:Hips`, `Spine`, `Head`, `LeftArm`… ; liste dans `MIXAMO_REQUIRED_BONES`, préfixe facultatif) ;
- avec les **67 morph targets** de `REQUIRED_MORPH_TARGETS`, nommés exactement : les 52 blendshapes ARKit (`eyeBlinkLeft`, `jawOpen`, `mouthSmileLeft`…) et les 15 visèmes `viseme_sil`, `viseme_PP`, `viseme_FF`, `viseme_TH`, `viseme_DD`, `viseme_kk`, `viseme_CH`, `viseme_SS`, `viseme_nn`, `viseme_RR`, `viseme_aa`, `viseme_E`, `viseme_I`, `viseme_O`, `viseme_U`, déclarés dans `mesh.extras.targetNames`.

Si votre outil produit un autre squelette ou d'autres noms d'expressions, la conversion (renommage, retargeting) fait partie de l'adaptateur. `warnings` sert à signaler à l'administrateur ce qu'il doit vérifier.

### VoiceCloner — `ports/voice.ts`

Échantillon de voix (30 s minimum) → identifiant de voix. `deleteVoice` est appelé au **retrait du consentement** : il doit supprimer la voix chez le fournisseur et réussir si elle n'existe déjà plus. Un échec est consigné au journal d'audit.

Une voix clonée n'est utilisable que par la synthèse du **même fournisseur** : mettez `VOICE_CLONER_PROVIDER` et `VOICE_PROVIDER` sur le même nom (le test de contrat le vérifie quand les deux existent).

### VoiceProvider — `ports/voice.ts`

Texte + prosodie → audio et timings (mots, phonèmes, visèmes) en millisecondes depuis le début de l'audio, ordonnés, sans chevauchement, dans la durée.

- Prosodie : `rate` (0,5 à 2), `pitch` (demi-tons, −12 à +12), `volume` (0,2 à 2), `emphasis_words` ; à traduire dans le format du service (SSML ou paramètres).
- Le service fournit des visèmes : `timingSource: "provider"`. Il n'en fournit pas : renvoyez `visemes: null`, le registre appelle l'aligneur.
- `listVoices(langue)` : voix prêtes à l'emploi. L'admin d'une figure historique les écoute (un échantillon synthétisé avec `synthesize`, puis filigrané) et en choisit une (P5) : la plateforme enregistre son `id` avec le nom et la version du fournisseur. Gardez des identifiants **stables** d'une version à l'autre : une voix qui disparaît de la liste est signalée à l'admin et remplacée par une voix générique pour les élèves.

Ce que la plateforme fait autour de la synthèse (P4, `src/server/tutor/speech.ts`), à ne pas refaire dans l'adaptateur :

- la voix d'un professeur n'est employée que si son `provider` est celui de `VOICE_PROVIDER` : après un changement de fournisseur, les élèves entendent la première voix de `listVoices` (« voix de synthèse générique ») tant que les voix n'ont pas été régénérées. Une voix clonée exige en plus un consentement actif couvrant la voix ;
- chaque segment de réponse est synthétisé dès qu'il est validé et envoyé dans le flux (`speech` : audio en base64, mots et visèmes) ; l'audio passe ensuite par `AUDIO_WATERMARK_PROVIDER` ;
- le navigateur joue l'audio avec Web Audio et cale l'animation sur `words` et `visemes` : leurs horaires doivent être ceux de l'audio rendu (silence initial compris), en millisecondes ;
- l'audio doit être décodable par les navigateurs (`decodeAudioData`) : WAV PCM, MP3, OGG/Opus ou AAC/MP4. Le WAV de `mock` contient des blocs supplémentaires (texte, filigrane) que les navigateurs ignorent.

Les durées des mots estimées depuis le texte (`estimateTimings`) sont dans `src/lib/ai/text-timing.ts`, partagé avec le moteur d'animation, qui s'en sert quand aucune voix n'est disponible.

### LipSyncAligner — `ports/voice.ts`

Audio + texte → visèmes, quand la synthèse n'en donne pas. `timingSource: "aligned"` si calculé depuis l'audio, `"estimated"` si depuis le texte seul (c'est le cas de `mock`). Correspondance des formes de bouche Rhubarb (`RHUBARB_TO_VISEME`) :

| Rhubarb | A    | B    | C   | D    | E   | F   | G    | H    | X     |
| ------- | ---- | ---- | --- | ---- | --- | --- | ---- | ---- | ----- |
| Visème  | `PP` | `kk` | `E` | `aa` | `O` | `U` | `FF` | `nn` | `sil` |

### SpeechToText — `ports/speech-to-text.ts`

Question orale → texte et timing de chaque mot. Les mots apparaissent dans le texte, dans l'ordre (la ponctuation peut différer). `hints` contient le vocabulaire de la matière, utile au modèle s'il accepte des indices.

L'audio reçu est celui du micro de l'élève, tel que le navigateur l'enregistre : le plus souvent WebM/Opus (Chrome, Edge, Firefox) ou MP4/AAC (Safari), 60 s au plus. La plateforme a déjà vérifié le format et la durée ; l'adaptateur convertit si son service l'exige. Le fichier est supprimé juste après l'appel, réussi ou non : un fournisseur qui le conserve doit être configuré pour ne pas le faire. Une erreur de l'adaptateur est montrée à l'élève comme « transcription indisponible » ; le texte transcrit est toujours relu par l'élève avant l'envoi.

### MannerExtractor — `ports/manners.ts`

Vidéo de cours et/ou voix → `MannerProfile` (`src/lib/ai/manner-profile.ts`, bornes comprises) ; ou, pour une figure historique, biographie → profil (`generateFromDescription`). La biographie reçue contient la présentation **et les sources biographiques** saisies par l'admin (P5) ; les citations attestées y sont entre « », de bons candidats pour `verbal.catchphrases`. Elle n'est appelée que si l'admin choisit de faire générer les manières ; sinon il les rédige lui-même. `confidence` (0 à 1 par section) indique la part fondée sur des observations plutôt que sur des valeurs par défaut. Le profil est un brouillon relu par un administrateur.

### TutorLLM — `ports/tutor.ts`

Le prompt n'est **pas** écrit par l'adaptateur : `system` est produit par le gabarit versionné de la plateforme (`promptVersion`), identique quel que soit le fournisseur. L'adaptateur envoie `system`, `history` et `question` à son modèle, demande une sortie conforme à `responseSchema` (JSON Schema d'un segment) et émet :

1. des événements `{ type: "segment", index, segment }` avec `index` = 0, 1, 2… dès qu'un segment est complet ;
2. au plus `maxSegments` segments ;
3. puis exactement un `{ type: "done", check_understanding, global_emotion, usage? }`.

Les `citations` ne peuvent viser que les extraits de `context.excerpts` (sinon `contract_violation`). Si l'appelant s'arrête ou annule, le registre appelle `return()` sur l'itérateur : fermez alors la connexion en cours (un générateur `async function*` avec `try/finally` le fait naturellement). Le format complet de la réponse est `tutorResponseSchema` (`src/lib/ai/tutor-response.ts`) ; `tutorResponseJsonSchema()` le donne au format JSON Schema.

Ce que la plateforme fait autour de l'adaptateur (P3), à ne pas refaire dans l'adaptateur :

- le gabarit du prompt est `src/server/tutor/prompt.ts` ; toute modification change `PROMPT_VERSION`, enregistrée avec chaque réponse ;
- chaque segment reçu est **plafonné** par le profil de manières du professeur (`src/server/tutor/clamp.ts` : débit, hauteur, volume, gestes, expressions favorites, émotions) puis passé au garde-fou avant d'être envoyé à l'élève. Le modèle peut donc proposer librement : une valeur hors plage est corrigée et la correction est notée, pas rejetée ;
- `start_word` et `emphasis_words` doivent être des mots du `text` du segment, sinon ils sont corrigés ;
- `modern_note` (600 caractères au plus) n'est permis qu'aux figures historiques (`context.teacher.kind === "HISTORICAL"`) : sur le segment dont le contenu est dépassé, ou pour donner la réponse actuelle à une notion postérieure à la mort du personnage. Pour un professeur réel, il est retiré et la correction est notée. `context.teacher` donne aussi `era`, `birthYear` et `deathYear` (années signées : -495 pour 495 av. J.-C.) ; la présentation et les sources sont déjà dans `system`.

### EmbeddingProvider — `ports/knowledge.ts`

Textes → vecteurs de dimension constante (`info().dimensions`), finis, déterministes ; `purpose` distingue requête et document pour les modèles qui les traitent différemment. **Changer de fournisseur ou de modèle change l'espace des vecteurs** : les supports de cours devront être réindexés (le modèle est enregistré avec les vecteurs, P3).

### ContentGuard — `ports/safety.ts`

Appelé sur la question de l'élève (avant le LLM) et sur la réponse (avant qu'elle soit prononcée au nom du professeur). Verdict `allow`, `redirect` (répondre `safeReply` à la place : vie privée, opinions, détresse) ou `block`. `safeReply` est obligatoire hors `allow` ; pour la détresse, il oriente vers un adulte de confiance et le 3114. Les cas nets de `tests/contract/safety.contract.test.ts` doivent être reconnus quel que soit l'adaptateur (règles ou modèle de modération).

### AudioWatermarker — `ports/safety.ts`

Marque chaque voix synthétisée comme produite par une IA, sans changer le format ni la durée. `info().mimeTypes` liste les formats pris en charge ; pour un autre format, renvoyer `applied: false` plutôt qu'une erreur. L'adaptateur `mock` n'écrit la mention que dans les métadonnées du fichier (facile à retirer) : un adaptateur réel doit insérer un filigrane inaudible et robuste.

## 6. Confidentialité et secrets

- Clés et adresses : uniquement dans `.env.local` (ignoré par git) ou le gestionnaire de secrets de l'hébergeur. Jamais dans le code, les tests ou les journaux.
- Les messages d'erreur de configuration citent le nom des variables, jamais leur valeur.
- Photos, voix et vidéos sont des données biométriques : n'envoyez que le strict nécessaire, vérifiez chez le fournisseur la durée de conservation, la non-réutilisation pour l'entraînement, le lieu de traitement et la possibilité de suppression, et formalisez-le (contrat de sous-traitance).
- L'identifiant du consentement (`consentId`) accompagne la demande de clonage pour la traçabilité côté fournisseur.

## 7. Tester sans fournisseur

Pour éprouver l'application avec un comportement particulier (lenteur, panne, réponse invalide), enregistrez un adaptateur de test, comme dans `tests/unit/ai-registry.test.ts` :

```ts
registerAdapter(
  defineAdapter({
    port: "guard",
    name: "lent",
    description: "Garde-fou de test qui ne répond jamais",
    simulated: false,
    config: z.object({}),
    timeoutMs: 50,
    create: () => monAdaptateurDeTest,
  }),
);
process.env.CONTENT_GUARD_PROVIDER = "lent";
resetAi();
```

Les tests de bout en bout (`npm run test:e2e`) imposent les adaptateurs de démonstration : ils vérifient l'application, pas votre modèle. Pour essayer un modèle branché dans l'interface, sélectionnez-le dans `.env.local`, lancez le serveur et le worker, puis créez un avatar depuis l'administration (ou, sur une base vide, lancez `npm run seed`, qui génère alors les avatars de démonstration avec lui ; ses fichiers sont factices : une photo unie, une tonalité à la place d'une voix) et posez-lui une question en classe. Les formats attendus (`MannerProfile`, réponse du tuteur) sont décrits, avec un exemple complet, dans le README.
