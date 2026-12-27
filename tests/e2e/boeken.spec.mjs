// Vaste test van de hoofdklik: een les boeken op telefoonbreedte, tot de bevestiging.
// Er gaat niets naar de echte boekings-API: de server krijgt nep-slots (nep-vps.mjs)
// en het boekverzoek uit de browser krijgt hier een vast nep-antwoord.
import { test, expect } from "@playwright/test";
import { NEP_SLOTS } from "./nep-data.mjs";

const slot = NEP_SLOTS[0];

test("een les boeken bij Arn komt tot de bevestiging", async ({ page }) => {
  const echteApi = [];
  await page.route("https://api.padelhubhoorn.nl/**", (route) => {
    echteApi.push(route.request().url());
    return route.abort();
  });

  const boekingen = [];
  await page.route("**/api/booking", (route) => {
    boekingen.push({ method: route.request().method(), body: route.request().postDataJSON() });
    return route.fulfill({
      json: { success: true, results: [{ slot_id: slot.id, ok: true, datum: slot.datum, tijd: slot.tijd }] },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /Boek bij Arn/ }).click();
  await page.locator(".bk-cell--avail").first().click();
  await page.getByRole("button", { name: new RegExp(slot.tijd) }).click();
  await page.locator(".players-grid").getByRole("button", { name: "3", exact: true }).click();
  await page.getByLabel("Naam").fill("Test Speler");
  await page.getByLabel("Telefoon").fill("06 12 34 56 78");
  await page.getByRole("button", { name: "Bevestig boeking" }).click();

  await expect(page.getByText("Aanvraag verzonden!")).toBeVisible();
  await expect(page.locator(".success-card")).toContainText("Test Speler");

  expect(boekingen).toEqual([
    {
      method: "POST",
      body: { name: "Test Speler", phone: "+31612345678", players: 3, slotIds: [slot.id], trainerId: "arn" },
    },
  ]);
  await page.getByRole("button", { name: "Nog meer slots boeken" }).click();
  await page.locator(".bk-cell--avail").first().click();
  await expect(page.locator(".bk-slot-time")).toHaveText(["11:00"]);
  await page.locator(".bk-slot-row").click();
  await expect(page.locator(".player-btn").last()).toBeDisabled();
  await expect(page.getByLabel("Naam")).toHaveValue("Test Speler");
  await page.locator(".other-trainer-chip", { hasText: "Wessel" }).click();
  await page.locator(".bk-cell--avail").first().click();
  await expect(page.locator(".bk-slot-time")).toHaveText(["10:00"]);
  expect(echteApi).toEqual([]);
});

test("naam van alleen spaties wordt niet verstuurd, +31 (0)6 wel", async ({ page }) => {
  const boekingen = [];
  await page.route("**/api/booking", (route) => {
    boekingen.push(route.request().postDataJSON());
    return route.fulfill({
      json: { success: true, results: [{ slot_id: slot.id, ok: true, datum: slot.datum, tijd: slot.tijd }] },
    });
  });
  await page.goto("/?trainer=arn");
  await page.locator(".bk-cell--avail").first().click();
  await page.locator(".bk-slot-row").first().click();
  await page.getByLabel("Naam").fill("   ");
  await page.getByLabel("Telefoon").fill("+31 (0)6 12345678");
  await page.getByRole("button", { name: "Bevestig boeking" }).click();
  await expect(page.locator(".error-msg")).toContainText("Vul je naam in.");
  expect(boekingen).toEqual([]);
  await page.getByLabel("Naam").fill(" Test Speler ");
  await page.getByRole("button", { name: "Bevestig boeking" }).click();
  await expect(page.locator(".success-card")).toBeVisible();
  expect(boekingen.map(({ name, phone }) => [name, phone])).toEqual([["Test Speler", "+31612345678"]]);
});

test("verstreken tijden en inactieve trainers zijn niet te boeken", async ({ request }) => {
  const { slots } = await (await request.get("/api/slots")).json();
  expect(slots.map(s => s.id)).toEqual([90001, 90002, 90003]);
  for (const trainerId of ["floris", "jose"]) {
    const res = await request.post("/api/booking", { data: { trainerId, slotIds: [slot.id] } });
    expect(res.status()).toBe(400);
  }
});

test("kalender ververst bij terugkeer en verbergt tijden bij storing", async ({ page }) => {
  let tijden = ["10:00", "11:00"];
  await page.route("**/api/slots", route => tijden.length ? route.fulfill({
    json: { slots: tijden.map(time => ({ id: time, date: slot.datum, time, duration: 60, maxPlayers: 4, trainer_id: "arn" })) },
  }) : route.fulfill({ status: 503, json: {} }));
  await page.goto("/?trainer=arn");
  await page.locator(".bk-cell--avail").first().click();
  await page.locator(".bk-slot-row").first().click();
  tijden = ["11:00"];
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".bk-slot-time")).toHaveText(["11:00"]);
  await expect(page.getByText(/Een gekozen tijd is vervallen/)).toBeVisible();
  await expect(page.locator(".btn-confirm")).toHaveCount(0);
  tijden = [];
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText(/kunnen de banen nu niet controleren/)).toBeVisible();
  await expect(page.locator(".bk-cell--avail")).toHaveCount(0);
  tijden = ["10:00"];
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".bk-cell--avail")).toHaveCount(1);
});

