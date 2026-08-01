import { notFound } from "next/navigation";
import { SiteNav } from "@/components/site-nav";
import { hashOpaqueToken } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { ManageBooking } from "@/components/manage-booking";

export const dynamic = "force-dynamic";

export default async function ManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data } = await createAdminClient().from("bookings").select("starts_at,status,meeting_url,event_types(title)").eq("management_token_hash", hashOpaqueToken(token)).maybeSingle();
  if (!data) notFound();
  const title = (data.event_types as unknown as { title: string } | null)?.title ?? "Tempo booking";
  return <><SiteNav /><main className="manage-record-page"><p className="guest-kicker">Booking record</p><h1>{data.status === "cancelled" ? "This time is no longer held." : "Your booking."}</h1>{data.status === "cancelled" ? <p className="manage-copy">This booking has already been cancelled. Return to the original booking link if you need to choose a new time.</p> : <ManageBooking token={token} startsAt={data.starts_at} eventTitle={title} meetingUrl={data.meeting_url} />}</main></>;
}
