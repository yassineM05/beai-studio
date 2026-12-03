import type { TutorSegment } from "../ai/tutor-response.ts";

// The virtual board behind the avatar, as plain state: the answer's
// board_action entries are applied in time; the renderer draws the snapshot.

type BoardAction = NonNullable<TutorSegment["board_action"]>;

export const SHAPES = ["triangle", "right_triangle", "circle", "square", "rectangle", "arrow", "axes", "line"] as const;
export type Shape = (typeof SHAPES)[number];

export type BoardItem = {
  id: number;
  kind: "text" | "formula" | "shape";
  /** Text as written on the board (LaTeX already turned into symbols). */
  text: string;
  shape: Shape | null;
  /** When it starts being written, ms on the director's clock. */
  at: number;
  /** How long writing it takes. */
  writeMs: number;
  /** Time of the last highlight or pointing, or null. */
  highlightAt: number | null;
};

export type BoardState = { items: BoardItem[]; nextId: number; version: number };

export const MAX_BOARD_ITEMS = 6;

export const emptyBoard = (): BoardState => ({ items: [], nextId: 1, version: 0 });

const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ", x: "ˣ", y: "ʸ",
};
const SUBSCRIPT: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", a: "ₐ", e: "ₑ", o: "ₒ", x: "ₓ", i: "ᵢ", n: "ₙ", m: "ₘ", k: "ₖ", t: "ₜ",
};
const SYMBOLS: Record<string, string> = {
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠",
  approx: "≈", equiv: "≡", infty: "∞", to: "→", rightarrow: "→", Rightarrow: "⇒", leftarrow: "←",
  Leftrightarrow: "⇔", iff: "⇔", in: "∈", notin: "∉", subset: "⊂", cup: "∪", cap: "∩", forall: "∀", exists: "∃",
  partial: "∂", nabla: "∇", sum: "Σ", prod: "Π", int: "∫", circ: "°", degree: "°", angle: "∠", perp: "⊥",
  parallel: "∥", ldots: "…", dots: "…", cdots: "⋯", quad: "  ", qquad: "    ",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", theta: "θ", lambda: "λ", mu: "μ",
  pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", omega: "ω", Delta: "Δ", Gamma: "Γ",
  Theta: "Θ", Lambda: "Λ", Sigma: "Σ", Phi: "Φ", Omega: "Ω",
};

/** Reads one LaTeX argument: {…} or a single character. */
function argument(src: string, i: number): [string, number] {
  while (src[i] === " ") i++;
  if (src[i] !== "{") return [src[i] ?? "", i + 1];
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}" && --depth === 0) return [src.slice(i + 1, j), j + 1];
  }
  return [src.slice(i + 1), src.length];
}

function script(text: string, table: Record<string, string>, mark: string): string {
  const chars = [...text];
  return chars.every((c) => table[c]) ? chars.map((c) => table[c]).join("") : `${mark}(${text})`;
}

