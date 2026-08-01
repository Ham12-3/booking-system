import { addDays } from "date-fns";
import { createOpaqueToken, hashOpaqueToken } from "@/lib/crypto";
import { createCalendarEvent, getBusyIntervals, getCalendarConnection } from "@/lib/calendar";
import { sendBookingEmail } from "@/lib/email";
import { generateSlots } from "@/lib/scheduling";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AvailabilityRule, Booking, DateAvailabilityException, DateAvailabilityOverride, EventType } from "@/lib/types";

export async function getPublicEvent(handle: string, slug: string, viewerHostId?: string | null) {
  const admin = createAdminClient();
  const { data: host, error: hostError } = await admin.from("profiles").select("id, handle, full_name, timezone").eq("handle", handle).maybeSingle();
  if (hostError || !host) return null;
  let query = admin.from("event_types").select("*").eq("host_id", host.id).eq("slug", slug);
  if (viewerHostId !== host.id) query = query.eq("is_published", true);
  const { data: event, error } = await query.maybeSingle();
  if (error || !event) return null;
  return { host, event: event as EventType };
}

export async function availableSlots(handle: string, slug: string, from = new Date(), viewerHostId?: string | null) {
  const record = await getPublicEvent(handle, slug, viewerHostId);
  if (!record) throw new Error("This booking page is unavailable");
  const { host, event } = record;
  const now = new Date();
  if (Number.isNaN(from.getTime())) throw new Error("The requested date is invalid");
  if (from < addDays(now, -1) || from > addDays(now, event.booking_horizon_days)) {
    return { event, host, slots: [] };
  }
  const admin = createAdminClient();
  const [{ data: rules }, { data: dateOverrides }, { data: dateExceptions }, { data: blackouts }, { data: bookings }, connection] = await Promise.all([
    admin.from("availability_rules").select("weekday,start_time,end_time").eq("host_id", host.id),
    admin.from("availability_date_overrides").select("date,start_time,end_time").eq("host_id", host.id).gte("date", from.toISOString().slice(0, 10)),
    admin.from("availability_date_exceptions").select("date,reason").eq("host_id", host.id).gte("date", from.toISOString().slice(0, 10)),
    admin.from("blackout_dates").select("starts_at,ends_at").eq("host_id", host.id).gte("ends_at", from.toISOString()),
    admin.from("bookings").select("starts_at,ends_at,event_type_id").eq("host_id", host.id).in("status", ["pending", "confirmed"]).gte("ends_at", from.toISOString()),
    getCalendarConnection(host.id),
  ]);
  if (!connection || connection.status !== "connected") throw new Error("The host calendar is temporarily unavailable");
  const until = addDays(from, Math.min(event.booking_horizon_days, 14));
  const googleBusy = await getBusyIntervals(connection, from, until);
  const tempoBusy = (bookings ?? []).filter((item) => event.kind === "one_to_one" || item.event_type_id !== event.id).map((item) => ({ startsAt: new Date(item.starts_at), endsAt: new Date(item.ends_at) }));
  const blackoutBusy = (blackouts ?? []).map((item) => ({ startsAt: new Date(item.starts_at), endsAt: new Date(item.ends_at) }));
  return { event, host, slots: generateSlots({ event, rules: (rules ?? []) as AvailabilityRule[], dateOverrides: (dateOverrides ?? []) as DateAvailabilityOverride[], dateExceptions: (dateExceptions ?? []) as DateAvailabilityException[], busy: [...googleBusy, ...tempoBusy, ...blackoutBusy], from, timezone: host.timezone }) };
}

export async function reservePublicBooking({ handle, slug, startsAt, inviteeName, inviteeEmail, inviteeNote, inviteeTimezone }: {
  handle: string; slug: string; startsAt: string; inviteeName: string; inviteeEmail: string; inviteeNote: string; inviteeTimezone: string;
}) {
  const availability = await availableSlots(handle, slug, new Date(startsAt));
  const requested = new Date(startsAt);
  if (!availability.slots.some((slot) => slot.getTime() === requested.getTime())) throw new Error("That time just became unavailable. Please choose another slot.");
  const token = createOpaqueToken();
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("reserve_booking", {
    p_event_type_id: availability.event.id,
    p_starts_at: requested.toISOString(),
    p_invitee_name: inviteeName,
    p_invitee_email: inviteeEmail,
    p_invitee_note: inviteeNote,
    p_invitee_timezone: inviteeTimezone,
    p_management_token_hash: hashOpaqueToken(token),
  });
  if (error || !data) throw new Error(error?.message ?? "Could not reserve booking");
  const booking = data as Booking;
  try {
    const connection = await getCalendarConnection(availability.host.id);
    if (!connection || connection.status !== "connected") throw new Error("Host calendar is unavailable");
    let calendarEventId: string | null = null;
    let meetingUrl: string | null = null;
    if (availability.event.kind === "group") {
      const { data: existing } = await admin.from("bookings").select("google_event_id,meeting_url").eq("event_type_id", availability.event.id).eq("starts_at", booking.starts_at).not("google_event_id", "is", null).limit(1).maybeSingle();
      calendarEventId = existing?.google_event_id ?? null;
      meetingUrl = existing?.meeting_url ?? null;
    }
    if (!calendarEventId) {
      const created = await createCalendarEvent(connection, booking, availability.event);
      calendarEventId = created.id;
      meetingUrl = created.meetingUrl;
    }
    const confirmedBooking = { ...booking, status: "confirmed" as const, google_event_id: calendarEventId, meeting_url: meetingUrl };
    await admin.from("bookings").update({ status: "confirmed", google_event_id: calendarEventId, meeting_url: meetingUrl }).eq("id", booking.id);
    const delivered = await sendBookingEmail("confirmation", { ...confirmedBooking, managementToken: token }, availability.event);
    if (delivered) await admin.from("notification_deliveries").insert({ booking_id: booking.id, kind: "confirmation" });
    return { booking: confirmedBooking, managementToken: token };
  } catch (error) {
    await admin.from("bookings").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", booking.id);
    throw error;
  }
}
