import { z } from "zod";

const timeSchema = z.string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/)
  .transform((value) => value.slice(0, 5));

export const timeWindowSchema = z.object({
  startTime: timeSchema,
  endTime: timeSchema,
}).refine((value) => value.endTime > value.startTime, { message: "End time must be after start time." });

function addOverlapIssues(windows: Array<{ startTime: string; endTime: string }>, context: z.RefinementCtx, pathPrefix: Array<string | number>) {
  const sorted = windows
    .map((window, index) => ({ ...window, index }))
    .sort((left, right) => left.startTime.localeCompare(right.startTime));
  sorted.forEach((window, index) => {
    if (index > 0 && sorted[index - 1].endTime > window.startTime) {
      context.addIssue({ code: "custom", message: "Availability windows cannot overlap.", path: [...pathPrefix, window.index, "startTime"] });
    }
  });
}

export const eventTypeSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{3,80}$/),
  title: z.string().min(1).max(120),
  description: z.string().max(2000).default(""),
  kind: z.enum(["one_to_one", "group"]),
  location: z.string().max(500).default(""),
  durationMinutes: z.coerce.number().int().min(5).max(480).default(30),
  slotIntervalMinutes: z.coerce.number().int().min(5).max(480).default(30),
  bufferBeforeMinutes: z.coerce.number().int().min(0).max(120).default(0),
  bufferAfterMinutes: z.coerce.number().int().min(0).max(120).default(0),
  minimumNoticeMinutes: z.coerce.number().int().min(0).max(43200).default(120),
  bookingHorizonDays: z.coerce.number().int().min(1).max(365).default(60),
  groupCapacity: z.coerce.number().int().min(2).max(500).default(10),
  isPublished: z.boolean().default(false),
  createGoogleMeet: z.boolean().default(true),
});

export const bookingSchema = z.object({
  startsAt: z.string().datetime(),
  inviteeName: z.string().trim().min(1).max(120),
  inviteeEmail: z.string().email().max(255),
  inviteeNote: z.string().max(2000).default(""),
  inviteeTimezone: z.string().min(1).max(100),
  website: z.string().max(0).optional(),
});

export const hostRescheduleSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: timeSchema,
});

export const availabilitySchema = z.object({
  rules: z.array(z.object({
    weekday: z.number().int().min(0).max(6),
    startTime: timeSchema,
    endTime: timeSchema,
  }).refine((value) => value.endTime > value.startTime, { message: "End time must be after start time." })).max(70),
}).superRefine(({ rules }, context) => {
  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const indexes = rules.map((rule, index) => ({ ...rule, originalIndex: index })).filter((rule) => rule.weekday === weekday);
    const sorted = [...indexes].sort((left, right) => left.startTime.localeCompare(right.startTime));
    sorted.forEach((rule, index) => {
      if (index > 0 && sorted[index - 1].endTime > rule.startTime) context.addIssue({ code: "custom", message: "Availability windows cannot overlap.", path: ["rules", rule.originalIndex, "startTime"] });
    });
  }
});

export const dateAvailabilitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mode: z.enum(["regular", "custom", "closed"]),
  rules: z.array(timeWindowSchema).max(20),
}).superRefine(({ mode, rules }, context) => {
  addOverlapIssues(rules, context, ["rules"]);
  if (mode === "custom" && rules.length === 0) context.addIssue({ code: "custom", message: "Add at least one time window for custom hours.", path: ["rules"] });
  if (mode !== "custom" && rules.length > 0) context.addIssue({ code: "custom", message: "Only custom dates can contain time windows.", path: ["rules"] });
});

export const copilotWeekdayAvailabilitySchema = z.object({
  weekday: z.number().int().min(0).max(6),
  windows: z.array(timeWindowSchema).max(10),
}).superRefine(({ windows }, context) => addOverlapIssues(windows, context, ["windows"]));

export const copilotDateAvailabilitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  windows: z.array(timeWindowSchema).min(1).max(20),
}).superRefine(({ windows }, context) => addOverlapIssues(windows, context, ["windows"]));

export const copilotCloseDateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().max(200).default(""),
});

export const copilotEventTypeSchema = z.object({
  title: z.string().trim().min(1).max(120),
  durationMinutes: z.number().int().min(5).max(480),
  kind: z.enum(["one_to_one", "group"]),
  description: z.string().max(2000).default(""),
});

export const copilotBookingSchema = z.object({
  eventSlug: z.string().regex(/^[a-z0-9-]{3,80}$/),
  startsAt: z.string().datetime(),
  inviteeName: z.string().trim().min(1).max(120),
  inviteeEmail: z.string().email().max(255),
  inviteeNote: z.string().max(2000).default(""),
  inviteeTimezone: z.string().min(1).max(100),
});
