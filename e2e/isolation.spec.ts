import { expect, test } from "@playwright/test";
import { queryE2eDb, sessionFile } from "./fixtures.ts";

// Each role stays in its place, and a school's avatars stay in that school.

async function claireMartinId(): Promise<string> {
  const [row] = await queryE2eDb<{ id: string }>(`SELECT id FROM teachers WHERE "displayName" = 'Claire Martin'`);
  return row.id;
}

test.describe("élève d'un autre établissement", () => {
  test.use({ storageState: sessionFile("otherSchoolStudent") });

  test("ne voit pas l'avatar du lycée, ni par la page, ni par l'API", async ({ page }) => {
    await page.goto("/eleve");
    await expect(page.getByRole("heading", { name: "Aucun avatar pour l'instant" })).toBeVisible();
    await page.goto("/eleve?vue=historiques");
    await expect(page.getByRole("link", { name: /Pythagore/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Claire Martin/ })).toHaveCount(0);

    const id = await claireMartinId();
    expect((await page.goto(`/eleve/professeurs/${id}`))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
    expect((await page.request.get(`/api/teachers/${id}/greeting`)).status()).toBe(404);
  });
});

test.describe("élève", () => {
  test.use({ storageState: sessionFile("student") });

  test("n'entre pas dans l'administration", async ({ page }) => {
    await page.goto("/admin/professeurs");
    await expect(page).toHaveURL(/\/eleve$/);
    expect((await page.request.get("/api/admin/teachers")).status()).toBe(403);
  });
});

test.describe("professeure", () => {
  test.use({ storageState: sessionFile("teacher") });

  test("retrouve son avatar et peut retirer son consentement elle-même", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/prof$/);
    await expect(page.getByRole("heading", { name: "Mon avatar" })).toBeVisible();
    await expect(page.getByText("Claire Martin").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Retirer mon consentement" })).toBeVisible();
  });
});

test("un visiteur n'accède à aucune API protégée", async ({ request }) => {
  expect((await request.get("/api/admin/teachers")).status()).toBe(401);
  expect((await request.get(`/api/teachers/${await claireMartinId()}/greeting`)).status()).toBe(401);
});
