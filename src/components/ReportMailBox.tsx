"use client";

import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/dates";
import { parseRecipients } from "@/lib/mail/recipients";

interface Settings {
  recipients: string[];
  afterCheck: boolean;
  weekly: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  lastSent: { at: string; to: number; by: string; error: string | null } | null;
}
interface MailView {
  settings: Settings;
  problem: string | null;
  from: string | null;
}

/** Fired by the check panel when a check of every medicine has finished. */
export const FULL_CHECK_EVENT = "pit:library-check-complete";

/** E-mail the library check report (Excel attached) to saved recipients: now, after each full check, weekly. */
export function ReportMailBox({ canSend }: { canSend: boolean }) {
  const [view, setView] = useState<MailView | null>(null);
  const [text, setText] = useState("");
  const [afterCheck, setAfterCheck] = useState(false);
  const [weekly, setWeekly] = useState(false);
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const apply = (v: MailView | null) => {
    setView(v);
    if (v) {
      setText(v.settings.recipients.join("\n"));
      setAfterCheck(v.settings.afterCheck);
      setWeekly(v.settings.weekly);
    }
  };
  useEffect(() => {
    fetch("/api/library-check/mail", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: { ok: boolean; data?: MailView | null }) => apply(b.ok ? (b.data ?? null) : null))
      .catch(() => apply(null));
  }, []);

  const call = async (method: "PUT" | "POST", body: unknown) => {
    const res = await fetch("/api/library-check/mail", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const b = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: unknown; error?: { message: string } };
    if (!res.ok || !b.ok) throw new Error(b.error?.message ?? `HTTP ${res.status}`);
    return b.data;
  };

  // After a full check run, send if that option is on (the server checks again).
  useEffect(() => {
    const onDone = () => {
      call("POST", { reason: "after-check" })
        .then((d) => {
          const r = d as { sent: boolean; to?: number; view: MailView };
          setView(r.view);
          if (r.sent) setNote({ ok: true, text: `Report sent to ${r.to} recipient(s) after the check.` });
        })
        .catch((e: Error) => setNote({ ok: false, text: `Report not sent after the check: ${e.message}` }));
    };
    window.addEventListener(FULL_CHECK_EVENT, onDone);
    return () => window.removeEventListener(FULL_CHECK_EVENT, onDone);
  }, []);

  const parsed = parseRecipients(text);
  const dirty =
    !!view &&
    (parsed.valid.join(",") !== view.settings.recipients.join(",") || afterCheck !== view.settings.afterCheck || weekly !== view.settings.weekly);

  const save = async () => {
    setBusy("save");
    setNote(null);
    try {
      apply((await call("PUT", { recipients: text, afterCheck, weekly })) as MailView);
      setNote({ ok: true, text: "Saved." });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const send = async () => {
    setBusy("send");
    setNote(null);
    try {
      const r = (await call("POST", { reason: "manual" })) as { to: number; view: MailView };
      setView(r.view);
      setNote({ ok: true, text: `Report sent to ${r.to} recipient(s).` });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  if (!view) return null;
  const last = view.settings.lastSent;
  return (
    <div className="mt-5 rounded-[8px] border border-line p-4">
      <p className="text-[14px] font-medium text-ink">Send the report by e-mail</p>
      <p className="mt-0.5 text-[12.5px] text-mute">
        The Excel report goes to these addresses, with the errors listed in the message.
        {view.from ? ` Sender: ${view.from}.` : ""}
      </p>
      {view.problem && <p className="mt-2 rounded-[6px] bg-orange-50 px-3 py-2 text-[13px] text-orange-text">{view.problem}</p>}
      <label className="mt-3 block text-[12.5px] text-mute" htmlFor="pit-report-recipients">
        Recipients (one per line or separated by commas)
      </label>
      <textarea
        id="pit-report-recipients"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="name@company.com"
        className="mt-1 w-full rounded-[8px] border border-line px-3 py-2 text-[13.5px] outline-none focus:border-ink/40"
      />
      {parsed.invalid.length > 0 && <p className="mt-1 text-[12.5px] text-[#A12F2F]">Not an e-mail address: {parsed.invalid.slice(0, 3).join(", ")}</p>}
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={afterCheck} onChange={(e) => setAfterCheck(e.target.checked)} />
          Send after each full check
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />
          Send every Monday morning
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || !!busy || parsed.invalid.length > 0}
          className="h-9 rounded-[8px] border border-line px-4 text-[13.5px] font-medium text-ink hover:border-ink/40 disabled:opacity-50"
        >
          {busy === "save" ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => void send()}
          disabled={!!busy || dirty || !view.settings.recipients.length || !!view.problem || !canSend}
          className="h-9 rounded-[8px] bg-ink px-4 text-[13.5px] font-medium text-white hover:bg-black disabled:opacity-50"
          title={dirty ? "Save the recipients first" : undefined}
        >
          {busy === "send" ? "Sending…" : "Send now"}
        </button>
        {note && <span className={`text-[13px] ${note.ok ? "text-[#256B42]" : "text-[#A12F2F]"}`}>{note.text}</span>}
      </div>
      {last && (
        <p className="mt-2 text-[12px] text-mute">
          Last sent {formatDateTime(last.at)} to {last.to} recipient(s) · {last.by}
          {last.error && <span className="text-[#A12F2F]"> · failed: {last.error}</span>}
        </p>
      )}
    </div>
  );
}
