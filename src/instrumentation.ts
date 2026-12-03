// Runs once when the Next.js server starts.
export async function register() {
  // The AI layer only runs in the Node.js runtime; the static build does not need it.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build")
    return;
  const { assertAiConfig } = await import("./server/ai/registry.ts");
  assertAiConfig();
}
