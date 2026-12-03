import type { ProviderInfo } from "../../types.ts";

export const MOCK_VERSION = "mock-1.0";

export function mockInfo(capabilities: string[], extra: Partial<ProviderInfo> = {}): ProviderInfo {
  return { provider: "mock", version: MOCK_VERSION, simulated: true, capabilities, ...extra };
}

/** FNV-1a, 32 bits: stable seeds from ids and texts. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic pseudo-random numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Lower case, no accents: for keyword rules. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}
