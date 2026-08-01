import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyCalendarConnection } from "@/lib/calendar";
import { BookingEditor } from "@/components/booking-editor";
import { DateAvailabilityForm } from "@/components/date-availability-form";
import { WeekPlanner } from "@/components/week-planner";
import { BlackoutForm } from "@/components/blackout-form";
import { Copilot } from "@/components/copilot";
import { cancelHostBooking, rescheduleHostBooking, saveAvailability, saveBlackout, saveDateAvailability } from "./actions";

export const dynamic = "force-dynamic";

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(value);
}

export default async function DashboardPage() {
  const userId = await requireUser();
  const admin = createAdminClient();
  const [{ data: profile }, { data: events }, { data: bookings }, { data: connection }, { data: weeklyRules }, { data: dateOverrides }, { data: dateExceptions }] = await Promise.all([
    admin.from("profiles").select("handle,full_name,timezone").eq("id", userId).single(),
    admin.from("event_types").select("id,title,slug,description,kind,location,duration_minutes,slot_interval_minutes,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days,group_capacity,is_published,create_google_meet").eq("host_id", userId).order("created_at", { ascending: false }),
    admin.from("bookings").select("id,invitee_name,starts_at,ends_at,status,meeting_url,event_types(title)").eq("host_id", userId).eq("status", "confirmed").gte("starts_at", new Date().toISOString()).order("starts_at").limit(100),
    admin.from("calendar_connections").select("status").eq("user_id", userId).maybeSingle(),
    admin.from("availability_rules").select("weekday,start_time,end_time").eq("host_id", userId).order("weekday"),
    admin.from("availability_date_overrides").select("id,date,start_time,end_time").eq("host_id", userId).order("date"),
    admin.from("availability_date_exceptions").select("date,reason").eq("host_id", userId).order("date"),
  ]);

  const firstName = profile?.full_name?.split(" ")[0] || "there";
  const today = new Date();
  const initialPlannerDate = today.toISOString().slice(0, 10);
  const timezone = profile?.timezone || "Europe/London";
  const connected = connection?.status === "connected" && await verifyCalendarConnection(userId);
  const hasLink = Boolean(events?.length);
  const hasRhythm = Boolean(weeklyRules?.length);
  const setupComplete = connected && hasLink && hasRhythm;

  return <main className="ledger-workspace">
    <aside className="workspace-rail" aria-label="Workspace navigation">
      <Link className="rail-mark" href="/" aria-label="Tempo home">T</Link>
      <nav className="rail-nav" aria-label="Workspace sections">
        <a className="active" href="#today"><span>01</span><b>Today</b></a>
        <a href="#links"><span>02</span><b>Links</b></a>
        <a href="#rhythm"><span>03</span><b>Rhythm</b></a>
        <a href="#bookings"><span>04</span><b>Bookings</b></a>
      </nav>
      <div className="rail-profile" title={profile?.full_name || "Your profile"}>{(profile?.full_name || "AM").split(" ").map((name: string) => name[0]).slice(0, 2).join("")}</div>
    </aside>

    <div className="workspace-canvas">
      <header className="ledger-header">
        <div>
          <p className="ledger-kicker">{formatDate(today).toUpperCase()} · {timezone}</p>
          <div className="date-lockup"><strong>{today.getDate()}</strong><div><h1>{today.toLocaleDateString("en-GB", { weekday: "long" })}</h1><p>A deliberately light day, {firstName}.</p></div></div>
        </div>
        <div className="header-actions"><span className={`connection-state ${connected ? "connected" : "attention"}`}>{connected ? "Calendar connected" : "Calendar needs attention"}</span><Link className="ledger-button" href={connected ? "/dashboard/links/new" : "/api/auth/google?next=/dashboard&reconnect=1"}>{connected ? "Create link" : "Reconnect calendar"}</Link><form action="/api/auth/logout" method="post"><button className="dashboard-signout" type="submit">Sign out</button></form></div>
      </header>

      {!setupComplete && <section className="setup-guide" aria-labelledby="setup-guide-title">
        <header><div><p className="ledger-kicker">First use</p><h2 id="setup-guide-title">Set up a booking flow in three small steps.</h2></div><p>Tempo will only offer time after these choices are in place.</p></header>
        <ol>
          <li className={connected ? "is-complete" : "is-current"}><span>01</span><div><b>Connect Google Calendar</b><p>{connected ? "Connected. Tempo can now read busy time and add confirmed bookings." : "Reconnect once to restore free/busy checks and calendar events."}</p></div>{connected ? <em>Done</em> : <Link href="/api/auth/google?next=/dashboard&reconnect=1">Reconnect</Link>}</li>
          <li className={!connected ? "is-locked" : hasLink ? "is-complete" : "is-current"}><span>02</span><div><b>Create one booking link</b><p>Name the meeting, choose its length, and decide whether the link is live.</p></div>{hasLink ? <em>Done</em> : <Link href="/dashboard/links/new">Create</Link>}</li>
          <li className={!hasLink ? "is-locked" : hasRhythm ? "is-complete" : "is-current"}><span>03</span><div><b>Set your weekly rhythm</b><p>Choose the hours that can be offered, then leave the rest of the calendar alone.</p></div>{hasRhythm ? <em>Done</em> : <a href="#rhythm">Set hours</a>}</li>
        </ol>
      </section>}

      <Copilot />

      <section className="week-strip" aria-label="Week at a glance">
        <p>This week</p>
        <div>{Array.from({ length: 7 }, (_, index) => {
          const date = new Date(today); date.setDate(today.getDate() - today.getDay() + 1 + index);
          const isToday = date.toDateString() === today.toDateString();
          return <span className={isToday ? "today" : ""} key={date.toISOString()}><small>{date.toLocaleDateString("en-GB", { weekday: "narrow" })}</small><b>{date.getDate()}</b></span>;
        })}</div>
      </section>

      <section id="today" className="day-ledger" aria-label="Editable availability calendar">
        <WeekPlanner initialDate={initialPlannerDate} rules={(weeklyRules ?? []).map((rule) => ({ weekday: rule.weekday, startTime: rule.start_time.slice(0, 5), endTime: rule.end_time.slice(0, 5) }))} overrides={dateOverrides ?? []} closedDates={dateExceptions ?? []} bookings={(bookings ?? []).map((booking) => ({ id: booking.id, startsAt: booking.starts_at, title: (booking.event_types as unknown as { title: string } | null)?.title || "Tempo booking", inviteeName: booking.invitee_name }))} timezone={timezone} action={saveAvailability} />
      </section>

      <section id="links" className="workspace-section">
        <header><div><p className="ledger-kicker">Booking links</p><h2>Ways people can make time with you.</h2></div><Link className="quiet-link" href="/dashboard/links/new">New link →</Link></header>
        <div className="link-ledger">
          {events?.length ? events.map((event) => <article key={event.id}>
            <div><h3>{event.title}</h3><p>{event.kind === "group" ? "Group session" : "One-to-one"} · {event.duration_minutes} min · <Link className="booking-path" href={event.is_published ? `/${profile?.handle}/${event.slug}` : `/${profile?.handle}/${event.slug}?preview=1`} target="_blank">/{profile?.handle}/{event.slug}</Link></p></div>
            <span>{event.is_published ? "Live" : "Draft"}</span>
            <div className="link-row-actions"><Link href={event.is_published ? `/${profile?.handle}/${event.slug}` : `/${profile?.handle}/${event.slug}?preview=1`} target="_blank">{event.is_published ? "Open page ↗" : "Preview ↗"}</Link><Link href={`/dashboard/links/${event.id}`}>{event.is_published ? "Edit settings" : "Finish setup"}</Link></div>
          </article>) : <div className="empty-ledger"><strong>You have no booking links yet.</strong><p>Start with one clear invitation and a duration you can stand behind.</p><Link href="/dashboard/links/new">Create your first link →</Link></div>}
        </div>
      </section>

      <section className="workspace-tools">
        <details id="rhythm" open><summary><span>01</span><div><b>Make a one-off calendar change</b><p>Override a particular date or close a period without changing the recurring week.</p></div></summary><DateAvailabilityForm action={saveDateAvailability} initialDate={initialPlannerDate} overrides={dateOverrides ?? []} closedDates={dateExceptions ?? []} /><div className="tool-divider" /><BlackoutForm action={saveBlackout} /></details>
      </section>

      <section id="bookings" className="workspace-section booking-section">
        <header><div><p className="ledger-kicker">Confirmed meetings</p><h2>Change what is already on the calendar.</h2></div></header>
        <div className="booking-ledger">
          {bookings?.length ? bookings.map((booking) => <BookingEditor key={booking.id} booking={{ id: booking.id, inviteeName: booking.invitee_name, startsAt: booking.starts_at, endsAt: booking.ends_at, meetingUrl: booking.meeting_url, title: (booking.event_types as unknown as { title: string } | null)?.title || "Tempo booking" }} timezone={timezone} rescheduleAction={rescheduleHostBooking} cancelAction={cancelHostBooking} />) : <div className="empty-ledger"><strong>Your next confirmed meetings will appear here.</strong><p>Each one can be rescheduled or cancelled without changing its booking link.</p></div>}
        </div>
      </section>
    </div>
  </main>;
}
