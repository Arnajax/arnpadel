import { TRAINERS } from '../../_lib/trainers'
import { NextResponse } from 'next/server'
import { VPS_BASE_URL } from '../../_lib/vps'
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

  try {
    const vpsRes = await fetch(`${VPS_BASE_URL}/booking-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slot_ids: slotIds,
        naam: name,
        telefoon: phone,
        aantal_spelers: players,
        trainer_id,
      }),
      signal: AbortSignal.timeout(20000),
    })

    if (vpsRes.status >= 500) {
      return NextResponse.json({ error: BOEKING_ONZEKER }, { status: vpsRes.status })
    }
    const data = await vpsRes.json()
    return NextResponse.json(data, { status: vpsRes.ok ? 200 : vpsRes.status })
  } catch (err) {
    // De VPS kan de boeking al hebben weggeschreven, ook bij een time-out of onleesbaar antwoord.
    const timedOut = err instanceof Error && err.name === 'TimeoutError'
    return NextResponse.json({ error: BOEKING_ONZEKER }, { status: timedOut ? 504 : 502 })
  }
}
