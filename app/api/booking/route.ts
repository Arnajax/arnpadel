import { TRAINERS } from '../../_lib/trainers'
import { NextResponse } from 'next/server'
import { clientIp, forwardSigned } from '../_lib/phhClient'
import { BOEKING_ONZEKER } from '../../_lib/constants'

export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Ongeldige aanvraag' }, { status: 400 })
  const { name, phone, players, slotIds, trainerId } = body
  const trainer_id = trainerId ?? 'arn'

  if (!TRAINERS.some(t => t.id === trainer_id && t.bookable)) {
    return NextResponse.json({ error: 'Deze trainer is niet beschikbaar.' }, { status: 400 })
  }
  if (!Array.isArray(slotIds) || slotIds.length === 0) {
    return NextResponse.json({ error: 'slotIds ontbreekt of leeg' }, { status: 400 })
  }

  // Ondertekend, zodat de server ziet dat de aanvraag van onze site komt en per bezoeker kan remmen.
  const result = await forwardSigned('/booking-batch', {
    slot_ids: slotIds,
    naam: name,
    telefoon: phone,
    aantal_spelers: players,
    trainer_id,
    client_ip: clientIp(req),
  }, 20000)

  if (result.ok && result.data) return NextResponse.json(result.data)
  // De VPS kan de boeking al hebben weggeschreven, ook bij een time-out of onleesbaar antwoord.
  if (result.ok || result.status >= 500) {
    return NextResponse.json({ error: BOEKING_ONZEKER }, { status: result.ok ? 502 : result.status })
  }
  return NextResponse.json({ error: result.error }, { status: result.status })
}
