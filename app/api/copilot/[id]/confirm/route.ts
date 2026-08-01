import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { reservePublicBooking } from "@/lib/booking-service";
import { describeCopilotAction, parseCopilotPayload, type CopilotActionType } from "@/lib/copilot-actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { eventTypeSchema } from "@/lib/validators";

export const runtime = "nodejs";

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 70) || "new-event";
}

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const hostId = await requireUser();
    const { id } = await params;
    const admin = createAdminClient();
    const { data: draft, error: draftError } = await admin
      .from("ai_action_drafts")
      .select("*")
      .eq("id", id)
      .eq("host_id", hostId)
      .is("confirmed_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (draftError) throw draftError;
    if (!draft) return NextResponse.json({ error: "This proposal expired or was already applied." }, { status: 404 });

    const actionType = draft.action_type as CopilotActionType;
    const payload = parseCopilotPayload(actionType, draft.payload);

    if (actionType === "create_event_type") {
      const eventDraft = payload as { title: string; durationMinutes: number; kind: "one_to_one" | "group"; description: string };
      const parsed = eventTypeSchema.parse({
        slug: slugify(eventDraft.title),
        title: eventDraft.title,
        description: eventDraft.description,
        kind: eventDraft.kind,
        durationMinutes: eventDraft.durationMinutes,
        slotIntervalMinutes: eventDraft.durationMinutes,
        groupCapacity: 10,
        isPublished: false,
      });
      const { error } = await admin.from("event_types").insert({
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
        is_published: false,
        create_google_meet: parsed.createGoogleMeet,
      });
      if (error) throw error;
    } else if (actionType === "update_availability") {
      const availability = payload as { weekday: number; windows: Array<{ startTime: string; endTime: string }> };
      const { error: removeError } = await admin.from("availability_rules").delete().eq("host_id", hostId).eq("weekday", availability.weekday);
      if (removeError) throw removeError;
      if (availability.windows.length) {
        const { error } = await admin.from("availability_rules").insert(availability.windows.map((window) => ({
          host_id: hostId,
          weekday: availability.weekday,
          start_time: window.startTime,
          end_time: window.endTime,
        })));
        if (error) throw error;
      }
    } else if (actionType === "set_date_availability") {
      const availability = payload as { date: string; windows: Array<{ startTime: string; endTime: string }> };
      const [{ error: removeRulesError }, { error: removeExceptionError }] = await Promise.all([
        admin.from("availability_date_overrides").delete().eq("host_id", hostId).eq("date", availability.date),
        admin.from("availability_date_exceptions").delete().eq("host_id", hostId).eq("date", availability.date),
      ]);
      if (removeRulesError) throw removeRulesError;
      if (removeExceptionError) throw removeExceptionError;
      const { error } = await admin.from("availability_date_overrides").insert(availability.windows.map((window) => ({
        host_id: hostId,
        date: availability.date,
        start_time: window.startTime,
        end_time: window.endTime,
      })));
      if (error) throw error;
    } else if (actionType === "close_date") {
      const exception = payload as { date: string; reason: string };
      const { error: removeError } = await admin.from("availability_date_overrides").delete().eq("host_id", hostId).eq("date", exception.date);
      if (removeError) throw removeError;
      const { error } = await admin.from("availability_date_exceptions").upsert({ host_id: hostId, date: exception.date, reason: exception.reason }, { onConflict: "host_id,date" });
      if (error) throw error;
    } else if (actionType === "create_booking") {
      const booking = payload as { eventSlug: string; startsAt: string; inviteeName: string; inviteeEmail: string; inviteeNote: string; inviteeTimezone: string };
      const { data: profile, error } = await admin.from("profiles").select("handle").eq("id", hostId).single();
      if (error || !profile) throw error ?? new Error("Host profile is unavailable");
      await reservePublicBooking({
        handle: profile.handle,
        slug: booking.eventSlug,
        startsAt: booking.startsAt,
        inviteeName: booking.inviteeName,
        inviteeEmail: booking.inviteeEmail,
        inviteeNote: booking.inviteeNote,
        inviteeTimezone: booking.inviteeTimezone,
      });
    }

    const { error: confirmError } = await admin.from("ai_action_drafts").update({ confirmed_at: new Date().toISOString() }).eq("id", id).eq("host_id", hostId);
    if (confirmError) throw confirmError;
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/links/[id]", "page");
    return NextResponse.json({ message: `Applied: ${describeCopilotAction(actionType, payload)}` });
  } catch (error) {
    console.error("Copilot confirmation failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to apply this proposal." }, { status: 400 });
  }
}
