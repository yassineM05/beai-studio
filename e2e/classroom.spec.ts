import { expect, test, type Page } from "@playwright/test";
import { sessionFile } from "./fixtures.ts";

// A student in class with the demo avatars: Mme Claire Martin answers from her
// course, Pythagore is shown as a reconstructed character with modern notes.

test.use({ storageState: sessionFile("student") });

test.beforeEach(async ({ page }) => {
  // The avatar's (simulated) voice, rather than the browser's speech synthesis.
  await page.addInitScript(() => localStorage.setItem("beai.classroom.voice", "audio"));
});

async function enterClass(page: Page, card: RegExp, view = "mes-profs") {
  await page.goto(`/eleve?vue=${view}`);
  await page.getByRole("link", { name: card }).click();
  await expect(page.getByRole("heading", { name: "Vous allez parler à un avatar IA" })).toBeVisible();
  await page.getByRole("button", { name: "Entrer en classe" }).click();
  await expect(page.getByLabel("Votre question")).toBeEnabled();
}

async function ask(page: Page, question: string) {
  await page.getByLabel("Votre question").fill(question);
  await page.getByRole("button", { name: "Envoyer" }).click();
}

test("Mme Claire Martin répond en citant son cours, puis l'élève gère son historique", async ({ page }) => {
  await enterClass(page, /Mme Claire Martin/);
  await expect(page.getByRole("heading", { name: "Mme Claire Martin" })).toBeVisible();
  await expect(page.getByText("Avatar IA").first()).toBeVisible();

  await ask(page, "C'est quoi la loi d'Ohm ?");
  const conversation = page.getByRole("log", { name: "Conversation" });
  await expect(conversation.getByText("C'est quoi la loi d'Ohm ?")).toBeVisible();
  await expect(conversation.getByText(/D'après cours-circuits-electriques\.md :/)).toBeVisible({ timeout: 20_000 });
  // The question checking understanding, which the student can answer in one click.
  await expect(page.getByTitle("Répondre à cette question")).toContainText("Si la résistance double");
  await page.getByRole("button", { name: "Réécouter" }).last().click();

  await page.getByRole("button", { name: "Historique" }).click();
  const history = page.getByRole("dialog", { name: "Historique" });
  await expect(history.getByText(/\d+ questions? *$/)).toBeVisible();
  await history.getByRole("button", { name: "Supprimer la conversation" }).click();
  const confirm = page.getByRole("dialog", { name: "Supprimer cette conversation ?" });
  await confirm.getByRole("button", { name: "Supprimer" }).click();
  await expect(history.getByText("Aucune conversation pour l'instant.")).toBeVisible();
});

test("Pythagore est signalé comme reconstitué et ajoute des notes modernes", async ({ page }) => {
  await enterClass(page, /Pythagore/, "historiques");
  await expect(page.getByText("Personnage reconstitué par IA.", { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/Pythagore \(.*av\. J\.-C\.\) n'a jamais dit ces phrases/)).toBeVisible();

  await ask(page, "Est-ce que tout est nombre ?");
  const conversation = page.getByRole("log", { name: "Conversation" });
  await expect(conversation.getByText(/^Note moderne :/)).toBeVisible({ timeout: 20_000 });
});
