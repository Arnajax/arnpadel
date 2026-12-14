import { upcomingSlots } from "./availability";
import { VPS_BASE_URL } from "./vps";

const VPS_SLOTS_URL = `${VPS_BASE_URL}/slots`;

interface VpsSlot {
  id: string | number;
  datum: string;
  tijd: string;
  duur: number;
  max_spelers: number | string;
  trainer_id?: string;
  trainer_name?: string;
}

export interface Slot {
  id: string | number;
  date: string;
  time: string;
  duration: number;
  maxPlayers: number;
  trainer_id?: string;
  trainer_name?: string;
}

// Alleen de boekingsdienst bewaart het planbord, maximaal een kwartier.
export async function fetchSlots(): Promise<Slot[]> {
  const res = await fetch(VPS_SLOTS_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Slots fetch failed with status ${res.status}`);

  const data = await res.json();
  const raw: VpsSlot[] = Array.isArray(data) ? data : (data.slots ?? []);
  return upcomingSlots(raw.map((slot) => ({
    id: slot.id,
    date: slot.datum,
    time: slot.tijd,
    duration: slot.duur,
    maxPlayers: Number(slot.max_spelers),
    trainer_id: slot.trainer_id,
    trainer_name: slot.trainer_name,
  })));
}
