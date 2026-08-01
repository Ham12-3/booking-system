import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, CheckCircle2, Clock3 } from "lucide-react";
import { EventTypeForm, type EditableEventType } from "@/components/event-type-form";
import { WeekPlanner } from "@/components/week-planner";
import { requireUser } from "@/lib/auth";
import { verifyCalendarConnection } from "@/lib/calendar";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveAvailability, saveEventType } from "../../actions";

export const dynamic = "force-dynamic";

export default async function BookingLinkSetupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const hostId = await requireUser(`/dashboard/links/${id}`);
  const admin = createAdminClient();
  const creating = id === "new";
  const [{ data: profile }, { data: event }, { data: connection }, { data: weeklyRules }, { data: dateOverrides }, { data: dateExceptions }, { data: bookings }] = await Promise.all([
    admin.from("profiles").select("handle,full_name,timezone").eq("id", hostId).single(),
    creating ? Promise.resolve({ data: null }) : admin.from("event_types").select("id,title,slug,description,kind,location,duration_minutes,slot_interval_minutes,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days,group_capacity,is_published,create_google_meet").eq("id", id).eq("host_id", hostId).maybeSingle(),
    admin.from("calendar_connections").select("status").eq("user_id", hostId).maybeSingle(),
    admin.from("availability_rules").select("weekday,start_time,end_time").eq("host_id", hostId).order("weekday"),
    admin.from("availability_date_overrides").select("id,date,start_time,end_time").eq("host_id", hostId).order("date"),
    admin.from("availability_date_exceptions").select("date,reason").eq("host_id", hostId).order("date"),
    admin.from("bookings").select("id,invitee_name,starts_at,event_types(title)").eq("host_id", hostId).eq("status", "confirmed").gte("starts_at", new Date().toISOString()).order("starts_at").limit(100),
  ]);
  if (!creating && !event) notFound();

  const timezone = profile?.timezone || "Europe/London";
  const connected = connection?.status === "connected" && await verifyCalendarConnection(hostId);
  const initialDate = new Date().toISOString().slice(0, 10);
  const publicPath = event && profile ? `/${profile.handle}/${event.slug}` : null;

  return <main className="link-setup-page">
    <header className="link-setup-topbar">
      <Link href="/dashboard#links"><ArrowLeft size={15} /> All booking links</Link>
      <div><span className={`connection-state ${connected ? "connected" : "attention"}`}>{connected ? "Google Calendar connected" : "Calendar needs attention"}</span>{!connected && <Link href="/api/auth/google?next=/dashboard&reconnect=1">Reconnect</Link>}</div>
    </header>

    <section className="link-setup-hero">
      <div><p className="ledger-kicker">{creating ? "New booking link" : event?.is_published ? "Live booking link" : "Draft booking link"}</p><h1>{creating ? "Create a meeting people can actually book." : `Finish ${event?.title?.trim() || "this booking link"}.`}</h1><p>Set the meeting rules, choose the weekly windows you want to offer, preview the guest experience, then publish when it is ready.</p></div>
      <div className="link-setup-actions">
        {publicPath && <Link className="setup-preview-action" href={`${publicPath}?preview=1`} target="_blank">Preview booking page <ArrowUpRight size={14} /></Link>}
        {event?.is_published && publicPath && <Link className="setup-live-action" href={publicPath} target="_blank">Open live page <ArrowUpRight size={14} /></Link>}
      </div>
    </section>

    <nav className="link-setup-steps" aria-label="Booking link setup progress">
      <a href="#meeting-rules"><span>1</span><div><b>Meeting and timing</b><small>Name, duration, buffers and notice</small></div><CheckCircle2 size={16} /></a>
      <a href="#weekly-hours"><span>2</span><div><b>Weekly booking windows</b><small>The days and times people may choose</small></div><Clock3 size={16} /></a>
      <a href="#publish-link"><span>3</span><div><b>Preview and publish</b><small>Check the page before sharing it</small></div><ArrowUpRight size={16} /></a>
    </nav>

    <section id="meeting-rules" className="link-setup-panel">
      <header><div><p className="ledger-kicker">Meeting and timing</p><h2>Define exactly what this link offers.</h2></div><p>These settings belong to this booking link. They do not move meetings that are already confirmed.</p></header>
      <EventTypeForm action={saveEventType} initialEvent={event as EditableEventType | null} />
    </section>

    <section id="weekly-hours" className={`link-setup-panel availability-setup-panel ${creating ? "is-locked" : ""}`}>
      <header><div><p className="ledger-kicker">Weekly booking windows</p><h2>Choose when this link can offer time.</h2></div><p>Your Google Calendar still blocks busy events inside these windows.</p></header>
      {creating ? <div className="setup-save-first"><Clock3 size={22} /><div><strong>Save the booking link first.</strong><p>Tempo will keep you on this page and unlock the weekly timing editor immediately.</p></div></div> : <WeekPlanner initialDate={initialDate} rules={(weeklyRules ?? []).map((rule) => ({ weekday: rule.weekday, startTime: rule.start_time.slice(0, 5), endTime: rule.end_time.slice(0, 5) }))} overrides={dateOverrides ?? []} closedDates={dateExceptions ?? []} bookings={(bookings ?? []).map((booking) => ({ id: booking.id, startsAt: booking.starts_at, title: (booking.event_types as unknown as { title: string } | null)?.title || "Tempo booking", inviteeName: booking.invitee_name }))} timezone={timezone} action={saveAvailability} />}
    </section>

    <section id="publish-link" className="link-publish-summary">
      <div><p className="ledger-kicker">Preview and publish</p><h2>{creating ? "Save a draft to create its preview." : event?.is_published ? "This booking page is live." : "Preview it, then switch on publishing above."}</h2><p>{publicPath ? `Your booking address is ${publicPath}. Draft previews are private to this signed-in workspace.` : "Tempo creates the booking address after the first save."}</p></div>
      {publicPath && <Link href={`${publicPath}?preview=1`} target="_blank">Preview guest page <ArrowUpRight size={15} /></Link>}
    </section>
  </main>;
}
