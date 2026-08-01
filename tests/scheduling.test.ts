import { describe, expect, it } from "vitest";
import { generateSlots } from "@/lib/scheduling";
import type { EventType } from "@/lib/types";

const event: EventType = {
  id: "event", host_id: "host", slug: "call", title: "Call", description: "", kind: "one_to_one", location: "",
  duration_minutes: 30, slot_interval_minutes: 30, buffer_before_minutes: 0, buffer_after_minutes: 0,
  minimum_notice_minutes: 0, booking_horizon_days: 60, group_capacity: 10, is_published: true,
};

describe("generateSlots", () => {
  it("returns slots inside a weekly availability window", () => {
    const from = new Date("2026-08-03T00:00:00Z"); // Monday
    const slots = generateSlots({ event, rules: [{ weekday: 1, start_time: "09:00", end_time: "10:00" }], busy: [], from, timezone: "UTC", days: 1, now: new Date("2026-08-01T00:00:00Z") });
    expect(slots.map((slot) => slot.toISOString())).toEqual(["2026-08-03T09:00:00.000Z", "2026-08-03T09:30:00.000Z"]);
  });

  it("removes slots which overlap buffered busy time", () => {
    const slots = generateSlots({ event: { ...event, buffer_after_minutes: 15 }, rules: [{ weekday: 1, start_time: "09:00", end_time: "11:00" }], busy: [{ startsAt: new Date("2026-08-03T09:44:00Z"), endsAt: new Date("2026-08-03T10:15:00Z") }], from: new Date("2026-08-03T00:00:00Z"), timezone: "UTC", days: 1, now: new Date("2026-08-01T00:00:00Z") });
    expect(slots.map((slot) => slot.toISOString())).toEqual(["2026-08-03T10:30:00.000Z"]);
  });

  it("honours the minimum notice window", () => {
    const slots = generateSlots({ event: { ...event, minimum_notice_minutes: 120 }, rules: [{ weekday: 1, start_time: "09:00", end_time: "12:00" }], busy: [], from: new Date("2026-08-03T00:00:00Z"), timezone: "UTC", days: 1, now: new Date("2026-08-03T08:00:00Z") });
    expect(slots.map((slot) => slot.toISOString())).toEqual(["2026-08-03T10:00:00.000Z", "2026-08-03T10:30:00.000Z", "2026-08-03T11:00:00.000Z", "2026-08-03T11:30:00.000Z"]);
  });

  it("uses a specific-date schedule instead of the usual weekday hours", () => {
    const slots = generateSlots({ event, rules: [{ weekday: 1, start_time: "09:00", end_time: "17:00" }], dateOverrides: [{ date: "2026-08-03", start_time: "13:00", end_time: "14:00" }], busy: [], from: new Date("2026-08-03T00:00:00Z"), timezone: "UTC", days: 1, now: new Date("2026-08-01T00:00:00Z") });
    expect(slots.map((slot) => slot.toISOString())).toEqual(["2026-08-03T13:00:00.000Z", "2026-08-03T13:30:00.000Z"]);
  });

  it("closes one date without changing the recurring weekday", () => {
    const from = new Date("2026-08-03T00:00:00Z");
    const slots = generateSlots({
      event,
      rules: [{ weekday: 1, start_time: "09:00", end_time: "10:00" }],
      dateExceptions: [{ date: "2026-08-03", reason: "Away" }],
      busy: [],
      from,
      timezone: "UTC",
      days: 8,
      now: new Date("2026-08-01T00:00:00Z"),
    });
    expect(slots.map((slot) => slot.toISOString())).toEqual(["2026-08-10T09:00:00.000Z", "2026-08-10T09:30:00.000Z"]);
  });

  it("keeps local working hours stable through UK daylight saving", () => {
    const slots = generateSlots({ event, rules: [{ weekday: 1, start_time: "09:00", end_time: "09:30" }], busy: [], from: new Date("2026-03-30T00:00:00Z"), timezone: "Europe/London", days: 1, now: new Date("2026-03-01T00:00:00Z") });
    expect(slots.map((slot) => slot.toISOString())).toEqual(["2026-03-30T08:00:00.000Z"]);
  });
});
