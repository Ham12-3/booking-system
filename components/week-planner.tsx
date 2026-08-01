"use client";

import { useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";

type Rule = { weekday: number; startTime: string; endTime: string };
type Override = { id: string; date: string; start_time: string; end_time: string };
type Booking = { id: string; startsAt: string; title: string; inviteeName: string };
type Slot = { id: string; startTime: string; endTime: string };
type DisplaySlot = Slot & { isOverride: boolean };
type DaySchedule = { weekday: number; slots: Slot[] };

const orderedWeekdays = [1, 2, 3, 4, 5, 6, 0];
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const shortDayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const firstMinute = 6 * 60;
const lastMinute = 22 * 60;
const visibleMinutes = lastMinute - firstMinute;
const hourLabels = Array.from({ length: 17 }, (_, index) => `${String(index + 6).padStart(2, "0")}:00`);

function cleanTime(value: string) {
  return value.slice(0, 5);
}

function toMinutes(value: string) {
  const [hour, minute] = cleanTime(value).split(":").map(Number);
  return hour * 60 + minute;
}

function isValidTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function toTime(value: number) {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, value));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

function makeSchedule(rules: Rule[]): DaySchedule[] {
  return orderedWeekdays.map((weekday) => ({
    weekday,
    slots: rules
      .filter((rule) => rule.weekday === weekday)
      .sort((left, right) => left.startTime.localeCompare(right.startTime))
      .map((rule, index) => ({ id: `${weekday}-${index}`, startTime: cleanTime(rule.startTime), endTime: cleanTime(rule.endTime) })),
  }));
}

function weekDates(initialDate: string) {
  const anchor = new Date(`${initialDate}T00:00:00Z`);
  const distanceFromMonday = (anchor.getUTCDay() + 6) % 7;
  anchor.setUTCDate(anchor.getUTCDate() - distanceFromMonday);
  return orderedWeekdays.map((weekday, index) => {
    const date = new Date(anchor);
    date.setUTCDate(anchor.getUTCDate() + index);
    return { weekday, date: date.toISOString().slice(0, 10) };
  });
}

