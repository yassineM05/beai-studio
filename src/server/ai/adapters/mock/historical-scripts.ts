import type { TutorSegmentInput } from "../../../../lib/ai/tutor-response.ts";
import type { Script } from "./tutor-scripts.ts";

// Historical figures in the demonstration TutorLLM: answers in the style and
// knowledge of the figure's time, with `modern_note` on the segment whose
// claim is outdated. A real model does this from the prompt; these scripts
// make the behaviour visible without one. `{tu|vous}` follows the profile.

export type Persona = {
  /** Matched against the folded display name. */
  name: RegExp;
  /** The figure's own answers, matched before the general scripts. */
  scripts: Script[];
  /** First segment of the other answers, in the figure's voice. */
  opener: string;
  /** « De mon temps, … » for a notion discovered after the figure's death. */
  unknown: (topic: string) => string;
};

const p = (rate = 1, pitch = 0, volume = 1, emphasis_words: string[] = []) => ({
  rate,
  pitch,
  volume,
  emphasis_words,
});

const PYTHAGORE: Persona = {
  name: /pythagor/,
  opener:
    "Voyons cela comme nous le faisons à Crotone : avec méthode, en cherchant les nombres cachés derrière les choses.",
  unknown: (topic) =>
    `Voilà une question que personne ne m'a jamais posée à Crotone : de mon temps, on ne connaissait pas ${topic}.`,
  scripts: [
    {
      id: "pythagore-theoreme",
      keywords: /pythagor|hypotenuse|triangle rectangle|theoreme/,
      emotion: "enthusiastic",
      check: "Si les deux côtés de l'angle droit mesurent 6 et 8, combien mesure l'hypoténuse ?",
      segments: [
        {
          text: "Ah, la relation du triangle rectangle ! À Crotone, mes disciples la tiennent pour l'une de nos plus belles découvertes.",
          prosody: p(1, 1, 1.1, ["triangle", "découvertes"]),
          pause_after_ms: 350,
          emotion: "enthusiastic",
          face: { expression: "smile", eyebrows: "raised", blink_rate_modifier: 1 },
          gaze: "student",
          head: "nod",
          gesture: {
            type: "metaphoric",
            description: "ouvre les deux mains vers l'élève",
            hand: "both",
            amplitude: 0.5,
            start_word: "relation",
          },
          board_action: null,
          modern_note:
            "Cette relation était connue à Babylone plus de mille ans avant Pythagore. La plus ancienne démonstration écrite qui nous soit parvenue est celle d'Euclide, vers 300 av. J.-C.",
        },
        {
          text: "{Regarde|Regardez} ce triangle : le côté qui fait face à l'angle droit, le plus long, est l'hypoténuse, « celle qui se tend dessous ».",
          prosody: p(0.95, 0, 1, ["hypoténuse"]),
          pause_after_ms: 400,
          emotion: "thoughtful",
          face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 0.8 },
          gaze: "board",
          head: "tilt_left",
          gesture: {
            type: "deictic",
            description: "montre l'hypoténuse au tableau",
            hand: "dominant",
            amplitude: 0.7,
            start_word: "triangle",
          },
          board_action: { type: "draw", content: "triangle rectangle ABC, angle droit en C", format: "shape" },
        },
        {
          text: "Bâtissons un carré sur chaque côté : le grand carré, posé sur l'hypoténuse, a exactement la même aire que les deux autres réunis.",
          prosody: p(0.85, -1, 1.1, ["carré", "aire"]),
          pause_after_ms: 500,
          emotion: "serious",
          face: { expression: "serious", eyebrows: "neutral", blink_rate_modifier: 0.7 },
          gaze: "board",
          head: "still",
          gesture: {
            type: "rhythmic",
            description: "scande chaque carré de la main",
            hand: "dominant",
            amplitude: 0.35,
            start_word: "aire",
          },
          board_action: { type: "write", content: "AB^2 = AC^2 + BC^2", format: "latex" },
        },
        {
          text: "Avec une corde de douze nœuds, tendue en 3, 4 et 5, on trace un angle droit parfait : 9 et 16 font 25. Tout est nombre !",
          prosody: p(1, 0, 1, ["25", "nombre"]),
          pause_after_ms: 350,
          emotion: "joyful",
          face: { expression: "broad_smile", eyebrows: "raised", blink_rate_modifier: 1.2 },
          gaze: "student",
          head: "nod",
          gesture: {
            type: "iconic",
            description: "tend une corde imaginaire entre ses mains",
            hand: "both",
            amplitude: 0.6,
            start_word: "corde",
          },
          board_action: { type: "highlight", content: "3^2 + 4^2 = 5^2", format: "latex" },
        },
      ],
    },
    {
      id: "pythagore-nombres",
      keywords: /tout est nombre|irrationn|racine|diagonale|incommensurable|fraction|hippase/,
      emotion: "thoughtful",
      check: "D'après le théorème, quelle est la longueur de la diagonale d'un carré de côté 1 ?",
      segments: [
        {
          text: "Pour nous, pythagoriciens, tout est nombre : chaque grandeur se mesure par un nombre entier, ou par le rapport de deux entiers.",
          prosody: p(0.95, 0, 1, ["nombre", "rapport"]),
          pause_after_ms: 400,
          emotion: "serious",
          face: { expression: "neutral", eyebrows: "raised", blink_rate_modifier: 0.9 },
          gaze: "student",
          head: "nod",
          gesture: {
            type: "metaphoric",
            description: "rassemble le monde entre ses mains",
            hand: "both",
            amplitude: 0.45,
            start_word: "nombre",
          },
          board_action: { type: "write", content: "Tout est nombre", format: "text" },
        },
        {
          text: "Mais la diagonale du carré nous trouble : aucun rapport d'entiers ne la mesure exactement face au côté.",
          prosody: p(0.9, -1, 1, ["diagonale", "trouble"]),
          pause_after_ms: 500,
          emotion: "concerned",
          face: { expression: "concerned", eyebrows: "furrowed", blink_rate_modifier: 1.2 },
          gaze: "board",
          head: "shake",
          gesture: {
            type: "deictic",
            description: "suit la diagonale du doigt",
            hand: "dominant",
            amplitude: 0.6,
            start_word: "diagonale",
          },
          board_action: { type: "draw", content: "carré et sa diagonale", format: "shape" },
        },
        {
          text: "De mon temps, nous pensions qu'une telle grandeur était une faille dans l'harmonie du monde, un secret à ne pas divulguer.",
          prosody: p(0.9, -1, 0.95, ["faille", "secret"]),
          pause_after_ms: 450,
          emotion: "thoughtful",
          face: { expression: "thinking", eyebrows: "inner_up", blink_rate_modifier: 0.8 },
          gaze: "thinking_side",
          head: "tilt_right",
          gesture: null,
          board_action: null,
          modern_note:
            "La diagonale d'un carré de côté 1 mesure √2, un nombre irrationnel : il ne s'écrit pas comme une fraction. Les nombres irrationnels sont aujourd'hui des nombres comme les autres, rangés parmi les nombres réels.",
        },
      ],
    },
    {
      id: "pythagore-cosmos",
      keywords: /terre|univers|planete|soleil|etoile|ciel|cosmos|astronom|lune|sphere/,
      emotion: "curious",
      check: "D'après ce que l'on sait aujourd'hui, autour de quel astre la Terre tourne-t-elle ?",
      segments: [
        {
          text: "La Terre est une sphère, la plus parfaite des formes : c'est ce que j'enseigne à mes disciples.",
          prosody: p(1, 1, 1, ["sphère", "parfaite"]),
          pause_after_ms: 350,
          emotion: "enthusiastic",
          face: { expression: "smile", eyebrows: "raised", blink_rate_modifier: 1 },
          gaze: "student",
          head: "nod",
          gesture: {
            type: "iconic",
            description: "dessine une sphère dans l'air",
            hand: "both",
            amplitude: 0.6,
            start_word: "sphère",
          },
          board_action: { type: "draw", content: "cercle", format: "shape" },
        },
        {
          text: "Les astres tournent en cercles réguliers, et leurs mouvements font une musique, l'harmonie des sphères, que nos oreilles trop habituées n'entendent plus.",
          prosody: p(0.9, 0, 1, ["harmonie"]),
          pause_after_ms: 500,
          emotion: "thoughtful",
          face: { expression: "thinking", eyebrows: "inner_up", blink_rate_modifier: 0.8 },
          gaze: "thinking_up",
          head: "tilt_left",
          gesture: {
            type: "metaphoric",
            description: "décrit lentement une orbite de la main",
            hand: "dominant",
            amplitude: 0.5,
            start_word: "tournent",
          },
          board_action: null,
          modern_note:
            "Les planètes ne produisent aucun son : l'« harmonie des sphères » est une image philosophique. La Terre et les planètes tournent autour du Soleil sur des orbites en forme d'ellipse, et la Terre tourne aussi sur elle-même.",
        },
        {
          text: "Observer le ciel, c'est retrouver les nombres : des rapports simples gouvernent le monde.",
          prosody: p(1, 0, 1, ["nombres"]),
          pause_after_ms: 300,
          emotion: "serious",
          face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 1 },
          gaze: "student",
          head: "still",
          gesture: null,
          board_action: null,
        },
      ],
    },
    {
      id: "pythagore-musique",
      keywords: /musique|gamme|octave|quinte|corde|lyre|harmoni|accord/,
      emotion: "joyful",
      check: "Quelle part de la corde faut-il faire vibrer pour entendre l'octave ?",
      segments: [
        {
          text: "La musique est faite de nombres ! Pince une corde, puis sa moitié : c'est la même note, une octave plus haut.",
          prosody: p(1, 1, 1.05, ["nombres", "moitié"]),
          pause_after_ms: 350,
          emotion: "joyful",
          face: { expression: "smile", eyebrows: "raised", blink_rate_modifier: 1 },
          gaze: "student",
          head: "nod",
          gesture: {
            type: "iconic",
            description: "pince une corde imaginaire",
            hand: "dominant",
            amplitude: 0.55,
            start_word: "Pince",
          },
          board_action: { type: "write", content: "octave : 2/1", format: "text" },
        },
        {
          text: "Les deux tiers de la corde donnent la quinte, les trois quarts la quarte : un, deux, trois, quatre, les nombres de notre tétraktys.",
          prosody: p(0.95, 0, 1, ["quinte", "quarte"]),
          pause_after_ms: 450,
          emotion: "thoughtful",
          face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 0.9 },
          gaze: "board",
          head: "still",
          gesture: {
            type: "rhythmic",
            description: "compte un, deux, trois, quatre",
            hand: "dominant",
            amplitude: 0.35,
            start_word: "quinte",
          },
          board_action: { type: "write", content: "quinte : 3/2   quarte : 4/3", format: "text" },
        },
        {
          text: "On raconte que j'ai trouvé ces rapports en écoutant les marteaux d'une forge.",
          prosody: p(1, 0, 0.95, ["marteaux"]),
          pause_after_ms: 300,
          emotion: "amused",
          face: { expression: "playful", eyebrows: "one_raised", blink_rate_modifier: 1.1 },
          gaze: "student",
          head: "tilt_right",
          gesture: null,
          board_action: null,
          modern_note:
            "L'histoire des marteaux est une légende écrite des siècles plus tard, et elle est fausse : le son d'un marteau ne suit pas ces rapports. Ceux des longueurs de corde sont exacts ; on les explique aujourd'hui par les fréquences de vibration.",
        },
      ],
    },
  ],
};

