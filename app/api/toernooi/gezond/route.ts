import { json } from "@/app/_lib/toernooi/server";
import { getStore } from "@/app/_lib/toernooi/store";

export const dynamic = "force-dynamic";

// Wordt elke 5 minuten opgevraagd door padel_health_monitor.py op de server. Dat meldt een storing
// en houdt de gratis database wakker, die anders na een paar weken stilte wordt weggezet.
export async function GET() {
  let ok = false;
  try {
    ok = await getStore().isOurs();
  } catch (err) {
    console.error("[toernooi] opslag onbereikbaar", err);
  }
  return json({ ok }, ok ? 200 : 503);
}
