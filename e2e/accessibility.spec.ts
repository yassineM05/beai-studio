import { expect, test, type Page } from "@playwright/test";
import { queryE2eDb, sessionFile, type Account } from "./fixtures.ts";

// Basic accessibility of the main pages, for every role, without an extra
// dependency: in the accessibility tree the browser computes, every control has
// a name; every image has a text alternative; every page has one main title.

const CONTROLS = "button|link|textbox|searchbox|checkbox|radio|switch|combobox|slider|spinbutton|tab|menuitem";
const UNNAMED = new RegExp(`^\\s*- (${CONTROLS})(?: \\[[^\\]]*\\])*(?::.*)?$`);

async function checkPage(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("h1").first()).toBeVisible();
  await page.waitForTimeout(300); // client components hydrated and painted

  const tree = await page.locator("body").ariaSnapshot();
  const unnamed = tree.split("\n").filter((line) => UNNAMED.test(line));
  expect(unnamed, `${url} : contrôles sans nom accessible`).toEqual([]);

  const images = await page.locator("img:not([alt])").count();
  expect(images, `${url} : images sans attribut alt`).toBe(0);
  await expect(page.locator("h1"), `${url} : un seul titre principal`).toHaveCount(1);
}

async function teacherId(name: string): Promise<string> {
  const [row] = await queryE2eDb<{ id: string }>(`SELECT id FROM teachers WHERE "displayName" = $1`, [name]);
  return row.id;
}

const PAGES: Record<Account | "visitor", (ids: { claire: string; pythagore: string }) => string[]> = {
  visitor: () => ["/", "/connexion", "/inscription", "/mot-de-passe-oublie", "/page-qui-n-existe-pas"],
  student: ({ claire, pythagore }) => ["/eleve", "/eleve?vue=historiques", "/eleve?vue=matieres", `/eleve/professeurs/${claire}`, `/eleve/professeurs/${pythagore}`],
  otherSchoolStudent: () => ["/eleve"],
  teacher: () => ["/prof"],
  direction: ({ claire }) => [
    "/admin",
    "/admin/professeurs",
    "/admin/professeurs/nouveau",
    `/admin/professeurs/${claire}`,
    `/admin/professeurs/${claire}/assistant?etape=recapitulatif`,
    `/admin/professeurs/${claire}/manieres`,
    "/admin/etablissements",
    "/admin/audit",
  ],
  platform: ({ pythagore }) => [
    "/admin/professeurs/nouveau?type=historique",
    `/admin/professeurs/${pythagore}`,
    `/admin/professeurs/${pythagore}/assistant?etape=voix`,
    "/admin/moteurs-ia",
  ],
};

for (const [account, pages] of Object.entries(PAGES) as [keyof typeof PAGES, (typeof PAGES)["visitor"]][]) {
  test.describe(account === "visitor" ? "visiteur" : account, () => {
    if (account !== "visitor") test.use({ storageState: sessionFile(account) });

    test("pages principales accessibles", async ({ page }) => {
      const ids = { claire: await teacherId("Claire Martin"), pythagore: await teacherId("Pythagore") };
      for (const url of pages(ids)) await checkPage(page, url);
    });
  });
}
