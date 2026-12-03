import { expect, test } from "@playwright/test";
import { makeMedia, reviewAndPublish, sessionFile, upload } from "./fixtures.ts";

// The platform adds a historical figure for every school: identity and
// sources, a portrait, a voice from the library, manners generated from the
// sources. Then a student of another school finds it.

test.use({ storageState: sessionFile("platform") });

test("la plateforme publie une figure historique visible de tous les établissements", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const media = makeMedia();

  await page.goto("/admin/professeurs/nouveau?type=historique");
  await expect(page.getByRole("heading", { name: "Nouvelle figure historique" })).toBeVisible();
  await page.getByLabel("Nom", { exact: true }).fill("Euclide");
  await page.getByLabel("Époque et lieu").fill("Alexandrie, IIIe siècle av. J.-C.");
  await page.getByRole("group", { name: "Matières" }).getByRole("button", { name: "Mathématiques" }).click();
  await page.getByRole("group", { name: "Niveaux" }).getByRole("button", { name: "4e" }).click();
  await page
    .getByLabel("Sources biographiques")
    .fill(
      "Mathématicien grec d'Alexandrie, auteur des Éléments, qui exposent la géométrie à partir de définitions, " +
        "d'axiomes et de démonstrations. Façon d'enseigner rapportée : rigoureuse, pas à pas. " +
        "Réponse attribuée : « Il n'y a pas de voie royale vers la géométrie ».",
    );
  await page.getByRole("button", { name: "Créer et continuer" }).click();
  await expect(page).toHaveURL(/\/assistant\?etape=portrait$/);

  await upload(page, "Portrait de référence", media.portrait);
  await page.getByRole("button", { name: "Étape suivante" }).click();

  await expect(page.getByRole("heading", { name: "Voix", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Choisir cette voix" }).first().click();
  await expect(page.getByText("Voix choisie").first()).toBeVisible();
  await page.getByRole("button", { name: "Étape suivante" }).click();

  // Manners: generated from the sources (the default when there are some).
  await expect(page.getByRole("heading", { name: "Manières", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Étape suivante" }).click();
  await expect(page.getByRole("heading", { name: "Supports", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Passer cette étape" }).click();

  await expect(page.getByRole("heading", { name: "Récapitulatif", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Lancer la génération" }).click();
  await expect(page).toHaveURL(/\/admin\/professeurs\/[^/]+$/);
  await reviewAndPublish(page);

  // Tom is in the other school: platform-wide figures are offered to him too.
  const context = await browser.newContext({ storageState: sessionFile("otherSchoolStudent") });
  try {
    const student = await context.newPage();
    await student.goto("/eleve?vue=historiques");
    await expect(student.getByRole("link", { name: /Euclide/ })).toContainText("Alexandrie, IIIe siècle av. J.-C.");
    await expect(student.getByRole("link", { name: /Pythagore/ })).toBeVisible();
  } finally {
    await context.close();
  }
});
