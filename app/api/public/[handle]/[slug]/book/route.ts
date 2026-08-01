import { NextResponse } from "next/server";
import { reservePublicBooking } from "@/lib/booking-service";
import { bookingSchema } from "@/lib/validators";
import { getEnv } from "@/lib/env";
import { allowPublicBooking } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ handle: string; slug: string }> }) {
  try {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    if (!allowPublicBooking(forwarded)) return NextResponse.json({ error: "Too many booking attempts. Please try again shortly." }, { status: 429 });
    const body = bookingSchema.parse(await request.json());
    if (body.website) return NextResponse.json({ error: "Unable to book" }, { status: 400 });
    const { handle, slug } = await params;
    const result = await reservePublicBooking({ handle, slug, startsAt: body.startsAt, inviteeName: body.inviteeName, inviteeEmail: body.inviteeEmail, inviteeNote: body.inviteeNote, inviteeTimezone: body.inviteeTimezone });
    return NextResponse.json({ bookingId: result.booking.id, managementUrl: `${getEnv().NEXT_PUBLIC_APP_URL}/manage/${result.managementToken}`, meetingUrl: result.booking.meeting_url }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to book" }, { status: 400 });
  }
}
