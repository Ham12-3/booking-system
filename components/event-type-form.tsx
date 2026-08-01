"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export type EditableEventType = {
  id: string;
  title: string;
  slug: string;
  description: string;
  kind: "one_to_one" | "group";
  location: string;
  duration_minutes: number;
  slot_interval_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  minimum_notice_minutes: number;
  booking_horizon_days: number;
  group_capacity: number;
  is_published: boolean;
  create_google_meet: boolean;
};

type Draft = {
  id: string;
  title: string;
  slug: string;
  description: string;
  kind: "one_to_one" | "group";
  location: string;
  durationMinutes: string;
  slotIntervalMinutes: string;
  bufferBeforeMinutes: string;
  bufferAfterMinutes: string;
  minimumNoticeMinutes: string;
  bookingHorizonDays: string;
  groupCapacity: string;
  isPublished: boolean;
  createGoogleMeet: boolean;
};

const blankDraft: Draft = {
  id: "", title: "", slug: "", description: "", kind: "one_to_one", location: "",
  durationMinutes: "30", slotIntervalMinutes: "30", bufferBeforeMinutes: "0", bufferAfterMinutes: "0",
  minimumNoticeMinutes: "120", bookingHorizonDays: "60", groupCapacity: "10", isPublished: false, createGoogleMeet: true,
};

function toDraft(event: EditableEventType | null): Draft {
  if (!event) return { ...blankDraft };
  return {
    id: event.id,
    title: event.title,
    slug: event.slug,
    description: event.description,
    kind: event.kind,
    location: event.location,
    durationMinutes: String(event.duration_minutes),
    slotIntervalMinutes: String(event.slot_interval_minutes),
    bufferBeforeMinutes: String(event.buffer_before_minutes),
    bufferAfterMinutes: String(event.buffer_after_minutes),
    minimumNoticeMinutes: String(event.minimum_notice_minutes),
    bookingHorizonDays: String(event.booking_horizon_days),
    groupCapacity: String(event.group_capacity),
    isPublished: event.is_published,
    createGoogleMeet: event.create_google_meet,
  };
}

