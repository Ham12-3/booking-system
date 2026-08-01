"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Override = { id: string; date: string; start_time: string; end_time: string };
type DateException = { date: string; reason?: string };
type Slot = { id: string; startTime: string; endTime: string };
type DateMode = "regular" | "custom" | "closed";

function cleanTime(value: string) {
  return value.slice(0, 5);
}

function slotsForDate(overrides: Override[], date: string): Slot[] {
  return overrides
    .filter((override) => override.date === date)
    .sort((left, right) => left.start_time.localeCompare(right.start_time))
    .map((override) => ({ id: override.id, startTime: cleanTime(override.start_time), endTime: cleanTime(override.end_time) }));
}

function hasOverlap(slots: Slot[]) {
  const sorted = [...slots].sort((left, right) => left.startTime.localeCompare(right.startTime));
  return sorted.some((slot, index) => !slot.startTime || !slot.endTime || slot.endTime <= slot.startTime || (index > 0 && sorted[index - 1].endTime > slot.startTime));
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export function DateAvailabilityForm({ action, initialDate, overrides, closedDates }: {
  action: (formData: FormData) => void | Promise<void>;
  initialDate: string;
  overrides: Override[];
  closedDates: DateException[];
}) {
  const router = useRouter();
  const nextId = useRef(0);
  const [date, setDate] = useState(initialDate);
  const [slots, setSlots] = useState<Slot[]>(() => slotsForDate(overrides, initialDate));
  const [mode, setMode] = useState<DateMode>(() => closedDates.some((item) => item.date === initialDate) ? "closed" : slotsForDate(overrides, initialDate).length ? "custom" : "regular");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const invalid = hasOverlap(slots);
  const grouped = useMemo(() => {
    const dates = Array.from(new Set([...overrides.map((override) => override.date), ...closedDates.map((item) => item.date)])).sort();
    return dates.map((item) => ({ date: item, slots: slotsForDate(overrides, item), closed: closedDates.some((closedDate) => closedDate.date === item) }));
  }, [closedDates, overrides]);

  function chooseDate(nextDate: string) {
    setDate(nextDate);
    const nextSlots = slotsForDate(overrides, nextDate);
    setSlots(nextSlots);
    setMode(closedDates.some((item) => item.date === nextDate) ? "closed" : nextSlots.length ? "custom" : "regular");
    setMessage("");
  }

  useEffect(() => {
    const editDate = (event: Event) => {
      const nextDate = (event as CustomEvent<{ date: string }>).detail.date;
      chooseDate(nextDate);
    };
    window.addEventListener("tempo:edit-date", editDate);
    return () => window.removeEventListener("tempo:edit-date", editDate);
  });

  function addSlot() {
    const sorted = [...slots].sort((left, right) => left.endTime.localeCompare(right.endTime));
    const lastEnd = sorted.at(-1)?.endTime;
    const start = lastEnd && lastEnd < "19:00" ? `${String(Number(lastEnd.slice(0, 2)) + 1).padStart(2, "0")}:${lastEnd.slice(3, 5)}` : "09:00";
    const endHour = Math.min(Number(start.slice(0, 2)) + 2, 23);
    setSlots((current) => [...current, { id: `date-new-${nextId.current++}`, startTime: start, endTime: `${String(endHour).padStart(2, "0")}:${start.slice(3, 5)}` }]);
    setMode("custom");
    setMessage("");
  }

  function chooseMode(nextMode: DateMode) {
    setMode(nextMode);
    if (nextMode === "custom" && slots.length === 0) {
      setSlots([{ id: `date-new-${nextId.current++}`, startTime: "09:00", endTime: "17:00" }]);
    }
    if (nextMode !== "custom") setSlots([]);
    setMessage("");
  }

  function updateSlot(id: string, patch: Partial<Slot>) {
    setSlots((current) => current.map((slot) => slot.id === id ? { ...slot, ...patch } : slot));
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalid) return;
    const formData = new FormData();
    formData.set("date", date);
    formData.set("mode", mode);
    formData.set("rules", JSON.stringify(mode === "custom" ? slots.map(({ startTime, endTime }) => ({ startTime, endTime })) : []));
    try {
      setSaving(true);
      setMessage(mode === "closed" ? "Closing this date..." : mode === "custom" ? "Saving date schedule..." : "Restoring weekly hours...");
      await action(formData);
      setMessage(mode === "closed" ? `${formatDate(date)} is closed to new bookings.` : mode === "custom" ? `${slots.length} window${slots.length === 1 ? "" : "s"} saved for ${formatDate(date)}.` : `Regular weekly hours now apply on ${formatDate(date)}.`);
      router.refresh();
    } catch {
      setMessage("This date schedule could not be saved. Check the times and try again.");
    } finally {
      setSaving(false);
    }
  }

  return <section id="specific-date-editor" className="date-availability">
    <div className="date-availability-copy">
      <p className="ledger-kicker">Specific date</p>
      <h3>Change one particular day.</h3>
      <p>Keep the regular weekday, set different hours, or close this date completely. Every choice appears in the week calendar above.</p>
    </div>

    <form className="date-schedule-editor" onSubmit={save}>
      <div className="date-schedule-head">
        <label>Date<input type="date" value={date} required onChange={(event) => chooseDate(event.target.value)} /></label>
        <span>{mode === "closed" ? "Closed on this date" : mode === "custom" ? `${slots.length} custom window${slots.length === 1 ? "" : "s"}` : "Using regular hours"}</span>
      </div>
      <div className="date-mode-picker" aria-label="Availability for this date">
        <button type="button" className={mode === "regular" ? "is-active" : ""} onClick={() => chooseMode("regular")}><strong>Regular hours</strong><small>Use the weekday pattern</small></button>
        <button type="button" className={mode === "custom" ? "is-active" : ""} onClick={() => chooseMode("custom")}><strong>Different hours</strong><small>Replace this date only</small></button>
        <button type="button" className={mode === "closed" ? "is-active is-closed" : ""} onClick={() => chooseMode("closed")}><strong>Closed</strong><small>Offer no booking times</small></button>
      </div>
      {mode === "custom" && <div className="date-slot-drafts">
        {slots.map((slot, index) => <fieldset className={slot.endTime <= slot.startTime ? "has-error" : ""} key={slot.id}>
          <legend>Window {index + 1}</legend>
          <label>From<input type="time" step="900" value={slot.startTime} required onChange={(event) => updateSlot(slot.id, { startTime: event.target.value })} /></label>
          <label>To<input type="time" step="900" value={slot.endTime} required onChange={(event) => updateSlot(slot.id, { endTime: event.target.value })} /></label>
          <button type="button" onClick={() => setSlots((current) => current.filter((item) => item.id !== slot.id))}>Remove</button>
        </fieldset>)}
        <button className="add-date-window" type="button" onClick={addSlot}>+ Add time window</button>
      </div>}
      {mode === "custom" && invalid && <p className="date-schedule-error">Windows cannot overlap, and every end time must be later than its start time.</p>}
      {mode === "regular" && <p className="date-schedule-empty">This date will follow its recurring weekday hours. Future weeks continue to use the same weekday pattern.</p>}
      {mode === "closed" && <p className="date-schedule-empty is-closed">No new booking times will be offered on this date. Other dates keep their normal schedule.</p>}
      <div className="date-schedule-save"><span>{message}</span><button className="ledger-button" type="submit" disabled={saving || (mode === "custom" && invalid)}>{saving ? "Saving..." : mode === "closed" ? "Close this date" : mode === "custom" ? "Save different hours" : "Use regular hours"}</button></div>
    </form>

    {grouped.length > 0 && <div className="date-override-list">
      <header><span>Date</span><span>Specific windows</span><span /></header>
      {grouped.map((group) => <article key={group.date}>
        <time dateTime={group.date}>{formatDate(group.date)}</time>
        <span>{group.closed ? "Closed" : group.slots.map((slot) => `${slot.startTime}-${slot.endTime}`).join(", ")}</span>
        <button type="button" onClick={() => chooseDate(group.date)}>Edit</button>
      </article>)}
    </div>}
  </section>;
}
