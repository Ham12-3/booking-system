import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteNav } from "@/components/site-nav";

const principles = [
  ["01", "Decide the boundaries", "Set the hours, buffers, and no-meeting days that make a week workable."],
  ["02", "Share the invitation", "Send one focused link. People see open time, not your whole calendar."],
  ["03", "Keep the day readable", "Confirmed meetings arrive with the context you need, in one time-led view."],
];

export default function Home() {
  return <><SiteNav /><main className="tempo-home">
    <section className="home-intro"><p className="home-index">Tempo / scheduling for independent work</p><h1>A booking page<br />with some judgment.</h1><div><p>Tempo is for people who do not want their calendar to feel like an open door. Shape the day first, then offer what is genuinely available.</p><Link className="home-cta" href="/login">Set up your calendar <ArrowRight size={16} /></Link></div></section>
    <section className="home-ledger" aria-label="A sample workday"><header><p>Tuesday / 14 May</p><span>London time</span></header><div className="home-ledger-body"><div className="home-times"><span>09:00</span><span>11:00</span><span>13:00</span><span>15:00</span><span>17:00</span></div><div className="home-events"><article className="home-event intro-event"><p>09:30 — 10:15</p><strong>Project introduction</strong><span>Booking link</span></article><article className="home-event focus-event"><p>12:00 — 14:00</p><strong>Writing time</strong><span>Protected</span></article><article className="home-event review-event"><p>15:30 — 16:00</p><strong>Weekly review</strong><span>Internal</span></article></div><aside><p>Day reading</p><strong>2</strong><span>open appointments</span><hr /><b>2h 45m</b><span>of uninterrupted time</span></aside></div></section>
    <section id="method" className="home-method"><header><p className="home-index">The method</p><h2>Scheduling is a boundary, not a funnel.</h2></header><div>{principles.map(([number, title, copy]) => <article key={number}><span>{number}</span><h3>{title}</h3><p>{copy}</p></article>)}</div></section>
    <section className="home-close"><p>Tempo starts by protecting the work that is already there.</p><Link href="/login">Create a booking link <ArrowRight size={16} /></Link></section>
  </main></>;
}
