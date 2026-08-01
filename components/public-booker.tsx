"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type Props = { handle: string; slug: string; event: { title: string; description: string; duration_minutes: number; location: string; kind: string; group_capacity: number; booking_horizon_days: number }; host: { full_name: string; timezone: string }; preview?: boolean };
type SlotResponse = { slots: Record<string, string[]>; remaining: Record<string, number> };

export function PublicBooker({ handle, slug, event, preview = false }: Props) {
  const [availability, setAvailability] = useState<SlotResponse>({ slots: {}, remaining: {} });
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState<{ managementUrl: string; meetingUrl?: string | null } | null>(null);
  const [timezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [anchor, setAnchor] = useState(() => new Date().toISOString().slice(0, 10));

  const maxDate = useMemo(() => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + event.booking_horizon_days);
    return date.toISOString().slice(0, 10);
  }, [event.booking_horizon_days, today]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ from: anchor });
    if (preview) query.set("preview", "1");
    fetch(`/api/public/${handle}/${slug}/availability?${query}`, { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setAvailability(body);
      setLoading(false);
    }).catch((reason) => {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError(reason.message);
      setLoading(false);
    });
    return () => controller.abort();
  }, [anchor, handle, preview, slug]);

  const days = useMemo(() => Object.entries(availability.slots), [availability]);
  const rangeEnd = useMemo(() => {
    const date = new Date(`${anchor}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 13);
    return date.toISOString().slice(0, 10) > maxDate ? maxDate : date.toISOString().slice(0, 10);
  }, [anchor, maxDate]);

  function moveRange(daysToMove: number) {
    const date = new Date(`${anchor}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + daysToMove);
    const next = date.toISOString().slice(0, 10);
    navigateTo(next < today ? today : next > maxDate ? maxDate : next);
  }
  function navigateTo(date: string) {
    setLoading(true);
    setError("");
    setSelected("");
    setAnchor(date);
  }
  async function submit(formData: FormData) {
    if (!selected) return setError("Choose a time first.");
    setError("");
    const response = await fetch(`/api/public/${handle}/${slug}/book`, { method: "POST", body: JSON.stringify({ startsAt: selected, inviteeName: formData.get("name"), inviteeEmail: formData.get("email"), inviteeNote: formData.get("note"), inviteeTimezone: timezone, website: formData.get("website") }), headers: { "Content-Type": "application/json" } });
    const body = await response.json();
    if (!response.ok) return setError(body.error ?? "Could not book that time.");
    setComplete({ managementUrl: body.managementUrl, meetingUrl: body.meetingUrl });
  }

  if (complete) return <section className="guest-selection guest-confirmation"><p className="guest-step">02 / confirmation</p><h2>Time held.</h2><p>Your booking is confirmed. {complete.meetingUrl ? "Your Google Meet is ready below." : "Keep this link to make a change later."}</p>{complete.meetingUrl && <a className="guest-action" href={complete.meetingUrl} target="_blank" rel="noreferrer">Join Google Meet <ArrowRight size={15} strokeWidth={2} /></a>}<a className="guest-action" href={complete.managementUrl}>Manage this booking <ArrowRight size={15} strokeWidth={2} /></a></section>;

  return <section className="guest-selection">
    <div className="guest-selection-heading"><div><p className="guest-step">01 / select a time</p><h2>What works for you?</h2></div><p>Displayed in <strong>{timezone}</strong></p></div>
    <div className="guest-date-navigation">
      <div><button type="button" onClick={() => moveRange(-14)} disabled={anchor <= today}>Previous</button><button type="button" onClick={() => moveRange(14)} disabled={rangeEnd >= maxDate}>Next 2 weeks</button></div>
      <label>Jump to a date<input type="date" min={today} max={maxDate} value={anchor} onChange={(event) => navigateTo(event.target.value)} /></label>
      <span>{new Date(`${anchor}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}–{new Date(`${rangeEnd}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
    </div>
    {loading && <p className="guest-status">Looking for open times…</p>}
    {error && <p className="guest-error">{error}</p>}
    <div className="availability-ledger">
      {days.map(([day, slots]) => <section className="availability-day" key={day}>
        <time dateTime={day}>{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</time>
        <div>{slots.map((slot) => <button type="button" key={slot} className={selected === slot ? "is-selected" : ""} onClick={() => setSelected(slot)}>{new Date(slot).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}{event.kind === "group" && availability.remaining[slot] ? <small>{availability.remaining[slot]} places</small> : null}</button>)}</div>
      </section>)}
    </div>
    {!loading && !days.length && <p className="guest-status">There are no open times in this two-week window. Try the next range or jump to another date.</p>}
    {preview ? <div className="guest-preview-lock"><p className="guest-step">Draft preview</p><h3>Publish this link to accept bookings.</h3><p>The available times above are real, but no meeting can be booked while the link is a draft.</p></div> : <form className="guest-details" action={submit}>
      <p className="guest-step">02 / your details</p>
      <div className="guest-form-grid"><label>Name<input name="name" required placeholder="Your name" /></label><label>Email<input name="email" type="email" required placeholder="you@example.com" /></label></div>
      <label>Context <span>optional</span><textarea name="note" placeholder="A short note is useful." /></label>
      <input name="website" tabIndex={-1} autoComplete="off" className="sr-only" />
      <button className="guest-action" disabled={!selected}>Confirm time <ArrowRight size={15} strokeWidth={2} /></button>
    </form>}
  </section>;
}
