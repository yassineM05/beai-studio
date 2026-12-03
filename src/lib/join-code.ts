// Class join codes: 8 characters from an alphabet without look-alikes
// (no 0/O, 1/I/L), stored without separator and shown as "ABCD-2345".

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function normalizeJoinCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  return /^[A-Z0-9]{8}$/.test(code) ? code : null;
}

export function formatJoinCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** `randomInt` is injected so this file stays usable in the browser bundle. */
export function generateJoinCode(randomInt: (max: number) => number): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}
