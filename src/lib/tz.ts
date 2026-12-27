// Day boundaries in the team's time zone (APP_TIMEZONE, e.g. "Asia/Karachi"; default UTC),
// so "today" in outreach targets matches the office day.

export function appTimeZone(): string {
  const tz = process.env.APP_TIMEZONE || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/** Offset of the zone from UTC, in minutes, at the given instant. */
function offsetMinutes(tz: string, at: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** "YYYY-MM-DD" of the instant in the zone. */
export function dayKey(at: Date, tz = appTimeZone()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The UTC instant of local midnight for a "YYYY-MM-DD" day in the zone. */
export function startOfDay(key: string, tz = appTimeZone()) {
  const [y, m, d] = key.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - offsetMinutes(tz, new Date(guess)) * 60000;
  // Re-check once in case midnight falls next to a DST change.
  return new Date(guess - offsetMinutes(tz, new Date(first)) * 60000);
}

/** The last `days` day keys, oldest first, ending today. */
export function lastDays(days: number, tz = appTimeZone()) {
  const keys: string[] = [];
  const today = dayKey(new Date(), tz);
  const [y, m, d] = today.split("-").map(Number);
  for (let i = days - 1; i >= 0; i--) {
    keys.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  }
  return keys;
}

/** Shifts a "YYYY-MM-DD" day key by n days. */
export function addDays(key: string, n: number) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The UTC instant of a wall-clock time ("08:00") on a "YYYY-MM-DD" day in the zone. */
export function zonedTime(key: string, time: string, tz: string) {
  const [y, m, d] = key.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  const first = guess - offsetMinutes(tz, new Date(guess)) * 60000;
  return new Date(guess - offsetMinutes(tz, new Date(first)) * 60000);
}
