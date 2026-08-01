"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { cancelConfirmedBooking, rescheduleConfirmedBooking } from "@/lib/booking-management";
import { availabilitySchema, dateAvailabilitySchema, eventTypeSchema, hostRescheduleSchema } from "@/lib/validators";

export async function saveEventType(formData: FormData) {
  try {
    const hostId = await requireUser();
    const raw = Object.fromEntries(formData);
    const parsed = eventTypeSchema.parse({
      ...raw,
      isPublished: raw.isPublished === "on",
      durationMinutes: raw.durationMinutes,
      slotIntervalMinutes: raw.slotIntervalMinutes,
      groupCapacity: raw.groupCapacity,
      createGoogleMeet: raw.createGoogleMeet === "on",
    });
    const eventId = String(raw.id ?? "");
    const values = {
      host_id: hostId,
      slug: parsed.slug,
      title: parsed.title,
      description: parsed.description,
      kind: parsed.kind,
      location: parsed.location,
      duration_minutes: parsed.durationMinutes,
      slot_interval_minutes: parsed.slotIntervalMinutes,
      buffer_before_minutes: parsed.bufferBeforeMinutes,
      buffer_after_minutes: parsed.bufferAfterMinutes,
      minimum_notice_minutes: parsed.minimumNoticeMinutes,
      booking_horizon_days: parsed.bookingHorizonDays,
      group_capacity: parsed.groupCapacity,
      is_published: parsed.isPublished,
      create_google_meet: parsed.createGoogleMeet,
    };
    const admin = createAdminClient();
    let savedEventId = eventId;
    if (eventId) {
      const { data, error } = await admin.from("event_types").update(values).eq("id", eventId).eq("host_id", hostId).select("id").maybeSingle();
      if (error) throw new Error(error.code === "23505" ? "That public link is already in use." : error.message);
      if (!data) throw new Error("Booking link not found");
    } else {
      const { data, error } = await admin.from("event_types").insert(values).select("id").single();
      if (error) throw new Error(error.code === "23505" ? "That public link is already in use." : error.message);
      savedEventId = data.id;
    }
    revalidatePath("/dashboard");
    if (savedEventId) revalidatePath(`/dashboard/links/${savedEventId}`);
    return { ok: true, message: eventId ? "Booking link updated." : "Booking link created.", eventId: savedEventId };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Booking link could not be saved." };
  }
}

export async function saveAvailability(formData: FormData) {
  const hostId = await requireUser();
  const rules = availabilitySchema.parse({ rules: JSON.parse(String(formData.get("rules") ?? "[]")) }).rules;
  const admin = createAdminClient();
  const { error: removeError } = await admin.from("availability_rules").delete().eq("host_id", hostId);
  if (removeError) throw new Error(removeError.message);
  if (rules.length === 0) {
    revalidatePath("/dashboard");
    return;
  }
  const { error } = await admin.from("availability_rules").insert(rules.map((rule) => ({ host_id: hostId, weekday: rule.weekday, start_time: rule.startTime, end_time: rule.endTime })));
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard");
}

export async function saveBlackout(formData: FormData) {
  const hostId = await requireUser();
  const startsAt = new Date(String(formData.get("startsAt")));
  const endsAt = new Date(String(formData.get("endsAt")));
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) throw new Error("Choose a valid blackout range.");
  const { error } = await createAdminClient().from("blackout_dates").insert({ host_id: hostId, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), reason: String(formData.get("reason") ?? "") });
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard");
}

export async function saveDateAvailability(formData: FormData) {
  const hostId = await requireUser();
  const parsed = dateAvailabilitySchema.parse({
    date: String(formData.get("date") ?? ""),
    mode: String(formData.get("mode") ?? "regular"),
    rules: JSON.parse(String(formData.get("rules") ?? "[]")),
  });
  const admin = createAdminClient();
  const [{ error: removeRulesError }, { error: removeExceptionError }] = await Promise.all([
    admin.from("availability_date_overrides").delete().eq("host_id", hostId).eq("date", parsed.date),
    admin.from("availability_date_exceptions").delete().eq("host_id", hostId).eq("date", parsed.date),
  ]);
  if (removeRulesError) throw new Error(removeRulesError.message);
  if (removeExceptionError) throw new Error(removeExceptionError.message);
  if (parsed.mode === "closed") {
    const { error } = await admin.from("availability_date_exceptions").insert({ host_id: hostId, date: parsed.date });
    if (error) throw new Error(error.message);
  } else if (parsed.mode === "custom") {
    const { error } = await admin.from("availability_date_overrides").insert(parsed.rules.map((rule) => ({ host_id: hostId, date: parsed.date, start_time: rule.startTime, end_time: rule.endTime })));
    if (error) throw new Error(error.message);
  }
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/links/[id]", "page");
}

export async function cancelHostBooking(bookingId: string) {
  const hostId = await requireUser();
  const { data } = await createAdminClient().from("bookings").select("id").eq("id", bookingId).eq("host_id", hostId).maybeSingle();
  if (!data) throw new Error("Booking not found");
  await cancelConfirmedBooking(bookingId);
  revalidatePath("/dashboard");
}

export async function rescheduleHostBooking(bookingId: string, formData: FormData) {
  try {
    const hostId = await requireUser();
    const parsed = hostRescheduleSchema.parse({ date: String(formData.get("date") ?? ""), time: String(formData.get("time") ?? "") });
    const message = await rescheduleConfirmedBooking(bookingId, hostId, parsed.date, parsed.time);
    revalidatePath("/dashboard");
    return { ok: true, message };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Booking could not be rescheduled." };
  }
}
