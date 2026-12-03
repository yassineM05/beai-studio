import { expect, test, type Browser, type Page } from "@playwright/test";
import { makeMedia, reviewAndPublish, sessionFile, upload } from "./fixtures.ts";

// The school's management creates the avatar of a (fictional) teacher, from
// the signed consent to publication; a student of the class talks to it; the
// consent is withdrawn and the avatar disappears.

test.describe.configure({ mode: "serial" });
test.use({ storageState: sessionFile("direction") });

const NAME = "Julien Roche";
let teacherUrl = "";

async function asStudent(browser: Browser, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ storageState: sessionFile("student") });
  await context.addInitScript(() => localStorage.setItem("beai.classroom.voice", "audio"));
  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

test("la direction crée l'avatar d'un professeur, du consentement à la publication", async ({ page }) => {
  test.setTimeout(150_000);
  const media = makeMedia();

  await page.goto("/admin/professeurs/nouveau");
  await page.getByLabel("Nom affiché aux élèves").fill(NAME);
  await page.getByRole("group", { name: "Matières" }).getByRole("button", { name: "Mathématiques" }).click();
  await page.getByRole("group", { name: "Niveaux" }).getByRole("button", { name: "Seconde" }).click();
  await page.getByRole("button", { name: "Créer et continuer" }).click();
  await expect(page).toHaveURL(/\/assistant\?etape=consentement$/);

  // Nothing biometric is accepted before the signed consent is recorded.
  await upload(page, "Document de consentement signé", media.consent);
  await expect(page.getByLabel("Nom du signataire")).toHaveValue(NAME);
  // Optional scope: without it, course materials are refused.
  await page.getByRole("checkbox", { name: /^Supports de cours/ }).check();
  await page.getByRole("checkbox", { name: /J'atteste que le document téléversé/ }).check();
  await page.getByRole("button", { name: "Enregistrer le consentement" }).click();
  await expect(page.getByText("Consentement enregistré")).toBeVisible();

  await expect(page.getByRole("heading", { name: "Photos", exact: true })).toBeVisible();
  await upload(page, "Photo du visage", media.face);
  await upload(page, "Photo en pied", media.body);
  await page.getByRole("button", { name: "Étape suivante" }).click();

  await expect(page.getByRole("heading", { name: "Voix", exact: true })).toBeVisible();
  await upload(page, "Échantillon de voix", media.voice);
  await page.getByRole("button", { name: "Étape suivante" }).click();

  await expect(page.getByRole("heading", { name: "Vidéo de cours", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Passer cette étape" }).click();

  await expect(page.getByRole("heading", { name: "Supports", exact: true })).toBeVisible();
  await upload(page, "Supports de cours (facultatifs)", media.course);
  await page.getByRole("button", { name: "Étape suivante" }).click();

  await expect(page.getByRole("heading", { name: "Récapitulatif", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Lancer la génération" }).click();
  await expect(page).toHaveURL(/\/admin\/professeurs\/[^/]+$/);
  teacherUrl = page.url();

  await page.getByRole("checkbox", { name: /2nde B/ }).check();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Classes enregistrées")).toBeVisible();

  await reviewAndPublish(page);
});

test("un élève de la classe le retrouve et l'avatar répond à partir du cours", async ({ browser }) => {
  await asStudent(browser, async (page) => {
    await page.goto("/eleve");
    await page.getByRole("link", { name: new RegExp(NAME) }).click();
    await page.getByRole("button", { name: "Entrer en classe" }).click();
    await page.getByLabel("Votre question").fill("Comment calculer l'hypoténuse d'un triangle rectangle ?");
    await page.getByRole("button", { name: "Envoyer" }).click();
    await expect(
      page.getByRole("log", { name: "Conversation" }).getByText(/D'après cours-theoreme-de-pythagore\.md :/),
    ).toBeVisible({ timeout: 20_000 });
  });
});

test("le retrait du consentement supprime l'avatar pour les élèves", async ({ page, browser }) => {
  let classroomUrl = "";
  await asStudent(browser, async (student) => {
    await student.goto("/eleve");
    classroomUrl = (await student.getByRole("link", { name: new RegExp(NAME) }).getAttribute("href")) ?? "";
  });
  expect(classroomUrl).toMatch(/^\/eleve\/professeurs\//);

  await page.goto(teacherUrl);
  await page.getByRole("button", { name: "Retirer le consentement" }).click();
  const dialog = page.getByRole("dialog", { name: `Retirer le consentement de ${NAME}` });
  await dialog.getByLabel(`Tapez « ${NAME} » pour confirmer`).fill(NAME);
  await dialog.getByRole("button", { name: "Retirer et supprimer" }).click();
  await expect(page.getByText("Consentement retiré")).toBeVisible();

  await asStudent(browser, async (student) => {
    await student.goto("/eleve");
    await expect(student.getByRole("heading", { name: "Mes professeurs" })).toBeVisible();
    await expect(student.getByRole("link", { name: /Mme Claire Martin/ })).toBeVisible();
    await expect(student.getByRole("link", { name: new RegExp(NAME) })).toHaveCount(0);
    expect((await student.goto(classroomUrl))?.status()).toBe(404);
  });
});
