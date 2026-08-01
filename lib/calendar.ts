import crypto from "node:crypto";
import { decrypt } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { BusyInterval } from "@/lib/types";

type Connection = { id: string; user_id: string; calendar_id: string; encrypted_refresh_token: string; status: "connected" | "reconnect_required" };

export async function getCalendarConnection(hostId: string) {
  const { data, error } = await createAdminClient().from("calendar_connections").select("*").eq("user_id", hostId).maybeSingle();
  if (error) throw error;
  return data as Connection | null;
}

async function getAccessToken(connection: Connection) {
  const env = getEnv();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: decrypt(connection.encrypted_refresh_token),
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (!response.ok) {
    await createAdminClient().from("calendar_connections").update({ status: "reconnect_required" }).eq("id", connection.id);
    throw new Error("Google Calendar needs reconnecting");
  }
  const result = await response.json() as { access_token: string };
  return result.access_token;
}

export async function getBusyIntervals(connection: Connection, from: Date, to: Date): Promise<BusyInterval[]> {
  const token = await getAccessToken(connection);
  const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: connection.calendar_id }] }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not read Google Calendar availability");
  const payload = await response.json() as { calendars: Record<string, { busy: Array<{ start: string; end: string }> }> };
  return (payload.calendars[connection.calendar_id]?.busy ?? []).map((item) => ({ startsAt: new Date(item.start), endsAt: new Date(item.end) }));
}

export async function verifyCalendarConnection(hostId: string) {
  const connection = await getCalendarConnection(hostId);
  if (!connection || connection.status !== "connected") return false;
  try {
    await getAccessToken(connection);
    return true;
  } catch {
    return false;
  }
}

export async function createCalendarEvent(connection: Connection, booking: { id: string; starts_at: string; ends_at: string; invitee_name: string; invitee_email: string }, event: { title: string; description: string; location: string; create_google_meet?: boolean }) {
  const token = await getAccessToken(connection);
  const endpoint = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(connection.calendar_id)}/events`);
  endpoint.searchParams.set("sendUpdates", "all");
  if (event.create_google_meet !== false) endpoint.searchParams.set("conferenceDataVersion", "1");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: `Tempo: ${event.title}`,
      description: `${event.description}\n\nBooked through Tempo for ${booking.invitee_name}.`,
      location: event.location || undefined,
      start: { dateTime: booking.starts_at },
      end: { dateTime: booking.ends_at },
      attendees: [{ email: booking.invitee_email, displayName: booking.invitee_name }],
      conferenceData: event.create_google_meet === false ? undefined : { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } },
      extendedProperties: { private: { tempo_booking_id: booking.id } },
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not create Google Calendar event");
  const created = await response.json() as { id: string; hangoutLink?: string; conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> } };
  const meetingUrl = created.hangoutLink ?? created.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === "video")?.uri ?? null;
  return { id: created.id, meetingUrl };
}

export async function deleteCalendarEvent(connection: Connection, eventId: string) {
  const token = await getAccessToken(connection);
  const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(connection.calendar_id)}/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok && response.status !== 404) throw new Error("Could not remove Google Calendar event");
}

export async function updateCalendarEvent(connection: Connection, eventId: string, booking: { starts_at: string; ends_at: string; invitee_name: string; invitee_email: string }, event: { title: string; description: string; location: string }) {
  const token = await getAccessToken(connection);
  const endpoint = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(connection.calendar_id)}/events/${encodeURIComponent(eventId)}`);
  endpoint.searchParams.set("sendUpdates", "all");
  endpoint.searchParams.set("conferenceDataVersion", "1");
  const response = await fetch(endpoint, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: `Tempo: ${event.title}`,
      description: `${event.description}\n\nBooked through Tempo for ${booking.invitee_name}.`,
      location: event.location || undefined,
      start: { dateTime: booking.starts_at },
      end: { dateTime: booking.ends_at },
      attendees: [{ email: booking.invitee_email, displayName: booking.invitee_name }],
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not update the Google Calendar event");
}
