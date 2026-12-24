# Waar je op let bij Padel Hub Hoorn

De ergste fout hier: een klant denkt dat zijn les vaststaat terwijl dat niet zo is, betaalt een verkeerde prijs, of zijn naam en telefoonnummer zijn voor anderen te zien. Dat is altijd Belangrijk.

## Controleer dit als het geraakt wordt

- **Boeken** (`app/api/booking`, `app/HomePageClient.tsx`): alleen een bevestiging tonen als de server `ok` geeft voor die les. Na een time-out nooit vragen om meteen opnieuw te versturen, want de boeking kan al binnen zijn. Dat geeft dubbele lessen. Uitzondering: herboeken via `app/api/rebook` mag wel opnieuw, want de server laat elke link maar één keer boeken.
- **Prijs** (`getPrice` en `isPiekSlot` in `app/HomePageClient.tsx`): de server rekent de prijs zelf ook uit, in `bereken_prijs`. Die code staat niet in deze repo. Verandert hier een bedrag of piektijd, meld dan dat de server mee moet, en controleer de prijstekst op de site.
- **Klantgegevens** (`app/api`, `app/_lib/toernooi`): geen naam, telefoonnummer, mailadres, token of sleutel in logs, foutmeldingen of openbare antwoorden. Verkeer naar de server alleen via `VPS_BASE_URL` (https). Invoer van een bezoeker in een serveradres altijd eerst controleren of coderen (zoals in `app/api/ical` en `app/api/rebook`).
- **Telefoonnummer** (`app/_lib/phone.js`): moet hetzelfde goed- en afkeuren als `canonical_phone` op de server. Eén bewuste uitzondering: `+31 (0)6 …` mag hier wel, want de site stuurt altijd het opgeschoonde nummer. Een fout nummer betekent een klant die niemand kan bereiken.
- **Tijden** (`app/_lib/availability.js`, `app/_lib/slots.ts`): reken in Nederlandse tijd en vergelijk `9:00` en `11:00` niet als losse tekst.

## Zo meld je het

- Noem bij elke bewering het bestand en de regel, en wat de klant ervan merkt.
- Komt dezelfde fout vaker voor, noem dan alle plekken.
- Hangt het af van servercode die je niet ziet, zeg dat. Keur het niet stil goed.
- Sla `package-lock.json` over, en alles wat `scripts/verify.sh` al controleert.
- Stijl en naamgeving zijn kleinigheden: hooguit vijf.
