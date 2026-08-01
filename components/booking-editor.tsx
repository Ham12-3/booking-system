"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type BookingRecord = {
  id: string;
  inviteeName: string;
  startsAt: string;
  endsAt: string;
  title: string;
  meetingUrl?: string | null;
};

function localParts(startsAt: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(startsAt));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${value("year")}-${value("month")}-${value("day")}`, time: `${value("hour")}:${value("minute")}` };
}

function displayTime(startsAt: string, endsAt: string, timezone: string) {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(startsAt));
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  return `${date}, ${time.format(new Date(startsAt))}-${time.format(new Date(endsAt))}`;
}

export function BookingEditor({ booking, timezone, rescheduleAction, cancelAction }: {
  booking: BookingRecord;
  timezone: string;
  rescheduleAction: (bookingId: string, formData: FormData) => Promise<{ ok: boolean; message: string }>;
  cancelAction: (bookingId: string) => void | Promise<void>;
}) {
  const router = useRouter();
  const initial = localParts(booking.startsAt, timezone);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function reschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set("date", date);
    formData.set("time", time);
    setSaving(true);
    setMessage("Checking availability and updating the meeting...");
    const result = await rescheduleAction(booking.id, formData);
    setSaving(false);
    setMessage(result.message);
    if (result.ok) {
      setOpen(false);
      router.refresh();
    }
  }

  return <article className={`booking-entry ${open ? "is-editing" : ""}`}>
    <div className="booking-entry-person"><h3>{booking.inviteeName}</h3><p>{booking.title}</p>{booking.meetingUrl && <a href={booking.meetingUrl} target="_blank" rel="noreferrer">Join Google Meet ↗</a>}</div>
    <time dateTime={booking.startsAt}>{displayTime(booking.startsAt, booking.endsAt, timezone)}<small>{timezone}</small></time>
    <div className="booking-entry-actions"><button type="button" onClick={() => { setOpen((current) => !current); setMessage(""); }}>{open ? "Close editor" : "Reschedule"}</button><form action={cancelAction.bind(null, booking.id)}><button type="submit">Cancel</button></form></div>
    {open && <form className="booking-reschedule" onSubmit={reschedule}>
      <div><p className="ledger-kicker">Move this booking</p><strong>Choose a new start in {timezone}.</strong><span>Tempo checks the booking link’s duration, buffers, notice period, availability windows, other bookings, and Google Calendar before moving it.</span></div>
      <label>Date<input type="date" value={date} required onChange={(event) => setDate(event.target.value)} /></label>
      <label>Start time<input type="time" step="300" value={time} required onChange={(event) => setTime(event.target.value)} /></label>
      <button className="ledger-button" type="submit" disabled={saving}>{saving ? "Moving..." : "Move meeting"}</button>
      {message && <p className={message.startsWith("Moved") ? "is-success" : ""}>{message}</p>}
    </form>}
  </article>;
}