export function EventTypeForm({ action, initialEvent = null }: { action: (formData: FormData) => Promise<{ ok: boolean; message: string; eventId?: string }>; initialEvent?: EditableEventType | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => toDraft(initialEvent));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [saveSucceeded, setSaveSucceeded] = useState<boolean | null>(null);
  const editing = Boolean(draft.id);

  useEffect(() => {
    const edit = (event: Event) => {
      const selected = (event as CustomEvent<{ event: EditableEventType | null }>).detail.event;
      setDraft(toDraft(selected));
      setMessage("");
      setSaveSucceeded(null);
    };
    window.addEventListener("tempo:edit-event", edit);
    return () => window.removeEventListener("tempo:edit-event", edit);
  }, []);

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setMessage("");
    setSaveSucceeded(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setSaving(true);
    setSaveSucceeded(null);
    setMessage(editing ? "Updating booking link..." : "Creating booking link...");
    const result = await action(formData);
    setSaving(false);
    setSaveSucceeded(result.ok);
    setMessage(result.message);
    if (result.ok && result.eventId && !editing) router.replace(`/dashboard/links/${result.eventId}`);
    else if (result.ok) router.refresh();
  }

  return <form className="event-type-editor" onSubmit={save}>
    <input type="hidden" name="id" value={draft.id} />
    <div className="event-editor-state">
      <div><p className="ledger-kicker">{editing ? "Editing existing link" : "New booking link"}</p><h3>{editing ? draft.title || "Untitled link" : "Define the meeting."}</h3><span>{editing ? "Changes apply to future bookings. Confirmed meetings keep their current time until you reschedule them below." : "Save as a draft, then return whenever you are ready to publish."}</span></div>
      {editing && <button type="button" onClick={() => { setDraft({ ...blankDraft }); setMessage(""); setSaveSucceeded(null); }}>Create new instead</button>}
    </div>

    <div className="form-grid">
      <label className="field"><span>Event name</span><input name="title" value={draft.title} required placeholder="Strategy call" onChange={(event) => update({ title: event.target.value })} /></label>
      <label className="field"><span>Public link</span><input name="slug" value={draft.slug} required pattern="[a-z0-9-]{3,80}" placeholder="strategy-call" onChange={(event) => update({ slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} /></label>
      <label className="field full"><span>Description</span><textarea name="description" value={draft.description} placeholder="What should invitees know before they book?" onChange={(event) => update({ description: event.target.value })} /></label>
      <label className="field"><span>Format</span><select name="kind" value={draft.kind} onChange={(event) => update({ kind: event.target.value as Draft["kind"] })}><option value="one_to_one">One-to-one</option><option value="group">Group session</option></select></label>
      <label className="field"><span>In-person location <small className="meta">Optional</small></span><input name="location" value={draft.location} placeholder="123 High Street" onChange={(event) => update({ location: event.target.value })} /></label>
    </div>

    <fieldset className="event-timing-settings"><legend>Booking timing</legend><p>These settings generate the times shown on this booking page.</p><div className="form-grid">
      <label className="field"><span>Meeting duration</span><input name="durationMinutes" type="number" min="5" max="480" step="5" value={draft.durationMinutes} onChange={(event) => update({ durationMinutes: event.target.value })} /><small className="meta">Minutes in each confirmed meeting.</small></label>
      <label className="field"><span>Start-time interval</span><input name="slotIntervalMinutes" type="number" min="5" max="480" step="5" value={draft.slotIntervalMinutes} onChange={(event) => update({ slotIntervalMinutes: event.target.value })} /><small className="meta">For example, offer starts every 15 or 30 minutes.</small></label>
      <label className="field"><span>Buffer before</span><input name="bufferBeforeMinutes" type="number" min="0" max="120" step="5" value={draft.bufferBeforeMinutes} onChange={(event) => update({ bufferBeforeMinutes: event.target.value })} /></label>
      <label className="field"><span>Buffer after</span><input name="bufferAfterMinutes" type="number" min="0" max="120" step="5" value={draft.bufferAfterMinutes} onChange={(event) => update({ bufferAfterMinutes: event.target.value })} /></label>
      <label className="field"><span>Minimum notice</span><input name="minimumNoticeMinutes" type="number" min="0" max="43200" step="15" value={draft.minimumNoticeMinutes} onChange={(event) => update({ minimumNoticeMinutes: event.target.value })} /><small className="meta">Minutes required before someone can book.</small></label>
      <label className="field"><span>Booking horizon</span><input name="bookingHorizonDays" type="number" min="1" max="365" value={draft.bookingHorizonDays} onChange={(event) => update({ bookingHorizonDays: event.target.value })} /><small className="meta">How many days ahead this link offers.</small></label>
      {draft.kind === "group" && <label className="field"><span>Group capacity</span><input name="groupCapacity" type="number" min="2" max="500" value={draft.groupCapacity} onChange={(event) => update({ groupCapacity: event.target.value })} /></label>}
      {draft.kind !== "group" && <input type="hidden" name="groupCapacity" value={draft.groupCapacity} />}
    </div></fieldset>

    <div className="event-publish-settings">
      <label><input name="createGoogleMeet" type="checkbox" checked={draft.createGoogleMeet} onChange={(event) => update({ createGoogleMeet: event.target.checked })} /><span><b>Create a Google Meet for each booking</b><small>The same Meet stays attached when a confirmed meeting is rescheduled.</small></span></label>
      <label><input name="isPublished" type="checkbox" checked={draft.isPublished} onChange={(event) => update({ isPublished: event.target.checked })} /><span><b>Publish booking page</b><small>Leave this off to save a draft. Turn it on when the link is ready to accept bookings.</small></span></label>
    </div>

    <div className="event-editor-save"><span className={saveSucceeded === false ? "is-error" : saveSucceeded ? "is-success" : ""}>{message}</span><button className="button" type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Update booking link" : draft.isPublished ? "Create and publish" : "Save draft"}<span className="button-icon">↗</span></button></div>
  </form>;
}
