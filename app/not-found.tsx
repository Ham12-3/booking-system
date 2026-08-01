import Link from "next/link";

export default function NotFound() {
  return <main className="shell" style={{ paddingTop: 120, textAlign: "center" }}><p className="eyebrow">Not found</p><h1 style={{ fontSize: 52 }}>That booking page is unavailable.</h1><Link className="button" href="/">Back to Tempo</Link></main>;
}
