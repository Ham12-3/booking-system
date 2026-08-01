import { addMinutes } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { availableSlots } from "@/lib/booking-service";
import { deleteCalendarEvent, getCalendarConnection, updateCalendarEvent } from "@/lib/calendar";
import { sendBookingEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export async function cancelConfirmedBooking(bookingId: string) {
  const admin = createAdminClient();
  const { data: booking, error } = await admin.from("bookings").select("*, event_types(*)").eq("id", bookingId).maybeSingle();
  if (error || !booking) throw new Error("Booking not found");
  if (booking.status === "cancelled") return "This booking is already cancelled.";
  if (new Date(booking.starts_at) <= new Date()) throw new Error("Past bookings cannot be cancelled here.");
  await admin.from("bookings").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", booking.id);
  const event = booking.event_types as { kind: string; title: string; location: string };
  if (event.kind === "one_to_one" && booking.google_event_id) {
    const connection = await getCalendarConnection(booking.host_id);
    if (connection) await deleteCalendarEvent(connection, booking.google_event_id);
  }
  const delivered = await sendBookingEmail("cancelled", booking, event);
  if (delivered) await admin.from("notification_deliveries").upsert({ booking_id: booking.id, kind: "cancelled" }, { onConflict: "booking_id,kind" });
  return "The booking has been cancelled.";
}

export async function rescheduleConfirmedBooking(bookingId: string, hostId: string, date: string, time: string) {
  const admin = createAdminClient();
  const { data: booking, error } = await admin
    .from("bookings")
    .select("*, event_types(*), profiles!bookings_host_id_fkey(handle,timezone)")
    .eq("id", bookingId)
    .eq("host_id", hostId)
    .maybeSingle();
  if (error || !booking) throw new Error("Booking not found");
  if (booking.status !== "confirmed") throw new Error("Only confirmed bookings can be rescheduled");
  if (new Date(booking.starts_at) <= new Date()) throw new Error("Past bookings cannot be rescheduled");

  const event = booking.event_types as { slug: string; title: string; description: string; location: string; duration_minutes: number; kind: string } | null;
  const profile = booking.profiles as { handle: string; timezone: string } | null;
  if (!event || !profile) throw new Error("Booking details are incomplete");
  if (event.kind === "group") throw new Error("Group attendees cannot be moved individually yet");
  if (!booking.google_event_id) throw new Error("This booking is missing its Google Calendar event. Reconnect the calendar before moving it");
  const nextStart = fromZonedTime(`${date}T${time}:00`, profile.timezone);
  if (Number.isNaN(nextStart.getTime()) || nextStart <= new Date()) throw new Error("Choose a future date and time");

  const availability = await availableSlots(profile.handle, event.slug, nextStart);
  if (!availability.slots.some((slot) => slot.getTime() === nextStart.getTime())) {
    throw new Error("That time is not available for this booking link");
  }
  const nextEnd = addMinutes(nextStart, event.duration_minutes);
  const nextBooking = { ...booking, starts_at: nextStart.toISOString(), ends_at: nextEnd.toISOString() };
  const connection = await getCalendarConnection(hostId);
  if (!connection || connection.status !== "connected") throw new Error("Reconnect Google Calendar before rescheduling");

  await updateCalendarEvent(connection, booking.google_event_id, nextBooking, event);
  const { error: updateError } = await admin.from("bookings").update({ starts_at: nextBooking.starts_at, ends_at: nextBooking.ends_at, cancelled_at: null }).eq("id", booking.id).eq("host_id", hostId);
  if (updateError) {
    try { await updateCalendarEvent(connection, booking.google_event_id, booking, event); } catch { /* Preserve the original database error. */ }
    throw new Error(updateError.message);
  }

  const delivered = await sendBookingEmail("rescheduled", nextBooking, event);
  if (delivered) await admin.from("notification_deliveries").upsert({ booking_id: booking.id, kind: "rescheduled", sent_at: new Date().toISOString() }, { onConflict: "booking_id,kind" });
  return `Moved to ${date} at ${time}.`;
}
