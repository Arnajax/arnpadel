import { NextResponse } from 'next/server'
import { fetchSlots } from '../../_lib/slots'

export async function GET() {
  try {
    const slots = await fetchSlots()
    return NextResponse.json(
      { slots },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    )
  } catch {
    return NextResponse.json({ error: "Lestijden tijdelijk niet beschikbaar", slots: [] }, { status: 500 })
  }
}
