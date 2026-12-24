---
name: verify
description: "Controleer een wijziging aan de Padel Hub-site door hem lokaal te draaien en te proberen het boeken stuk te maken. Gebruik dit vóór elke wijziging die een bezoeker merkt, niet bij alleen documentatie of tests."
user-invocable: true
---

# Verify: Padel Hub Hoorn

1. Bouw en start met de nepserver. Zo kan er geen echte boeking, mail of melding uit:

   ```bash
   npm run build
   PHH_VPS_URL=https://nep-vps.invalid PHH_SHARED_SECRET=proefsleutel \
     NODE_OPTIONS="--import ./tests/e2e/nep-vps.mjs" npx next start -p 3199
   ```

   Blokkeer in de browser ook `https://api.padelhubhoorn.nl/**` en geef `/api/booking` een nepantwoord (voorbeeld: `tests/e2e/boeken.spec.mjs`).
2. Probeer je wijziging stuk te maken op 390 en 320 breed: rare of lange namen, `+31 (0)6 …`, dubbel tikken, verversen tijdens het versturen, internet weg, een tijd die net bezet is, een les in het verleden.
3. Zeg wat je deed en wat je zag. Startte de site niet, geef de fout.

Wat nooit stuk mag staat in `REVIEW.md`: een bevestiging zonder boeking, een verkeerde prijs, of klantgegevens die een ander kan zien. Een gevonden fout wordt een vaste test in `tests/`. Vóór livegang moet `bash scripts/verify.sh` groen zijn.
