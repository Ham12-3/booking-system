import { addDays, addMinutes, areIntervalsOverlapping, format } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { AvailabilityRule, BusyInterval, DateAvailabilityException, DateAvailabilityOverride, EventType } from "@/lib/types";

function dateAtTime(date: string, time: string, timezone: string) {
  return fromZonedTime(`${date}T${time.slice(0, 5)}:00`, timezone);
}

export function generateSlots({ event, rules, dateOverrides = [], dateExceptions = [], busy, from, timezone, days = 14, now = new Date() }: {
  event: EventType;
  rules: AvailabilityRule[];
  dateOverrides?: DateAvailabilityOverride[];
  dateExceptions?: DateAvailabilityException[];
  busy: BusyInterval[];
  from: Date;
  timezone: string;
  days?: number;
  now?: Date;
}) {
  const earliest = addMinutes(now, event.minimum_notice_minutes);
  const latest = addDays(now, event.booking_horizon_days);
  const slots: Date[] = [];
  const firstDay = formatInTimeZone(from, timezone, "yyyy-MM-dd");
  for (let offset = 0; offset < days; offset += 1) {
    const calendarDay = addDays(new Date(`${firstDay}T12:00:00Z`), offset);
    const date = format(calendarDay, "yyyy-MM-dd");
    if (dateExceptions.some((item) => item.date === date)) continue;
    const weekday = calendarDay.getUTCDay();
    const dateRules = dateOverrides.filter((item) => item.date === date).map((item) => ({ weekday, start_time: item.start_time, end_time: item.end_time }));
    for (const rule of (dateRules.length ? dateRules : rules.filter((item) => item.weekday === weekday))) {
      const windowEnd = dateAtTime(date, rule.end_time, timezone);
      for (let slot = dateAtTime(date, rule.start_time, timezone); addMinutes(slot, event.duration_minutes) <= windowEnd; slot = addMinutes(slot, event.slot_interval_minutes)) {
        const occupiedStart = addMinutes(slot, -event.buffer_before_minutes);
        const occupiedEnd = addMinutes(slot, event.duration_minutes + event.buffer_after_minutes);
        const overlaps = busy.some((interval) => areIntervalsOverlapping({ start: occupiedStart, end: occupiedEnd }, { start: interval.startsAt, end: interval.endsAt }));
        if (slot >= earliest && slot <= latest && !overlaps) slots.push(slot);
      }
    }
  }
  return slots;
}

export function slotsByDay(slots: Date[]) {
  return slots.reduce<Record<string, string[]>>((acc, slot) => {
    const key = format(slot, "yyyy-MM-dd");
    (acc[key] ??= []).push(slot.toISOString());
    return acc;
  }, {});
}
