import {
  copilotBookingSchema,
  copilotCloseDateSchema,
  copilotDateAvailabilitySchema,
  copilotEventTypeSchema,
  copilotWeekdayAvailabilitySchema,
} from "@/lib/validators";

export type CopilotActionType = "create_event_type" | "update_availability" | "set_date_availability" | "close_date" | "create_booking";

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function parseCopilotPayload(actionType: CopilotActionType, payload: unknown) {
  switch (actionType) {
    case "create_event_type": return copilotEventTypeSchema.parse(payload);
    case "update_availability": return copilotWeekdayAvailabilitySchema.parse(payload);
    case "set_date_availability": return copilotDateAvailabilitySchema.parse(payload);
    case "close_date": return copilotCloseDateSchema.parse(payload);
    case "create_booking": return copilotBookingSchema.parse(payload);
  }
}

export function describeCopilotAction(actionType: CopilotActionType, payload: unknown) {
  const parsed = parseCopilotPayload(actionType, payload);
  if (actionType === "create_event_type") {
    const event = parsed as ReturnType<typeof copilotEventTypeSchema.parse>;
    return `Create a ${event.durationMinutes}-minute ${event.kind === "group" ? "group" : "one-to-one"} link called “${event.title}” as a draft.`;
  }
  if (actionType === "update_availability") {
    const availability = parsed as ReturnType<typeof copilotWeekdayAvailabilitySchema.parse>;
    const windows = availability.windows.length ? availability.windows.map((window) => `${window.startTime}–${window.endTime}`).join(", ") : "closed";
    return `Replace recurring ${dayNames[availability.weekday]} hours with ${windows}.`;
  }
  if (actionType === "set_date_availability") {
    const availability = parsed as ReturnType<typeof copilotDateAvailabilitySchema.parse>;
    return `Use ${availability.windows.map((window) => `${window.startTime}–${window.endTime}`).join(", ")} on ${availability.date} only.`;
  }
  if (actionType === "close_date") {
    const exception = parsed as ReturnType<typeof copilotCloseDateSchema.parse>;
    return `Close ${exception.date} to new bookings${exception.reason ? ` (${exception.reason})` : ""}.`;
  }
  const booking = parsed as ReturnType<typeof copilotBookingSchema.parse>;
  return `Book ${booking.inviteeName} into ${booking.eventSlug} at ${booking.startsAt}.`;
}