test("laatste baan weg bij verzenden geeft een nieuwe keuze en geen bevestiging", async ({ page }) => {
  let vrij = true;
  await page.route("**/api/slots", route => route.fulfill({
    json: { slots: (vrij ? ["10:00", "11:00"] : ["11:00"]).map(time =>
      ({ id: time, date: slot.datum, time, duration: 60, maxPlayers: 4, trainer_id: "wessel" })) },
  }));
  await page.route("**/api/booking", route => {
    vrij = false;
    return route.fulfill({ json: { success: false, results: [{ slot_id: "10:00", ok: false }],
      message: "Geen vrije baan kunnen vinden voor de hele les. Kies een andere tijd." } });
  });
  await page.goto("/?trainer=wessel");
  await page.locator(".bk-cell--avail").first().click();
  await page.locator(".bk-slot-row").first().click();
  await page.locator(".player-btn").first().click();
  await page.getByLabel("Naam").fill("Test Speler");
  await page.getByLabel("Telefoon").fill("06 12 34 56 78");
  await page.getByRole("button", { name: "Bevestig boeking" }).click();
  await expect(page.getByText(/Geen vrije baan/)).toBeVisible();
  await expect(page.locator(".bk-slot-time")).toHaveText(["11:00"]);
  await expect(page.locator(".success-card")).toHaveCount(0);
});

test("open kalender ververst na een kwartier", async ({ page }) => {
  await page.clock.install();
  let requests = 0;
  page.on("request", r => {
    if (r.url().endsWith("/api/slots")) requests++;
  });
  await page.goto("/?trainer=arn");
  await expect(page.locator(".bk-cell--avail").first()).toBeVisible();
  expect(requests).toBe(1);
  await page.clock.fastForward(14 * 60_000);
  expect(requests).toBe(1);
  const refresh = page.waitForResponse(r => r.url().endsWith("/api/slots"));
  await page.clock.fastForward(60_000);
  expect((await refresh).ok()).toBe(true);
  expect(requests).toBe(2);
});

// Bij een onduidelijke uitkomst kan de boeking al binnen zijn: de site kijkt zelf na of de tijd nog vrij is.
const wegvallen = route => route.abort("internetdisconnected");
const html502 = route => route.fulfill({ status: 502, contentType: "text/html", body: "<html>" });
const fout503 = route => route.fulfill({ status: 503, json: { error: "interne fout" } });
for (const [naam, antwoord, daarna, verwacht, opnieuw] of [
  ["wegvallen, tijd nog vrij", wegvallen, ["10:00", "11:00"], "niet doorgekomen", true],
  ["onleesbaar antwoord, tijd weg", html502, ["11:00"], "Waarschijnlijk is je aanvraag binnen en dan appt Arn je", false],
  ["serverfout, laatste tijd weg", fout503, [], "Waarschijnlijk is je aanvraag binnen", false],
  ["wegvallen, niet na te kijken", wegvallen, null, "misschien al binnen", true],
]) {
  test(`dubbel boeken: ${naam}`, async ({ page }) => {
    let tijden = ["10:00", "11:00"];
    let verzoeken = 0;
    await page.route("**/api/slots", route => tijden ? route.fulfill({
      json: { slots: tijden.map(time => ({ id: time, date: slot.datum, time, duration: 60, maxPlayers: 4, trainer_id: "arn" })) },
    }) : route.abort("internetdisconnected"));
    await page.route("**/api/booking", route => { verzoeken++; tijden = daarna; return antwoord(route); });
    // Kleine iPhone met de balken van Safari en de knop midden in beeld: de melding staat dan
    // boven de rand, dus de site moet er zelf naartoe schuiven.
    await page.setViewportSize({ width: 375, height: 553 });
    await page.clock.install();
    await page.goto("/?trainer=arn");
    await page.locator(".bk-cell--avail").first().click();
    await page.locator(".bk-slot-row").first().click();
    await page.getByLabel("Naam").fill("Test Speler");
    await page.getByLabel("Telefoon").fill("06 12 34 56 78");
    await page.waitForTimeout(800); // het schuiven naar het formulier is dan klaar
    await page.locator(".btn-confirm").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.getByRole("button", { name: "Bevestig boeking" }).click();
    const melding = page.locator(".error-msg");
    await expect(melding).toContainText("We kijken na of je aanvraag binnen is");
    await expect(page.locator(".btn-confirm")).toBeDisabled();
    await expect(melding).toBeInViewport({ ratio: 1 });
    // Vlak na het versturen zegt "nog vrij" niets: dan niet uitnodigen om opnieuw te versturen.
    await page.clock.fastForward(6_000);
    if (opnieuw) await expect(melding).toContainText("We kijken na of je aanvraag binnen is");
    await expect(async () => {
      await page.clock.fastForward(20_000);
      await expect(melding).toContainText(verwacht, { timeout: 300 });
    }).toPass({ timeout: 10_000 });
    await expect(page.locator(".btn-confirm")).toHaveCount(opnieuw ? 1 : 0);
    if (opnieuw) await expect(page.locator(".btn-confirm")).toBeEnabled();
    await page.clock.runFor(1_000);
    await expect(melding).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".success-card")).toHaveCount(0);
    expect(verzoeken).toBe(1);
  });
}

test("serverfout bij het boeken waarschuwt tegen dubbel boeken", async ({ request }) => {
  const res = await request.post("/api/booking", { data: { trainerId: "arn", slotIds: [slot.id] } });
  expect(res.status()).toBe(503);
  expect((await res.json()).error).toContain("misschien al binnen");
});

test("agenda-link geeft alleen een lesnummer door aan de server", async ({ request }) => {
  // De nep-VPS antwoordt met een les-lijst op /slots; die mag via deze route nooit terugkomen.
  for (const fout of ["..%2Fslots", "..%2F..%2Fgeheim%3Fx%3D1", "a%22b"]) {
    const res = await request.get(`/api/ical/${fout}`);
    expect(res.status(), fout).toBe(404);
    expect(await res.text()).not.toContain("slots");
  }
});
