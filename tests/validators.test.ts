import { describe, expect, it } from "vitest";
import { availabilitySchema, dateAvailabilitySchema, hostRescheduleSchema } from "@/lib/validators";

describe("availabilitySchema", () => {
  it("accepts browser time input values", () => {
    const parsed = availabilitySchema.parse({ rules: [{ weekday: 1, startTime: "09:00", endTime: "17:00" }] });

    expect(parsed.rules[0]).toEqual({ weekday: 1, startTime: "09:00", endTime: "17:00" });
  });

  it("normalizes Supabase time values with seconds", () => {
    const parsed = availabilitySchema.parse({ rules: [{ weekday: 2, startTime: "09:00:00", endTime: "17:00:00" }] });

    expect(parsed.rules[0]).toEqual({ weekday: 2, startTime: "09:00", endTime: "17:00" });
  });

  it("accepts split availability windows on the same day", () => {
    const parsed = availabilitySchema.parse({ rules: [
      { weekday: 1, startTime: "09:00", endTime: "12:00" },
      { weekday: 1, startTime: "14:00", endTime: "17:00" },
    ] });

    expect(parsed.rules).toHaveLength(2);
  });

  it("rejects overlapping availability windows", () => {
    expect(() => availabilitySchema.parse({ rules: [
      { weekday: 1, startTime: "09:00", endTime: "13:00" },
      { weekday: 1, startTime: "12:30", endTime: "17:00" },
    ] })).toThrow("Availability windows cannot overlap");
  });

  it("allows every weekday to be closed", () => {
    expect(availabilitySchema.parse({ rules: [] }).rules).toEqual([]);
  });
});

describe("dateAvailabilitySchema", () => {
  it("accepts multiple non-overlapping windows for one date", () => {
    const parsed = dateAvailabilitySchema.parse({ date: "2026-08-03", mode: "custom", rules: [
      { startTime: "09:00", endTime: "12:00" },
      { startTime: "14:00", endTime: "18:00" },
    ] });
    expect(parsed.rules).toHaveLength(2);
  });

  it("rejects overlapping windows for one date", () => {
    expect(() => dateAvailabilitySchema.parse({ date: "2026-08-03", mode: "custom", rules: [
      { startTime: "09:00", endTime: "14:00" },
      { startTime: "13:00", endTime: "18:00" },
    ] })).toThrow("Availability windows cannot overlap");
  });

  it("allows restoring recurring hours", () => {
    expect(dateAvailabilitySchema.parse({ date: "2026-08-03", mode: "regular", rules: [] }).rules).toEqual([]);
  });

  it("allows closing exactly one date", () => {
    expect(dateAvailabilitySchema.parse({ date: "2026-08-03", mode: "closed", rules: [] }).mode).toBe("closed");
  });

  it("requires at least one window for custom hours", () => {
    expect(() => dateAvailabilitySchema.parse({ date: "2026-08-03", mode: "custom", rules: [] })).toThrow("Add at least one time window");
  });
});

describe("hostRescheduleSchema", () => {
  it("accepts a local date and browser time", () => {
    expect(hostRescheduleSchema.parse({ date: "2026-08-17", time: "14:30" })).toEqual({ date: "2026-08-17", time: "14:30" });
  });

  it("rejects malformed times", () => {
    expect(() => hostRescheduleSchema.parse({ date: "2026-08-17", time: "2pm" })).toThrow();
  });
});
