import { describe, expect, it } from "vitest";
import { describeCopilotAction, parseCopilotPayload } from "@/lib/copilot-actions";

describe("copilot action validation", () => {
  it("accepts multiple non-overlapping recurring windows", () => {
    const parsed = parseCopilotPayload("update_availability", {
      weekday: 1,
      windows: [
        { startTime: "09:00", endTime: "12:00" },
        { startTime: "14:00", endTime: "17:00" },
      ],
    });
    expect(parsed).toMatchObject({ weekday: 1 });
  });

  it("rejects overlapping AI-proposed windows before storage", () => {
    expect(() => parseCopilotPayload("update_availability", {
      weekday: 1,
      windows: [
        { startTime: "09:00", endTime: "14:00" },
        { startTime: "13:00", endTime: "17:00" },
      ],
    })).toThrow("Availability windows cannot overlap");
  });

  it("describes a closed-date proposal in plain language", () => {
    expect(describeCopilotAction("close_date", { date: "2026-08-14", reason: "Away" })).toBe("Close 2026-08-14 to new bookings (Away).");
  });
});
