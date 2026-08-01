import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteNav } from "@/components/site-nav";
import { PublicBooker } from "@/components/public-booker";
import { getPublicEvent } from "@/lib/booking-service";
import { getDirectUser } from "@/lib/direct-auth";

export const dynamic = "force-dynamic";

export default async function BookingPage({ params, searchParams }: { params: Promise<{ handle: string; slug: string }>; searchParams: Promise<{ preview?: string }> }) {
  const { handle, slug } = await params;
  const previewRequested = (await searchParams).preview === "1";
  const viewerHostId = previewRequested ? await getDirectUser() : null;
  const data = await getPublicEvent(handle, slug, viewerHostId);
  if (!data) notFound();
  const preview = previewRequested && !data.event.is_published;
  return <><SiteNav />{preview && <div className="draft-preview-bar"><span>Draft preview — this page is only visible to you.</span><Link href={`/dashboard/links/${data.event.id}`}>Return to setup</Link></div>}<main className="guest-page"><aside className="guest-context"><p className="guest-kicker">Tempo booking</p><h1>{data.event.title}</h1><p className="guest-description">{data.event.description || "A straightforward time to talk."}</p><dl><div><dt>Duration</dt><dd>{data.event.duration_minutes} minutes</dd></div><div><dt>Place</dt><dd>{data.event.location || "Shared after booking"}</dd></div>{data.event.kind === "group" && <div><dt>Format</dt><dd>Up to {data.event.group_capacity} guests</dd></div>}</dl><p className="guest-host">Hosted by {data.host.full_name || data.host.handle}</p></aside><PublicBooker handle={handle} slug={slug} event={data.event} host={data.host} preview={preview} /></main></>;
}
