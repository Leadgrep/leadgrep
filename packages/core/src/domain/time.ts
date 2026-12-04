interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const values: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(date)) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return {
    year: values.year ?? 0,
    month: values.month ?? 1,
    day: values.day ?? 1,
    hour: values.hour ?? 0,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  };
}

/** Offset of `timeZone` from UTC at `date`, in milliseconds (e.g. +19_800_000 for Asia/Kolkata). */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant of local midnight on the day containing `now` in `timeZone`.
 * Falls back to UTC for unknown time zones.
 */
export function startOfDayInTimeZone(now: Date, timeZone: string): Date {
  let zone = timeZone;
  try {
    formatterFor(zone);
  } catch {
    zone = "UTC";
  }
  const p = zonedParts(now, zone);
  const localMidnightAsUtc = Date.UTC(p.year, p.month - 1, p.day);
  // Two passes handle days where the offset changes (DST transitions).
  let result = localMidnightAsUtc - offsetMs(new Date(localMidnightAsUtc), zone);
  result = localMidnightAsUtc - offsetMs(new Date(result), zone);
  return new Date(result);
}
