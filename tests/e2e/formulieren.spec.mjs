// Klikproef van de formulieren Clinics en Video-analyse op telefoonbreedte.
// De server praat met de nep-VPS (nep-vps.mjs): er gaat nooit een echte aanvraag uit.
import { test, expect } from "@playwright/test";

const FORMULIEREN = [
  { pad: "clinics", keuze: "Vrienden / groep", naam: "Contactpersoon", knop: "Bevestig en vraag offerte aan" },
  { pad: "video-analyse", keuze: "Beginner", naam: "Naam", knop: "Aanvragen" },
];

async function vulIn(page, f, naam = "Test Speler") {
  await page.route("https://api.padelhubhoorn.nl/**", route => route.abort());
  await page.goto(`/${f.pad}`);
  await page.getByText(f.keuze, { exact: true }).click();
  if (f.pad === "clinics") await page.getByLabel("Aantal deelnemers").fill("12");
  await page.getByLabel(f.naam, { exact: true }).fill(naam);
  await page.getByLabel("Telefoon").fill("+31 (0)6 12345678");
  await page.getByLabel("E-mail").fill("test@example.com");
}

for (const f of FORMULIEREN) {
  for (const width of [390, 320]) {
    test(`${f.pad} ${width} breed: dubbel tikken geeft één aanvraag en een bevestiging`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const aanvragen = [];
      await page.route(`**/api/${f.pad}`, async route => {
        aanvragen.push(route.request().postDataJSON());
        await new Promise(klaar => setTimeout(klaar, 300));
        return route.fulfill({ json: { ok: true, offerte_bedrag: 330, prijs_pp: 27.5 } });
      });
      await vulIn(page, f, "Wolfeschlegelsteinhausen".repeat(10));
      await page.getByRole("button", { name: f.knop }).dblclick();
      await expect(page.getByText("Aanvraag ontvangen")).toBeInViewport();
      expect(aanvragen.map(a => a.telefoon)).toEqual(["+31612345678"]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }

  test(`${f.pad}: naam van alleen spaties geeft geen bevestiging`, async ({ page }) => {
    await vulIn(page, f, "   ");
    await page.getByRole("button", { name: f.knop }).click();
    await expect(page.locator(".error-msg")).toContainText("Vul naam, e-mail en telefoon in.");
    await expect(page.locator(".success-block")).toHaveCount(0);
  });

  // De naam kiest het antwoord van de nep-VPS. In al deze gevallen kan de aanvraag al binnen zijn.
  for (const storing of ["Test Onleesbaar", "Test Storing", "Test Onbereikbaar", "internet weg"]) {
    test(`${f.pad}: ${storing} geeft een duidelijke melding en geen bevestiging`, async ({ page, context }) => {
      await vulIn(page, f, storing);
      if (storing === "internet weg") await context.setOffline(true);
      await page.getByRole("button", { name: f.knop }).click();
      await expect(page.locator(".error-msg, .success-block")).toContainText("misschien al binnen");
      await expect(page.locator(".error-msg")).toBeInViewport();
      await expect(page.locator(".success-block")).toHaveCount(0);
      await expect(page.getByLabel("E-mail")).toHaveValue("test@example.com");
    });
  }
}
