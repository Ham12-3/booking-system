import { createHash } from "node:crypto";
import OpenAI from "openai";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { describeCopilotAction, parseCopilotPayload, type CopilotActionType } from "@/lib/copilot-actions";
import { getEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const timeWindow = {
  type: "object",
  additionalProperties: false,
  properties: {
    startTime: { type: "string", description: "24-hour local time in HH:MM format." },
    endTime: { type: "string", description: "24-hour local time in HH:MM format." },
  },
  required: ["startTime", "endTime"],
} as const;

const tools = [
  {
    type: "function" as const,
    name: "draft_event_type",
    strict: true,
    description: "Prepare a new unpublished booking link. This only creates a reviewable draft.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: { type: "string" },
        durationMinutes: { type: "integer", minimum: 5, maximum: 480 },
        kind: { type: "string", enum: ["one_to_one", "group"] },
        description: { type: "string" },
      },
      required: ["title", "durationMinutes", "kind", "description"],
    },
  },
  {
    type: "function" as const,
    name: "draft_weekday_availability",
    strict: true,
    description: "Replace every future occurrence of one weekday with zero or more recurring booking windows. Sunday is 0 and Saturday is 6. This only creates a reviewable draft.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        weekday: { type: "integer", minimum: 0, maximum: 6 },
        windows: { type: "array", items: timeWindow, maxItems: 10 },
      },
      required: ["weekday", "windows"],
    },
  },
  {
    type: "function" as const,
    name: "draft_date_availability",
    strict: true,
    description: "Set one or more custom booking windows for one calendar date, replacing its recurring weekday hours. This only creates a reviewable draft.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        date: { type: "string", description: "Calendar date in YYYY-MM-DD format." },
        windows: { type: "array", items: timeWindow, minItems: 1, maxItems: 20 },
      },
      required: ["date", "windows"],
    },
  },
  {
    type: "function" as const,
    name: "draft_close_date",
    strict: true,
    description: "Close one calendar date to all new bookings without changing the recurring weekday schedule. This only creates a reviewable draft.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        date: { type: "string", description: "Calendar date in YYYY-MM-DD format." },
        reason: { type: "string" },
      },
      required: ["date", "reason"],
    },
  },
  {
    type: "function" as const,
    name: "draft_booking",
    strict: true,
    description: "Prepare a host-created booking for an existing published event link. Availability is rechecked after confirmation.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        eventSlug: { type: "string" },
        startsAt: { type: "string", description: "ISO 8601 timestamp with timezone offset." },
        inviteeName: { type: "string" },
        inviteeEmail: { type: "string" },
        inviteeNote: { type: "string" },
        inviteeTimezone: { type: "string" },
      },
      required: ["eventSlug", "startsAt", "inviteeName", "inviteeEmail", "inviteeNote", "inviteeTimezone"],
    },
  },
];

const actionByTool: Record<string, CopilotActionType> = {
  draft_event_type: "create_event_type",
  draft_weekday_availability: "update_availability",
  draft_date_availability: "set_date_availability",
  draft_close_date: "close_date",
  draft_booking: "create_booking",
};

export async function POST(request: Request) {
  try {
    const hostId = await requireUser();
    const body = await request.json() as { message?: string };
    const message = body.message?.trim();
    if (!message) return NextResponse.json({ error: "Tell Tempo what you want to change." }, { status: 400 });
    if (message.length > 2000) return NextResponse.json({ error: "Keep the request under 2,000 characters." }, { status: 400 });

    const admin = createAdminClient();
    const [{ data: profile }, { data: events }, { data: rules }, { data: overrides }, { data: exceptions }] = await Promise.all([
      admin.from("profiles").select("timezone").eq("id", hostId).single(),
      admin.from("event_types").select("title,slug,kind,duration_minutes,is_published,booking_horizon_days").eq("host_id", hostId),
      admin.from("availability_rules").select("weekday,start_time,end_time").eq("host_id", hostId).order("weekday"),
      admin.from("availability_date_overrides").select("date,start_time,end_time").eq("host_id", hostId).gte("date", new Date().toISOString().slice(0, 10)).limit(100),
      admin.from("availability_date_exceptions").select("date,reason").eq("host_id", hostId).gte("date", new Date().toISOString().slice(0, 10)).limit(100),
    ]);

    const client = new OpenAI({ apiKey: getEnv().OPENAI_API_KEY });
    const response = await client.responses.create({
      model: "gpt-5.6-sol",
      reasoning: { effort: "low" },
      text: { verbosity: "low" },
      safety_identifier: createHash("sha256").update(`tempo:${hostId}`).digest("hex"),
      input: [
        {
          role: "system",
          content: `You are Tempo, a scheduling operator inside a booking application. Today is ${new Date().toISOString().slice(0, 10)}. The host timezone is ${profile?.timezone ?? "Europe/London"}. Interpret relative dates in that timezone. Answer questions directly. When the user asks to change scheduling data, call exactly one draft tool and do not claim the change has already happened. Ask one concise follow-up only when a required date, time, link, or invitee detail is genuinely missing. Recurring weekday changes apply to every future occurrence; date tools affect one date only. Existing links: ${JSON.stringify(events ?? [])}. Recurring hours: ${JSON.stringify(rules ?? [])}. Custom dates: ${JSON.stringify(overrides ?? [])}. Closed dates: ${JSON.stringify(exceptions ?? [])}.`,
        },
        { role: "user", content: message },
      ],
      tools,
    });

    const call = response.output.find((item) => item.type === "function_call");
    if (!call || call.type !== "function_call") {
      return NextResponse.json({ message: response.output_text || "I can set recurring hours, change one date, close a date, create a link, or prepare a booking." });
    }

    const actionType = actionByTool[call.name];
    if (!actionType) throw new Error("Unsupported scheduling action");
    const payload = parseCopilotPayload(actionType, JSON.parse(call.arguments));
    const summary = describeCopilotAction(actionType, payload);
    const { data: draft, error } = await admin
      .from("ai_action_drafts")
      .insert({ host_id: hostId, action_type: actionType, payload })
      .select("id,action_type,payload,expires_at")
      .single();
    if (error) throw error;

    return NextResponse.json({
      message: "I’ve prepared the change. Review it before it touches your calendar.",
      draft: { id: draft.id, actionType: draft.action_type, payload: draft.payload, expiresAt: draft.expires_at, summary },
    });
  } catch (error) {
    console.error("Copilot request failed", error);
    return NextResponse.json({ error: "Tempo could not prepare that change. Check the details and try again." }, { status: 400 });
  }
}
