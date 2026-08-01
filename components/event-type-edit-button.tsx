"use client";

import type { EditableEventType } from "@/components/event-type-form";

export function EventTypeEditButton({ event, children, className = "" }: { event: EditableEventType | null; children: React.ReactNode; className?: string }) {
  function edit() {
    window.dispatchEvent(new CustomEvent("tempo:edit-event", { detail: { event } }));
    document.getElementById("booking-link-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return <button className={className} type="button" onClick={edit}>{children}</button>;
}
