"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";

export function ManageBooking({ token, startsAt, eventTitle, meetingUrl }: { token: string; startsAt: string; eventTitle: string; meetingUrl?: string | null }) {
  const [message, setMessage] = useState("");
  async function cancel() { const response = await fetch(`/api/bookings/${token}/cancel`, { method: "POST" }); const body = await response.json(); setMessage(body.message ?? body.error ?? "Unable to cancel."); }
  return <section className="booking-record"><div><p className="record-label">Booked time</p><h2>{eventTitle}</h2><time dateTime={startsAt}>{new Date(startsAt).toLocaleString()}</time>{meetingUrl && <a className="meeting-link" href={meetingUrl} target="_blank" rel="noreferrer">Join Google Meet <ExternalLink size={14} /></a>}</div><div className="record-actions"><p>A change of plans is fine. Cancelling releases this time for someone else.</p><button type="button" onClick={cancel}>Cancel booking</button>{message && <p className="record-message">{message}</p>}</div></section>;
}