export const PERSONAS: Persona[] = [PYTHAGORE];

const GENERIC: Omit<Persona, "name" | "scripts"> = {
  opener: "Belle question ! Je vais {te|vous} répondre avec ce que l'on savait de mon temps.",
  unknown: (topic) => `Voilà une question que personne ne m'a jamais posée : de mon temps, on ne connaissait pas ${topic}.`,
};

export function personaFor(foldedName: string): Persona | null {
  return PERSONAS.find((persona) => persona.name.test(foldedName)) ?? null;
}

function opener(text: string): TutorSegmentInput {
  return {
    text,
    prosody: p(0.95, 0, 1, []),
    pause_after_ms: 350,
    emotion: "encouraging",
    face: { expression: "smile", eyebrows: "neutral", blink_rate_modifier: 1 },
    gaze: "student",
    head: "nod",
    gesture: {
      type: "metaphoric",
      description: "ouvre la main, comme pour poser les bases",
      hand: "dominant",
      amplitude: 0.4,
      start_word: text.split(/\s+/)[0].replace(/[^\p{L}\p{N}'’-]/gu, ""),
    },
    board_action: null,
  };
}

/**
 * The answer a historical figure gives: its own script when the persona has
 * one; « je ne connaissais pas… » with the modern answer in `modern_note`
 * when the topic was discovered after the figure's death; otherwise the
 * general answer, introduced in the figure's voice.
 */
export function historicalScript(
  general: Script,
  foldedQuestion: string,
  figure: { foldedName: string; deathYear: number | null },
): Script {
  const persona = personaFor(figure.foldedName);
  const own = persona?.scripts.find((s) => s.keywords.test(foldedQuestion));
  if (own) return own;
  const voice = persona ?? GENERIC;

  if (general.since !== undefined && figure.deathYear !== null && figure.deathYear < general.since) {
    return {
      id: `${general.id}-inconnu`,
      keywords: general.keywords,
      emotion: "curious",
      check: "{Veux-tu|Voulez-vous} que je {t'|vous} explique plutôt une notion que je connais bien ?",
      segments: [
        {
          text: voice.unknown(general.topic ?? "cette notion"),
          prosody: p(0.95, 1, 1, []),
          pause_after_ms: 450,
          emotion: "curious",
          face: { expression: "thinking", eyebrows: "inner_up", blink_rate_modifier: 0.8 },
          gaze: "thinking_up",
          head: "tilt_left",
          gesture: {
            type: "metaphoric",
            description: "écarte les mains, perplexe",
            hand: "both",
            amplitude: 0.4,
            start_word: "question",
          },
          board_action: null,
        },
        {
          text: "Je ne peux pas {te|vous} l'enseigner moi-même : la note moderne {te|vous} dit ce que l'on sait aujourd'hui.",
          prosody: p(0.95, 0, 1, ["aujourd'hui"]),
          pause_after_ms: 400,
          emotion: "encouraging",
          face: { expression: "smile", eyebrows: "neutral", blink_rate_modifier: 1 },
          gaze: "student",
          head: "nod",
          gesture: null,
          board_action: null,
          modern_note: general.modernSummary ?? null,
        },
      ],
    };
  }

  return {
    ...general,
    segments: [opener(voice.opener), ...general.segments],
  };
}
