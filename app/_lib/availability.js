// De baan staat in Hoorn, ook als de telefoon in een andere tijdzone staat.
const klok = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit",
  day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function upcomingSlots(slots, now = new Date()) {
  const local = klok.format(now);
  return slots.filter(({ date, time }) => {
    const match = /^(\d{1,2}):([0-5]\d)(?::\d\d)?$/.exec(time);
    return typeof date === "string" && match && Number(match[1]) < 24 &&
      `${date.slice(0, 10)} ${match[1].padStart(2, "0")}:${match[2]}` > local;
  });
}
