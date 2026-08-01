import { NextResponse } from "next/server";
import { hashOpaqueToken } from "@/lib/crypto";
import { cancelConfirmedBooking } from "@/lib/booking-management";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const admin = createAdminClient();
    const { data: booking } = await admin.from("bookings").select("id").eq("management_token_hash", hashOpaqueToken(token)).maybeSingle();
    if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    return NextResponse.json({ message: await cancelConfirmedBooking(booking.id) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to cancel booking" }, { status: 400 });
  }
}
