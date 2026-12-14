import test from "node:test";
import assert from "node:assert/strict";
import { upcomingSlots } from "../app/_lib/availability.js";

test("Hoorn bepaalt de starttijd, ook in de zomertijd en rond middernacht", () => {
  for (const [date, utc] of [["2026-07-08", "2026-07-07T22:01:00Z"], ["2026-12-14", "2026-12-13T23:01:00Z"]]) {
    const slots = ["0:00", "00:01:00", "0:02", "09:00", "25:00", ""].map(time => ({ date, time }));
    assert.deepEqual(upcomingSlots(slots, new Date(utc)), slots.slice(2, 4));
  }
});
