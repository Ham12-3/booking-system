import { Resend } from "resend";
import { format } from "date-fns";
import { getEmailEnv } from "@/lib/env";

type MailBooking = { id: string; invitee_name: string; invitee_email: string; starts_at: string; ends_at: string; meeting_url?: string | null; managementToken?: string };

function calendarAttachment(booking: MailBooking, title: string, location: string) {
  const stamp = (date: string) => new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tempo//Booking//EN", "BEGIN:VEVENT", `UID:${booking.id}@tempo`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(booking.starts_at)}`, `DTEND:${stamp(booking.ends_at)}`, `SUMMARY:${title}`, `LOCATION:${booking.meeting_url || location}`, booking.meeting_url ? `URL:${booking.meeting_url}` : "", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
}

export async function sendBookingEmail(kind: "confirmation" | "rescheduled" | "cancelled" | "reminder", booking: MailBooking, event: { title: string; location: string }) {
  const env = getEmailEnv();
  if (env.EMAIL_DELIVERY_ENABLED !== "true" || !env.RESEND_API_KEY) return false;
  const appUrl = env.NEXT_PUBLIC_APP_URL;
  const when = format(new Date(booking.starts_at), "EEEE, MMMM d 'at' h:mm a");
  const management = booking.managementToken ? `${appUrl}/manage/${booking.managementToken}` : appUrl;
  const labels = { confirmation: "Your Tempo booking is confirmed", rescheduled: "Your Tempo booking has changed", cancelled: "Your Tempo booking was cancelled", reminder: "Reminder: your Tempo booking is tomorrow" };
  const resend = new Resend(env.RESEND_API_KEY);
  await resend.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to: booking.invitee_email,
    subject: labels[kind],
    html: `<h1>${labels[kind]}</h1><p>Hi ${booking.invitee_name},</p><p><strong>${event.title}</strong><br/>${when}${event.location ? `<br/>${event.location}` : ""}${booking.meeting_url ? `<br/><a href="${booking.meeting_url}">Join Google Meet</a>` : ""}</p>${kind !== "cancelled" ? `<p><a href="${management}">Manage this booking</a></p>` : ""}`,
    attachments: kind === "cancelled" ? undefined : [{ filename: "tempo-booking.ics", content: Buffer.from(calendarAttachment(booking, event.title, event.location)) }],
  });
  return true;
}