function formatDate(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function bookingParts(startsAt: string, timezone: string) {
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

function hasOverlap(slots: Slot[]) {
  const sorted = [...slots].sort((left, right) => left.startTime.localeCompare(right.startTime));
  return sorted.some((slot, index) => !isValidTime(slot.startTime) || !isValidTime(slot.endTime) || slot.endTime <= slot.startTime || (index > 0 && sorted[index - 1].endTime > slot.startTime));
}

export function WeekPlanner({ initialDate, rules, overrides, closedDates, bookings, timezone, action }: {
  initialDate: string;
  rules: Rule[];
  overrides: Override[];
  closedDates: Array<{ date: string; reason?: string }>;
  bookings: Booking[];
  timezone: string;
  action: (formData: FormData) => void | Promise<void>;
}) {
  const router = useRouter();
  const grid = useRef<HTMLDivElement>(null);
  const newSlotId = useRef(0);
  const drag = useRef<{ weekday: number; id: string; offset: number; duration: number } | null>(null);
  const [days, setDays] = useState<DaySchedule[]>(() => makeSchedule(rules));
  const [viewDate, setViewDate] = useState(initialDate);
  const [selectedWeekday, setSelectedWeekday] = useState(() => new Date(`${initialDate}T00:00:00Z`).getUTCDay());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const dates = useMemo(() => weekDates(viewDate), [viewDate]);
  const selectedDay = days.find((day) => day.weekday === selectedWeekday) ?? days[0];
  const selectedDate = dates.find((day) => day.weekday === selectedDay.weekday)?.date ?? initialDate;
  const selectedOverrides = overrides.filter((override) => override.date === selectedDate).sort((left, right) => left.start_time.localeCompare(right.start_time));
  const selectedDateClosed = closedDates.some((item) => item.date === selectedDate);
  const activeDays = days.filter((day) => day.slots.length > 0).length;
  const weeklyHours = days.reduce((total, day) => total + day.slots.reduce((subtotal, slot) => isValidTime(slot.startTime) && isValidTime(slot.endTime) ? subtotal + Math.max(0, toMinutes(slot.endTime) - toMinutes(slot.startTime)) : subtotal, 0), 0) / 60;
  const invalid = days.some((day) => hasOverlap(day.slots));

  function displaySlots(date: string, day: DaySchedule): DisplaySlot[] {
    if (closedDates.some((item) => item.date === date)) return [];
    const specific = overrides
      .filter((override) => override.date === date)
      .sort((left, right) => left.start_time.localeCompare(right.start_time))
      .map((override) => ({ id: override.id, startTime: cleanTime(override.start_time), endTime: cleanTime(override.end_time), isOverride: true }));
    return specific.length ? specific : day.slots.map((slot) => ({ ...slot, isOverride: false }));
  }

  function moveWeek(daysToMove: number) {
    const next = new Date(`${viewDate}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + daysToMove);
    setViewDate(next.toISOString().slice(0, 10));
    setMessage("");
  }

  function editSpecificDate() {
    window.dispatchEvent(new CustomEvent("tempo:edit-date", { detail: { date: selectedDate } }));
    document.getElementById("specific-date-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function updateDay(weekday: number, updater: (slots: Slot[]) => Slot[]) {
    setDays((current) => current.map((day) => day.weekday === weekday ? { ...day, slots: updater(day.slots) } : day));
    setDirty(true);
    setMessage("");
  }

  function updateSlot(weekday: number, id: string, patch: Partial<Slot>) {
    updateDay(weekday, (slots) => slots.map((slot) => slot.id === id ? { ...slot, ...patch } : slot));
  }

  function addSlot() {
    const sorted = [...selectedDay.slots].sort((left, right) => left.endTime.localeCompare(right.endTime));
    const lastEnd = sorted.at(-1)?.endTime;
    const start = lastEnd && toMinutes(lastEnd) <= 19 * 60 ? toTime(toMinutes(lastEnd) + 60) : "09:00";
    const end = toTime(Math.min(toMinutes(start) + 2 * 60, 21 * 60));
    updateDay(selectedDay.weekday, (slots) => [...slots, { id: `new-${newSlotId.current++}`, startTime: start, endTime: end }]);
  }

  function copySelected(targets: number[]) {
    const source = selectedDay.slots.map((slot, index) => ({ ...slot, id: `copy-${selectedDay.weekday}-${index}-${newSlotId.current++}` }));
    setDays((current) => current.map((day) => targets.includes(day.weekday) ? {
      ...day,
      slots: source.map((slot, index) => ({ ...slot, id: `${slot.id}-${day.weekday}-${index}` })),
    } : day));
    setDirty(true);
    setMessage(`Copied ${dayNames[selectedDay.weekday]}'s hours.`);
  }

  function pointerMinute(clientY: number) {
    const rect = grid.current?.getBoundingClientRect();
    if (!rect) return firstMinute;
    return firstMinute + ((clientY - rect.top) / rect.height) * visibleMinutes;
  }

  function startDrag(event: ReactPointerEvent<HTMLSpanElement>, weekday: number, slot: Slot) {
    event.preventDefault();
    event.stopPropagation();
    setSelectedWeekday(weekday);
    drag.current = {
      weekday,
      id: slot.id,
      offset: pointerMinute(event.clientY) - toMinutes(slot.startTime),
      duration: toMinutes(slot.endTime) - toMinutes(slot.startTime),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const nextStart = Math.round((pointerMinute(event.clientY) - drag.current.offset) / 15) * 15;
    const clampedStart = Math.max(firstMinute, Math.min(lastMinute - drag.current.duration, nextStart));
    updateSlot(drag.current.weekday, drag.current.id, {
      startTime: toTime(clampedStart),
      endTime: toTime(clampedStart + drag.current.duration),
    });
  }

  function stopDrag() {
    drag.current = null;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalid) return;
    const rulesToSave = days.flatMap((day) => day.slots.map((slot) => ({ weekday: day.weekday, startTime: slot.startTime, endTime: slot.endTime })));
    const formData = new FormData();
    formData.set("rules", JSON.stringify(rulesToSave));
    try {
      setSaving(true);
      setMessage("Saving weekly hours...");
      await action(formData);
      setDirty(false);
      setMessage("Weekly hours saved.");
      router.refresh();
    } catch {
      setMessage("Weekly hours could not be saved. Check the highlighted times and try again.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="week-planner" aria-labelledby="week-planner-title">
    <header className="week-planner-header">
      <div>
        <p className="ledger-kicker">Recurring availability</p>
        <h2 id="week-planner-title">Set the week people can book.</h2>
        <p>Blue windows repeat every week. Specific-date changes appear in coral. Move through any week with the calendar controls.</p>
      </div>
      <div className="week-summary" aria-label={`${activeDays} open days and ${weeklyHours} available hours per week`}>
        <strong>{activeDays}</strong><span>days open</span><b>{weeklyHours}</b><span>hours / week</span>
      </div>
    </header>

    <div className="week-planner-layout">
      <div className="week-board-wrap">
        <div className="week-board-range">
          <div className="week-navigation">
            <button type="button" aria-label="Previous week" onClick={() => moveWeek(-7)}>←</button>
            <button type="button" onClick={() => setViewDate(initialDate)}>Today</button>
            <button type="button" aria-label="Next week" onClick={() => moveWeek(7)}>→</button>
            <label>Jump to<input type="date" value={viewDate} onChange={(event) => setViewDate(event.target.value)} /></label>
          </div>
          <span>{formatDate(dates[0].date, { day: "numeric", month: "short", year: "numeric" })} - {formatDate(dates[6].date, { day: "numeric", month: "short", year: "numeric" })}</span>
          <div className="week-legend"><i className="available-key" />Recurring <i className="override-key" />Specific date <i className="booking-key" />Booked</div>
        </div>
        <div className="week-board">
          <div className="week-board-head">
            <span aria-hidden="true" />
            {dates.map((day) => {
              const schedule = days.find((item) => item.weekday === day.weekday)!;
              const shownSlots = displaySlots(day.date, schedule);
              const isOverride = shownSlots.some((slot) => slot.isOverride);
              const isClosedDate = closedDates.some((item) => item.date === day.date);
              const bookingCount = bookings.filter((booking) => bookingParts(booking.startsAt, timezone).date === day.date).length;
              return <button type="button" className={selectedWeekday === day.weekday ? "is-selected" : ""} key={day.weekday} onClick={() => setSelectedWeekday(day.weekday)}>
                <small>{shortDayNames[day.weekday]}</small><strong>{formatDate(day.date, { day: "numeric" })}</strong><span>{shownSlots.length ? `${shownSlots.length} window${shownSlots.length > 1 ? "s" : ""}${isOverride ? " / specific" : ""}` : isClosedDate ? "Closed / exception" : "Closed weekly"}{bookingCount ? ` / ${bookingCount} booked` : ""}</span>
              </button>;
            })}
          </div>
          <div ref={grid} className="week-board-body" onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}>
            <div className="week-time-scale" aria-hidden="true">{hourLabels.map((hour) => <span key={hour}>{hour}</span>)}</div>
            {dates.map((date) => {
              const day = days.find((item) => item.weekday === date.weekday)!;
              const shownSlots = displaySlots(date.date, day);
              const dayBookings = bookings.map((booking) => ({ booking, parts: bookingParts(booking.startsAt, timezone) })).filter((item) => item.parts.date === date.date);
              const isClosedDate = closedDates.some((item) => item.date === date.date);
              return <button type="button" aria-label={`Edit ${dayNames[day.weekday]} availability`} className={`week-day-lane ${selectedWeekday === day.weekday ? "is-selected" : ""} ${isClosedDate ? "is-date-closed" : ""}`} key={day.weekday} onClick={() => setSelectedWeekday(day.weekday)}>
                {shownSlots.length === 0 && <span className="closed-lane"><b>{isClosedDate ? "Closed this date" : "Closed weekly"}</b><small>{isClosedDate ? "Date exception" : "Select to add hours"}</small></span>}
                {shownSlots.map((slot) => {
                  const rawStart = isValidTime(slot.startTime) ? toMinutes(slot.startTime) : firstMinute;
                  const rawEnd = isValidTime(slot.endTime) ? toMinutes(slot.endTime) : rawStart + 30;
                  const visibleStart = Math.max(firstMinute, rawStart);
                  const visibleEnd = Math.min(lastMinute, rawEnd);
                  return <span
                    className={`week-availability-window ${slot.isOverride ? "is-override" : ""}`}
                    key={slot.id}
                    style={{ top: `${((visibleStart - firstMinute) / visibleMinutes) * 100}%`, height: `${Math.max(2.2, ((visibleEnd - visibleStart) / visibleMinutes) * 100)}%` }}
                    onPointerDown={slot.isOverride ? undefined : (event) => startDrag(event, day.weekday, slot)}
                  ><b>{slot.startTime}</b><small>{slot.endTime}</small><em>{slot.isOverride ? "Specific date" : "Recurring"}</em></span>;
                })}
                {dayBookings.map(({ booking, parts }) => {
                  const minute = toMinutes(parts.time);
                  if (minute < firstMinute || minute > lastMinute) return null;
                  return <span className="week-booking-marker" title={`${booking.title} with ${booking.inviteeName} at ${parts.time}`} key={booking.id} style={{ top: `${((minute - firstMinute) / visibleMinutes) * 100}%` }}><i />{parts.time}</span>;
                })}
              </button>;
            })}
          </div>
        </div>
      </div>

      <form className="week-day-editor" onSubmit={save}>
        <div className="week-editor-heading">
          <div><p className="ledger-kicker">Edit recurring day</p><h3>{dayNames[selectedDay.weekday]}</h3><span>{formatDate(selectedDate, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}</span></div>
          <button type="button" className={`day-state-toggle ${selectedDay.slots.length ? "is-open" : ""}`} aria-pressed={selectedDay.slots.length > 0} onClick={() => selectedDay.slots.length ? updateDay(selectedDay.weekday, () => []) : addSlot()}>{selectedDay.slots.length ? "Open" : "Closed"}</button>
        </div>

        {selectedOverrides.length > 0 && <div className="selected-date-override"><strong>This date has specific hours.</strong><p>{selectedOverrides.map((override) => `${cleanTime(override.start_time)}-${cleanTime(override.end_time)}`).join(", ")} replaces the recurring {dayNames[selectedDay.weekday]} schedule for this date.</p><button type="button" onClick={editSpecificDate}>Edit {formatDate(selectedDate, { day: "numeric", month: "short" })} below ↓</button></div>}

        {selectedDateClosed && <div className="selected-date-override is-closed"><strong>This date is closed.</strong><p>No new times will be offered on {formatDate(selectedDate, { weekday: "long", day: "numeric", month: "long" })}. The recurring {dayNames[selectedDay.weekday]} schedule is unchanged.</p><button type="button" onClick={editSpecificDate}>Edit date exception below</button></div>}

        <div className="week-slot-list">
          {selectedDay.slots.map((slot, index) => <fieldset className={slot.endTime <= slot.startTime ? "has-error" : ""} key={slot.id}>
            <legend>Window {index + 1}</legend>
            <label>From<input type="time" step="900" value={slot.startTime} required onChange={(event) => updateSlot(selectedDay.weekday, slot.id, { startTime: event.target.value })} /></label>
            <label>To<input type="time" step="900" value={slot.endTime} required onChange={(event) => updateSlot(selectedDay.weekday, slot.id, { endTime: event.target.value })} /></label>
            <button type="button" aria-label={`Remove window ${index + 1}`} onClick={() => updateDay(selectedDay.weekday, (slots) => slots.filter((item) => item.id !== slot.id))}>Remove</button>
          </fieldset>)}
          {selectedDay.slots.length === 0 ? <div className="week-day-closed"><strong>No time offered.</strong><p>People cannot book you on {dayNames[selectedDay.weekday]}.</p><button type="button" onClick={addSlot}>Open this day</button></div> : <button className="add-window" type="button" onClick={addSlot}>+ Add another time window</button>}
        </div>

        {invalid && <p className="week-editor-error">Time windows cannot overlap, and every end time must be later than its start time.</p>}
        <div className="week-copy-actions"><p>Reuse this pattern</p><button type="button" onClick={() => copySelected([1, 2, 3, 4, 5])}>Copy to weekdays</button><button type="button" onClick={() => copySelected(orderedWeekdays)}>Copy to all 7 days</button></div>
        <div className="week-save-row"><span className={dirty ? "is-dirty" : ""}>{message || (dirty ? "Unsaved changes" : "Everything saved")}</span><button className="ledger-button" type="submit" disabled={saving || invalid}>{saving ? "Saving..." : "Save weekly hours"}</button></div>
      </form>
    </div>
    <footer className="week-planner-note"><span>Recurring hours</span> repeat every week into the future. Coral windows and closed-date exceptions affect only that date. The booking horizon controls how far ahead guests can choose right now.</footer>
  </section>;
}
