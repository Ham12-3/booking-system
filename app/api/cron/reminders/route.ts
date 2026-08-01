import { NextResponse } from "next/server";
import { addHours } from "date-fns";
import { getEmailEnv, getEnv } from "@/lib/env";
import { sendBookingEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (getEmailEnv().EMAIL_DELIVERY_ENABLED !== "true") return NextResponse.json({ sent: 0, disabled: true });
  if (request.headers.get("authorization") !== `Bearer ${getEnv().CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const now = new Date();
  const { data: bookings, error } = await admin.from("bookings").select("*, event_types(title,location)").eq("status", "confirmed").gte("starts_at", addHours(now, 23).toISOString()).lt("starts_at", addHours(now, 25).toISOString());
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  let sent = 0;
  for (const booking of bookings ?? []) {
    const { data: existing } = await admin.from("notification_deliveries").select("id").eq("booking_id", booking.id).eq("kind", "reminder").maybeSingle();
    if (existing) continue;
    if (await sendBookingEmail("reminder", booking, booking.event_types as { title: string; location: string })) {
      await admin.from("notification_deliveries").insert({ booking_id: booking.id, kind: "reminder" });
      sent += 1;
    }
  }
  return NextResponse.json({ sent });
}
