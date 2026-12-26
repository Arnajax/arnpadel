// /api/toernooi/gezond is het sein voor de bewaking: alleen groen bij de juiste opslag.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { TOERNOOI_MAP } from "./nep-data.mjs";

const merk = `${TOERNOOI_MAP}/toernooien/_opslag`;

test("toernooi-opslag: leeg of verkeerd is rood, de juiste is groen", async ({ request }) => {
  const vraag = async () => {
    const res = await request.get("/api/toernooi/gezond");
    return [res.status(), await res.text(), res.headers()["cache-control"]];
  };
  await mkdir(`${TOERNOOI_MAP}/toernooien`, { recursive: true });

  await rm(merk, { force: true });
  expect(await vraag()).toEqual([503, '{"ok":false}', "no-store"]);
  await writeFile(merk, "iets anders");
  expect(await vraag()).toEqual([503, '{"ok":false}', "no-store"]);
  await writeFile(merk, "padelhubhoorn-toernooi");
  expect(await vraag()).toEqual([200, '{"ok":true}', "no-store"]);
});
