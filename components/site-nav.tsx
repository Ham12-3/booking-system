"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useState } from "react";

export function SiteNav() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <header className="site-header"><div className="site-nav"><Link className="wordmark" href="/">Tempo<span>.</span></Link><nav aria-label="Main navigation"><Link href="/#method">How it works</Link><Link href="/login">Sign in</Link><Link className="nav-workspace" href="/dashboard">Workspace</Link></nav><button className="nav-toggle" type="button" aria-label={open ? "Close navigation" : "Open navigation"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={19} /> : <Menu size={19} />}</button></div>{open && <nav className="mobile-menu" aria-label="Mobile navigation"><Link onClick={close} href="/#method">How it works</Link><Link onClick={close} href="/login">Sign in</Link><Link onClick={close} href="/dashboard">Open workspace</Link></nav>}</header>;
}
