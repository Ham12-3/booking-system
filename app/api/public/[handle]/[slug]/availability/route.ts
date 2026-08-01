import { NextResponse } from "next/server";
import { availableSlots } from "@/lib/booking-service";
import { slotsByDay } from "@/lib/scheduling";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDirectUser } from "@/lib/direct-auth";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ handle: string; slug: string }> }) {
  try {
    const { handle, slug } = await params;
    const searchParams = new URL(request.url).searchParams;
    const preview = searchParams.get("preview") === "1";
    const fromValue = searchParams.get("from");
    if (fromValue && !/^\d{4}-\d{2}-\d{2}$/.test(fromValue)) return NextResponse.json({ error: "Choose a valid start date." }, { status: 400 });
    const from = fromValue ? new Date(`${fromValue}T12:00:00Z`) : new Date();
    if (Number.isNaN(from.getTime())) return NextResponse.json({ error: "Choose a valid start date." }, { status: 400 });
    const viewerHostId = preview ? await getDirectUser() : null;
    const { event, slots: generatedSlots } = await availableSlots(handle, slug, from, viewerHostId);
    let slots = generatedSlots;
    const remaining: Record<string, number> = {};
    if (event.kind === "group") {
      const { data } = await createAdminClient().from("bookings").select("starts_at").eq("event_type_id", event.id).in("status", ["pending", "confirmed"]);
      const counts = (data ?? []).reduce<Record<string, number>>((acc, booking) => { acc[booking.starts_at] = (acc[booking.starts_at] ?? 0) + 1; return acc; }, {});
      slots.forEach((slot) => { remaining[slot.toISOString()] = Math.max(0, event.group_capacity - (counts[slot.toISOString()] ?? 0)); });
      slots = slots.filter((slot) => remaining[slot.toISOString()] > 0);
    }
    return NextResponse.json({ slots: slotsByDay(slots), remaining });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Availability is unavailable" }, { status: 503 });
  }
}