/** Common LaTeX → readable Unicode text, good enough for a board. */
export function latexToText(latex: string): string {
  const src = latex.trim().replace(/^\$+|\$+$/g, "").replace(/^\\\[|\\\]$/g, "");
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
      const name = m?.[1] ?? "";
      i += 1 + name.length;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const [num, a] = argument(src, i);
        const [den, b] = argument(src, a);
        i = b;
        const wrap = (s: string) => (/^[\p{L}\p{N}.]+$/u.test(s) ? s : `(${s})`);
        out += `${wrap(latexToText(num))}/${wrap(latexToText(den))}`;
      } else if (name === "sqrt") {
        const [body, a] = argument(src, i);
        i = a;
        const inner = latexToText(body);
        out += /^[\p{L}\p{N}]+$/u.test(inner) ? `√${inner}` : `√(${inner})`;
      } else if (name === "vec" || name === "overrightarrow") {
        const [body, a] = argument(src, i);
        i = a;
        out += `${latexToText(body)}⃗`;
      } else if (["text", "mathrm", "mathbf", "mathit", "operatorname", "textbf", "mathbb"].includes(name)) {
        const [body, a] = argument(src, i);
        i = a;
        out += name === "mathbb" ? ({ R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ" }[body] ?? body) : latexToText(body);
      } else if (name === "left" || name === "right" || name === "displaystyle" || name === "limits") {
        // sizing only
      } else if (name === "," || name === ";" || name === " " || name === "!") {
        out += name === "!" ? "" : " ";
      } else if (name === "{" || name === "}" || name === "%" || name === "$" || name === "&" || name === "_") {
        out += name;
      } else if (name === "\\") {
        out += "\n";
      } else {
        out += SYMBOLS[name] ?? name;
      }
    } else if (ch === "^" || ch === "_") {
      const [body, a] = argument(src, i + 1);
      i = a;
      const text = latexToText(body);
      out += ch === "^" ? script(text, SUPERSCRIPT, "^") : script(text, SUBSCRIPT, "_");
    } else if (ch === "{" || ch === "}") {
      i++;
    } else {
      out += ch;
      i++;
    }
  }
  return out.replace(/[ \t]+/g, " ").trim();
}

const SHAPE_WORDS: [RegExp, Shape][] = [
  [/triangle\s+rectangle|right[ _]triangle|pythagor/i, "right_triangle"],
  [/triangle/i, "triangle"],
  [/cercle|circle|disque|rond/i, "circle"],
  [/carr[ée]|square/i, "square"],
  [/rectangle/i, "rectangle"],
  [/fl[èe]che|arrow|vecteur|vector|force/i, "arrow"],
  [/rep[èe]re|axes|graphique|courbe|graph/i, "axes"],
  [/droite|segment|line/i, "line"],
];

export function shapeOf(description: string): Shape | null {
  return SHAPE_WORDS.find(([re]) => re.test(description))?.[1] ?? null;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Writing speed: about 18 characters a second, between 0.6 and 4 s. */
export const writeDuration = (text: string) => Math.min(4000, Math.max(600, text.length * 55));

export function applyBoardAction(state: BoardState, action: BoardAction, at: number): BoardState {
  const version = state.version + 1;
  switch (action.type) {
    case "clear":
      return { items: [], nextId: state.nextId, version };
    case "write":
    case "draw": {
      const shape = action.type === "draw" || action.format === "shape" ? shapeOf(action.content) : null;
      const text = action.format === "latex" ? latexToText(action.content) : action.content.trim();
      const item: BoardItem = {
        id: state.nextId,
        kind: shape ? "shape" : action.format === "latex" ? "formula" : "text",
        text,
        shape,
        at,
        writeMs: shape ? 1200 : writeDuration(text),
        highlightAt: null,
      };
      return { items: [...state.items, item].slice(-MAX_BOARD_ITEMS), nextId: state.nextId + 1, version };
    }
    case "highlight":
    case "point": {
      if (!state.items.length) {
        // Nothing written yet: highlighting something means writing it.
        return applyBoardAction(state, { ...action, type: "write" }, at);
      }
      const wanted = fold(action.format === "latex" ? latexToText(action.content) : action.content);
      let index = state.items.findLastIndex((it) => wanted && (fold(it.text).includes(wanted) || wanted.includes(fold(it.text))));
      if (index < 0) index = state.items.length - 1;
      const items = state.items.map((it, i) => (i === index ? { ...it, highlightAt: at } : it));
      return { items, nextId: state.nextId, version };
    }
  }
}

/** Share of an item already written at time t (0–1). */
export function writeProgress(item: BoardItem, t: number): number {
  return Math.min(1, Math.max(0, (t - item.at) / item.writeMs));
}

/** Highlight strength at time t: on for 2.5 s, then fades. */
export function highlightLevel(item: BoardItem, t: number): number {
  if (item.highlightAt === null || t < item.highlightAt) return 0;
  const age = t - item.highlightAt;
  return age < 2500 ? 1 : Math.max(0, 1 - (age - 2500) / 800);
}
