import { NextResponse } from "next/server";
import { hashOpaqueToken } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { reservePublicBooking } from "@/lib/booking-service";
import { bookingSchema } from "@/lib/validators";
import { getEnv } from "@/lib/env";
import { deleteCalendarEvent, getCalendarConnection } from "@/lib/calendar";
import { sendBookingEmail } from "@/lib/email";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const body = bookingSchema.parse(await request.json());
    const admin = createAdminClient();
    const { data: booking } = await admin.from("bookings").select("*, event_types(slug), profiles!bookings_host_id_fkey(handle)").eq("management_token_hash", hashOpaqueToken(token)).maybeSingle();
    if (!booking || booking.status !== "confirmed") throw new Error("Booking is unavailable for rescheduling");
    if (new Date(booking.starts_at) <= new Date()) throw new Error("Past bookings cannot be rescheduled");
    const profile = booking.profiles as { handle: string } | null;
    const event = booking.event_types as { slug: string } | null;
    if (!profile || !event) throw new Error("Booking details are incomplete");
    const next = await reservePublicBooking({ handle: profile.handle, slug: event.slug, startsAt: body.startsAt, inviteeName: booking.invitee_name, inviteeEmail: booking.invitee_email, inviteeNote: booking.invitee_note, inviteeTimezone: body.inviteeTimezone });
    await admin.from("bookings").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", booking.id);
    if (booking.google_event_id) {
      const connection = await getCalendarConnection(booking.host_id);
      if (connection) await deleteCalendarEvent(connection, booking.google_event_id);
    }
    await sendBookingEmail("rescheduled", booking, { title: event.slug, location: "" });
    return NextResponse.json({ managementUrl: `${getEnv().NEXT_PUBLIC_APP_URL}/manage/${next.managementToken}` });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to reschedule" }, { status: 400 });
  }
}
