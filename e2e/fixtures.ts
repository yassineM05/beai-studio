import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import pg from "pg";
import { stillImage, tone, writePdf } from "../prisma/demo/media.ts";
import { e2eDatabaseUrl, loadLocalEnvFiles } from "./env.ts";

// Accounts of the demo dataset (prisma/demo/seed-demo.ts) and helpers shared
// by the specs.

export const ACCOUNTS = {
  /** Plateforme : Alex Morgan. */
  platform: "admin@beai.test",
  /** Direction du lycée de démonstration : Nadia Benali. */
  direction: "direction@lycee-demo.test",
  /** Mme Claire Martin, professeure fictive dont l'avatar est publié. */
  teacher: "claire.martin@lycee-demo.test",
  /** Léa Dubois, 2nde B au lycée : voit Claire Martin et Pythagore. */
  student: "eleve@lycee-demo.test",
  /** Tom Petit, 3e A dans l'autre établissement : ne voit que Pythagore. */
  otherSchoolStudent: "eleve@college-demo.test",
} as const;

export type Account = keyof typeof ACCOUNTS;

/** Saved session of an account (written by sessions.setup.ts, gitignored). */
export function sessionFile(account: Account): string {
  return path.resolve("e2e", ".auth", `${account}.json`);
}

/** Reads the E2E database directly (the dev mailbox page is off in production). */
export async function queryE2eDb<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  loadLocalEnvFiles();
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

/** The last 6-digit code sent to an address. */
export async function lastCodeSentTo(email: string): Promise<string> {
  const [mail] = await queryE2eDb<{ text: string }>(
    `SELECT "text" FROM dev_emails WHERE "to" = $1 ORDER BY "createdAt" DESC LIMIT 1`,
    [email.toLowerCase()],
  );
  const code = mail?.text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error(`Aucun code envoyé à ${email}.`);
  return code;
}

/** Fictional media made with ffmpeg: nothing of a real person. */
export function makeMedia() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "beai-e2e-media-"));
  return {
    face: stillImage(dir, "visage.png", "640x800", "0xc2a990"),
    body: stillImage(dir, "en-pied.jpg", "600x1100", "0x9fb0c4"),
    voice: tone(dir, "voix.wav", 45, 180),
    consent: writePdf(dir, "consentement-signe.pdf", [
      "Consentement de test",
      "",
      "Personne fictive créée pour les tests de bout en bout de BEAI.",
    ]),
    portrait: stillImage(dir, "portrait.png", "600x800", "0xb8a78a"),
    course: path.resolve("prisma", "demo", "cours-theoreme-de-pythagore.md"),
  };
}

/** The card of an upload slot, found by its title (e.g. "Photo du visage"). */
export function uploadSlot(page: Page, title: string): Locator {
  return page
    .getByRole("heading", { name: title, exact: true })
    .locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
}

/**
 * On a teacher's admin page, once generation is launched: waits for the worker
 * to finish, validates the generated manners profile, then publishes.
 */
export async function reviewAndPublish(page: Page): Promise<void> {
  const teacherPage = page.url();
  // The pipeline card refreshes itself while the worker runs.
  await page.getByRole("link", { name: "Relire et valider" }).click({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/manieres$/);
  await page.getByRole("button", { name: "Valider ce profil" }).click();
  await expect(page.getByText(/^Version \d+ validée$/)).toBeVisible();

  await page.goto(teacherPage);
  const publish = page.getByRole("button", { name: "Publier", exact: true });
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(page.getByText("Avatar publié")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dépublier" })).toBeVisible();
}

/** Uploads a file into a slot and waits for the server to accept it. */
export async function upload(page: Page, title: string, file: string): Promise<void> {
  const slot = uploadSlot(page, title);
  await slot.locator('input[type="file"]').setInputFiles(file);
  await expect(slot.getByRole("button", { name: `Supprimer ${path.basename(file)}` })).toBeVisible({ timeout: 30_000 });
}
