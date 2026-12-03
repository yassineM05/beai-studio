import type { Emotion, TutorSegmentInput } from "../../../../lib/ai/tutor-response.ts";

// Pre-written answers for the demonstration TutorLLM. Together they use every
// gesture family, emotion, gaze, head move and board action, so the animation
// engine (P4) can be exercised without a model. `{tu|vous}` picks the form of
// address of the teacher's MannerProfile.

export type Script = {
  id: string;
  /** Matched against the question, folded to lower case without accents. */
  keywords: RegExp;
  segments: TutorSegmentInput[];
  modernNote?: string;
  check: string;
  emotion: Emotion;
  /** Year this knowledge appeared: a historical figure who died before cannot know it. */
  since?: number;
  /** What it is called, for « de mon temps, on ne connaissait pas … ». */
  topic?: string;
  /** What we know today, given in `modern_note` to a figure who cannot know it. */
  modernSummary?: string;
};

const p = (rate = 1, pitch = 0, volume = 1, emphasis_words: string[] = []) => ({
  rate,
  pitch,
  volume,
  emphasis_words,
});

export const SCRIPTS: Script[] = [
  {
    id: "pythagore",
    keywords: /pythagor|hypotenuse|triangle rectangle/,
    emotion: "enthusiastic",
    check: "{Peux-tu|Pouvez-vous} me dire quelle est l'hypoténuse d'un triangle de côtés 6 et 8 ?",
    modernNote:
      "Aujourd'hui, on sait que cette relation était déjà utilisée à Babylone, plus de mille ans avant Pythagore.",
    segments: [
      {
        text: "Excellente question ! Le théorème de Pythagore relie les trois côtés d'un triangle rectangle.",
        prosody: p(1, 1, 1.1, ["Pythagore", "rectangle"]),
        pause_after_ms: 300,
        emotion: "enthusiastic",
        face: { expression: "smile", eyebrows: "raised", blink_rate_modifier: 1 },
        gaze: "student",
        head: "nod",
        gesture: {
          type: "metaphoric",
          description: "ouvre les deux mains vers l'élève",
          hand: "both",
          amplitude: 0.5,
          start_word: "relie",
        },
        board_action: null,
      },
      {
        text: "{Regarde|Regardez} ce triangle : le plus grand côté, en face de l'angle droit, s'appelle l'hypoténuse.",
        prosody: p(0.95, 0, 1, ["hypoténuse"]),
        pause_after_ms: 400,
        emotion: "thoughtful",
        face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 0.8 },
        gaze: "board",
        head: "tilt_left",
        gesture: {
          type: "deictic",
          description: "pointe l'hypoténuse au tableau",
          hand: "dominant",
          amplitude: 0.7,
          start_word: "triangle",
        },
        board_action: {
          type: "draw",
          content: "triangle rectangle ABC, angle droit en C",
          format: "shape",
        },
      },
      {
        text: "Le carré de l'hypoténuse est égal à la somme des carrés des deux autres côtés.",
        prosody: p(0.85, -1, 1.1, ["carré", "somme"]),
        pause_after_ms: 500,
        emotion: "serious",
        face: { expression: "serious", eyebrows: "neutral", blink_rate_modifier: 0.7 },
        gaze: "board",
        head: "still",
        gesture: {
          type: "rhythmic",
          description: "petits battements de la main sur chaque terme",
          hand: "dominant",
          amplitude: 0.35,
          start_word: "égal",
        },
        board_action: { type: "write", content: "AB^2 = AC^2 + BC^2", format: "latex" },
      },
      {
        text: "Par exemple, avec des côtés de 3 et 4, on trouve 9 plus 16, soit 25 : l'hypoténuse mesure 5.",
        prosody: p(1, 0, 1, ["25", "5"]),
        pause_after_ms: 350,
        emotion: "joyful",
        face: { expression: "broad_smile", eyebrows: "raised", blink_rate_modifier: 1.2 },
        gaze: "student",
        head: "nod",
        gesture: {
          type: "iconic",
          description: "dessine un carré dans l'air",
          hand: "both",
          amplitude: 0.6,
          start_word: "trouve",
        },
        board_action: { type: "highlight", content: "3^2 + 4^2 = 5^2", format: "latex" },
      },
    ],
  },
  {
    id: "ohm",
    keywords: /\bohm\b|tension|intensite|resistance|courant electrique/,
    emotion: "encouraging",
    since: 1827,
    topic: "l'électricité et la loi d'Ohm",
    modernSummary:
      "La loi d'Ohm, énoncée en 1827, relie la tension U aux bornes d'un conducteur, sa résistance R et l'intensité I du courant : U = R × I.",
    check: "Si la résistance double et que la tension reste la même, que devient l'intensité ?",
    segments: [
      {
        text: "Bonne question ! La loi d'Ohm dit que la tension est égale à la résistance multipliée par l'intensité.",
        prosody: p(1, 0, 1, ["Ohm", "tension"]),
        pause_after_ms: 300,
        emotion: "encouraging",
        face: { expression: "smile", eyebrows: "neutral", blink_rate_modifier: 1 },
        gaze: "student",
        head: "nod",
        gesture: null,
        board_action: { type: "write", content: "U = R \\times I", format: "latex" },
      },
      {
        text: "{Imagine|Imaginez} de l'eau dans un tuyau : la tension, c'est la pression, et la résistance, c'est un tuyau plus étroit.",
        prosody: p(0.95, 1, 1, ["pression", "étroit"]),
        pause_after_ms: 450,
        emotion: "curious",
        face: { expression: "thinking", eyebrows: "inner_up", blink_rate_modifier: 0.9 },
        gaze: "thinking_up",
        head: "tilt_right",
        gesture: {
          type: "iconic",
          description: "mime un tuyau qui se resserre",
          hand: "both",
          amplitude: 0.55,
          start_word: "tuyau",
        },
        board_action: null,
      },
      {
        text: "Plus le tuyau est étroit, moins il passe d'eau : à tension égale, plus la résistance est grande, plus le courant est faible.",
        prosody: p(0.9, 0, 1.05, ["faible"]),
        pause_after_ms: 400,
        emotion: "thoughtful",
        face: { expression: "neutral", eyebrows: "furrowed", blink_rate_modifier: 0.8 },
        gaze: "student",
        head: "shake",
        gesture: {
          type: "metaphoric",
          description: "rapproche les mains pour montrer le passage qui se réduit",
          hand: "both",
          amplitude: 0.4,
          start_word: "moins",
        },
        board_action: { type: "write", content: "I = U / R", format: "latex" },
      },
    ],
  },
  {
    id: "photosynthese",
    keywords: /photosynthese|chlorophylle|plante|vegetal/,
    emotion: "curious",
    since: 1779,
    topic: "la façon dont les plantes se nourrissent de lumière",
    modernSummary:
      "Grâce à la lumière captée par la chlorophylle, les plantes fabriquent des sucres à partir d'eau et de dioxyde de carbone, et rejettent de l'oxygène : c'est la photosynthèse, comprise à partir de la fin du XVIIIe siècle.",
    check: "D'où vient l'oxygène rejeté par la plante ?",
    segments: [
      {
        text: "Les plantes fabriquent leur propre nourriture grâce à la lumière : c'est la photosynthèse.",
        prosody: p(1, 1, 1, ["lumière", "photosynthèse"]),
        pause_after_ms: 300,
        emotion: "curious",
        face: { expression: "smile", eyebrows: "raised", blink_rate_modifier: 1 },
        gaze: "student",
        head: "tilt_left",
        gesture: {
          type: "iconic",
          description: "dessine le soleil d'un geste circulaire",
          hand: "dominant",
          amplitude: 0.6,
          start_word: "lumière",
        },
        board_action: null,
      },
      {
        text: "Avec l'eau et le dioxyde de carbone, la feuille produit du sucre et rejette de l'oxygène.",
        prosody: p(0.9, 0, 1, ["sucre", "oxygène"]),
        pause_after_ms: 450,
        emotion: "serious",
        face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 0.8 },
        gaze: "board",
        head: "still",
        gesture: {
          type: "deictic",
          description: "montre chaque élément de l'équation",
          hand: "dominant",
          amplitude: 0.5,
          start_word: "feuille",
        },
        board_action: {
          type: "write",
          content: "6CO_2 + 6H_2O \\rightarrow C_6H_{12}O_6 + 6O_2",
          format: "latex",
        },
      },
      {
        text: "C'est le pigment vert, la chlorophylle, qui capte l'énergie de la lumière.",
        prosody: p(1, 0, 1, ["chlorophylle"]),
        pause_after_ms: 300,
        emotion: "amused",
        face: { expression: "playful", eyebrows: "one_raised", blink_rate_modifier: 1.1 },
        gaze: "student",
        head: "nod",
        gesture: {
          type: "rhythmic",
          description: "battement léger",
          hand: "dominant",
          amplitude: 0.3,
          start_word: "chlorophylle",
        },
        board_action: { type: "highlight", content: "chlorophylle", format: "text" },
      },
    ],
  },
  {
    id: "general",
    keywords: /.*/,
    emotion: "encouraging",
    check: "{Peux-tu|Pouvez-vous} reformuler la méthode avec {tes|vos} propres mots ?",
    modernNote:
      "Depuis mon époque, les connaissances ont beaucoup progressé : vérifiez toujours avec un manuel actuel.",
    segments: [
      {
        text: "Très bonne question, prenons-la calmement, étape par étape.",
        prosody: p(0.95, 0, 1, ["étape"]),
        pause_after_ms: 350,
        emotion: "encouraging",
        face: { expression: "smile", eyebrows: "neutral", blink_rate_modifier: 1 },
        gaze: "student",
        head: "nod",
        gesture: {
          type: "metaphoric",
          description: "pose une main ouverte, comme pour poser les bases",
          hand: "dominant",
          amplitude: 0.4,
          start_word: "prenons-la",
        },
        board_action: { type: "clear", content: "", format: "text" },
      },
      {
        text: "D'abord, qu'est-ce qu'on cherche exactement ? Écrivons-le au tableau.",
        prosody: p(1, 2, 1, ["cherche"]),
        pause_after_ms: 600,
        emotion: "curious",
        face: { expression: "thinking", eyebrows: "raised", blink_rate_modifier: 0.7 },
        gaze: "thinking_side",
        head: "tilt_right",
        gesture: {
          type: "deictic",
          description: "désigne le tableau",
          hand: "dominant",
          amplitude: 0.6,
          start_word: "Écrivons-le",
        },
        board_action: { type: "write", content: "1. Ce que l'on cherche", format: "text" },
      },
      {
        text: "Ensuite, on rassemble ce que l'on sait déjà, puis on choisit la bonne méthode.",
        prosody: p(1, 0, 1, ["méthode"]),
        pause_after_ms: 400,
        emotion: "thoughtful",
        face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 1 },
        gaze: "board",
        head: "still",
        gesture: {
          type: "rhythmic",
          description: "compte les étapes sur les doigts",
          hand: "dominant",
          amplitude: 0.35,
          start_word: "rassemble",
        },
        board_action: {
          type: "write",
          content: "2. Ce que l'on sait\n3. La méthode",
          format: "text",
        },
      },
      {
        text: "Attention, ne {te|vous} précipite{|z} pas : une erreur fréquente est d'oublier les unités !",
        prosody: p(0.9, -1, 1.15, ["unités"]),
        pause_after_ms: 400,
        emotion: "concerned",
        face: { expression: "concerned", eyebrows: "furrowed", blink_rate_modifier: 1.3 },
        gaze: "student",
        head: "shake",
        gesture: {
          type: "metaphoric",
          description: "lève l'index en signe d'avertissement",
          hand: "dominant",
          amplitude: 0.45,
          start_word: "Attention",
        },
        board_action: { type: "point", content: "unités", format: "text" },
      },
    ],
  },
];

/** Resolves `{tu form|vous form}` alternatives. */
export function addressed(text: string, address: "tu" | "vous"): string {
  return text.replace(/\{([^{}|]*)\|([^{}]*)\}/g, (_m, tu: string, vous: string) =>
    address === "tu" ? tu : vous,
  );
}

export function pickScript(foldedQuestion: string): Script {
  return (
    SCRIPTS.find((s) => s.id !== "general" && s.keywords.test(foldedQuestion)) ??
    SCRIPTS[SCRIPTS.length - 1]
  );
}
