"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Check, Sparkles } from "lucide-react";

type Draft = {
  id: string;
  actionType: string;
  payload: Record<string, unknown>;
  summary: string;
  expiresAt: string;
};

type Message = { id: number; role: "user" | "assistant"; text: string; draft?: Draft };

const starters = [
  "Open every Monday from 9 to 12 and 2 to 5",
  "Close 14 August 2026 because I’m away",
  "Use 10:00–12:00 and 15:00–17:00 on 21 August 2026",
];

export function Copilot() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [nextId, setNextId] = useState(1);

  async function ask(event?: FormEvent) {
    event?.preventDefault();
    const request = message.trim();
    if (!request || busy) return;
    const userId = nextId;
    setNextId((current) => current + 2);
    setMessages((current) => [...current, { id: userId, role: "user", text: request }]);
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: request }),
      });
      const data = await response.json() as { message?: string; error?: string; draft?: Draft };
      setMessages((current) => [...current, {
        id: userId + 1,
        role: "assistant",
        text: data.message ?? data.error ?? "Tempo could not read that request.",
        draft: data.draft,
      }]);
    } catch {
      setMessages((current) => [...current, { id: userId + 1, role: "assistant", text: "Tempo could not connect. Try the request again." }]);
    } finally {
      setBusy(false);
    }
  }

  async function confirm(draft: Draft, messageId: number) {
    setConfirmingId(draft.id);
    try {
      const response = await fetch(`/api/copilot/${draft.id}/confirm`, { method: "POST" });
      const data = await response.json() as { message?: string; error?: string };
      setMessages((current) => current.map((item) => item.id === messageId ? {
        ...item,
        text: data.message ?? data.error ?? "Tempo could not apply that proposal.",
        draft: response.ok ? undefined : item.draft,
      } : item));
      if (response.ok) router.refresh();
    } catch {
      setMessages((current) => current.map((item) => item.id === messageId ? { ...item, text: "Tempo could not apply that proposal. Try again." } : item));
    } finally {
      setConfirmingId(null);
    }
  }

  function selectStarter(starter: string) {
    setMessage(starter);
    document.getElementById("tempo-command")?.focus();
  }

  return <section className="tempo-operator" aria-labelledby="tempo-operator-title">
    <header className="tempo-operator-heading">
      <div className="tempo-operator-mark"><Sparkles size={17} /></div>
      <div><p className="ledger-kicker">Tempo operator</p><h2 id="tempo-operator-title">Say what should change.</h2></div>
      <p>It reads your current schedule, prepares the exact change, and waits for your approval.</p>
    </header>

    {messages.length > 0 && <div className="tempo-conversation" aria-live="polite">
      {messages.map((item) => <article className={`tempo-message ${item.role}`} key={item.id}>
        <span>{item.role === "user" ? "You" : "Tempo"}</span>
        <p>{item.text}</p>
        {item.draft && <div className="tempo-proposal">
          <small>Proposed change</small>
          <strong>{item.draft.summary}</strong>
          <div><button type="button" onClick={() => confirm(item.draft!, item.id)} disabled={confirmingId === item.draft.id}><Check size={14} />{confirmingId === item.draft.id ? "Applying…" : "Apply change"}</button><span>Expires in 30 minutes</span></div>
        </div>}
      </article>)}
      {busy && <article className="tempo-message assistant is-thinking"><span>Tempo</span><p>Reading your schedule…</p></article>}
    </div>}

    <form className="tempo-command" onSubmit={ask}>
      <label htmlFor="tempo-command">Ask in plain English</label>
      <div><textarea id="tempo-command" value={message} maxLength={2000} rows={2} onChange={(event) => setMessage(event.target.value)} placeholder="Close next Friday, or open Tuesdays from 10 until 4…" /><button type="submit" aria-label="Send to Tempo" disabled={busy || !message.trim()}><ArrowUp size={17} /></button></div>
    </form>

    {messages.length === 0 && <div className="tempo-starters"><span>Try one</span>{starters.map((starter) => <button type="button" key={starter} onClick={() => selectStarter(starter)}>{starter}</button>)}</div>}
  </section>;
}
