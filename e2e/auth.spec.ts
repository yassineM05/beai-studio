import { expect, test } from "@playwright/test";
import { E2E_PASSWORD } from "./env.ts";
import { ACCOUNTS, lastCodeSentTo } from "./fixtures.ts";

// Sign-in, sign-up with a class code and email verification, as a visitor.

test("un visiteur est renvoyé vers la connexion, puis vers la page demandée", async ({ page }) => {
  await page.goto("/eleve");
  await expect(page).toHaveURL(/\/connexion\?suite=%2Feleve$/);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();

  await page.getByLabel("Adresse e-mail").fill(ACCOUNTS.student);
  await page.getByLabel("Mot de passe", { exact: true }).fill("pas-le-bon-mot-de-passe");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("E-mail ou mot de passe incorrect.")).toBeVisible();

  await page.getByLabel("Mot de passe", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/eleve$/);
  await expect(page.getByRole("heading", { name: "Mes professeurs" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Mme Claire Martin/ })).toBeVisible();
});

test("un élève s'inscrit avec le code de sa classe et vérifie son adresse", async ({ page }) => {
  const email = `nina.rousseau.${Date.now()}@lycee-demo.test`;

  await page.goto("/inscription");
  await expect(page.getByRole("heading", { name: "Rejoindre ma classe" })).toBeVisible();
  await page.getByLabel("Code de classe").fill("ZZZZ-9999");
  await page.getByLabel("Prénom et nom").fill("Nina Rousseau");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill("Nouvelle-Eleve-2026");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByText("Code de classe invalide. Demandez-le à votre professeur.")).toBeVisible();

  await page.getByLabel("Code de classe").fill("demo2ndb");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/verifier-email\?email=/);
  await expect(page.getByRole("heading", { name: "Vérifiez votre adresse" })).toBeVisible();

  await page.getByLabel("Chiffre 1").fill(await lastCodeSentTo(email));
  await expect(page).toHaveURL(/\/eleve$/);
  // Enrolled in 2nde B: Mme Claire Martin is her teacher.
  await expect(page.getByRole("link", { name: /Mme Claire Martin/ })).toBeVisible();
});
