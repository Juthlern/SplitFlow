import "server-only";

import { dateInTimeZone } from "@/lib/domain/analytics";

export function reportingCalendar(now = new Date()) {
  const timeZone = process.env.REPORTING_TIME_ZONE ?? "UTC";
  return { timeZone, today: dateInTimeZone(now, timeZone) };
}
