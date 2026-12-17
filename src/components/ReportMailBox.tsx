"use client";

import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/dates";
import { parseRecipients } from "@/lib/mail/recipients";
import type { RecordCheck } from "@/lib/library/check";

interface Settings {
  recipients: string[];
  afterCheck: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  lastSent: { at: string; to: number; by: string; error: string | null; test?: boolean } | null;
}
interface MailView {
  settings: Settings;
  problem: string | null;
  from: string | null;
  mode: "smtp" | "resend" | null;
}

/** Fired by the check panel when a check of every medicine has finished. */
export const FULL_CHECK_EVENT = "pit:library-check-complete";

/** E-mail the library check report (Excel attached) to saved recipients: now or after each full check. */
export function ReportMailBox({
  report,
  running,
  file,
}: {
  report: { checked: number; lastRun: string | null } | null;
  running: boolean;
  /** A file checked without publishing it: its results are sent with the request (not stored). */
  file?: { name: string; records: number; results: RecordCheck[] };
}) {
  const fieldId = file ? "pit-file-report-recipients" : "pit-report-recipients";
  const canSend = !!report?.checked && !running;
  const [view, setView] = useState<MailView | null>(null);
  const [text, setText] = useState("");
  const [afterCheck, setAfterCheck] = useState(false);
  const [busy, setBusy] = useState<"save" | "send" | "test" | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const apply = (v: MailView | null) => {
    setView(v);
    if (v) {
      setText(v.settings.recipients.join("\n"));
      setAfterCheck(v.settings.afterCheck);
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
    if (file) return;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- registered once per mode
  }, [!!file]);

  const parsed = parseRecipients(text);
  const dirty =
    !!view &&
    (parsed.valid.join(",") !== view.settings.recipients.join(",") || afterCheck !== view.settings.afterCheck);

  const save = async () => {
    setBusy("save");
    setNote(null);
    try {
      apply((await call("PUT", { recipients: text, afterCheck })) as MailView);
      setNote({ ok: true, text: "Saved." });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  /** Sends at once: recipients typed but not saved yet are saved first. */
  const send = async (reason: "manual" | "test") => {
    setBusy(reason === "test" ? "test" : "send");
    setNote(null);
    try {
      if (dirty) apply((await call("PUT", { recipients: text, afterCheck })) as MailView);
      const r = (await call("POST", reason === "manual" && file ? { reason: "file", file } : { reason })) as { to: number; view: MailView };
      setView(r.view);
      setNote({
        ok: true,
        text: `${reason === "test" ? "Test e-mail" : "Report"} sent to ${r.to} recipient(s). Not in the inbox within a few minutes? Look in the spam folder.`,
      });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
      // The failure is also kept with the settings ("Last sent … failed").
      fetch("/api/library-check/mail", { cache: "no-store" })
        .then((res) => res.json())
        .then((b: { ok: boolean; data?: MailView | null }) => b.ok && b.data && setView(b.data))
        .catch(() => undefined);
    } finally {
      setBusy(null);
    }
  };

  if (!view) return null;
  const last = view.settings.lastSent;
  // Why sending is not possible right now (shown instead of a silently disabled button).
  const blocked = view.problem
    ? null
    : parsed.invalid.length
      ? "Correct the addresses above."
      : !parsed.valid.length
        ? "Add at least one recipient."
        : null;
  return (
    <div className="mt-5 rounded-[8px] border border-line p-4">
      <p className="text-[14px] font-medium text-ink">{file ? "Send this file check by e-mail" : "Send the report by e-mail"}</p>
      <p className="mt-0.5 text-[12.5px] text-mute">
        The Excel report goes to these addresses, with the errors listed in the message.
      </p>
      {!view.problem && (
        <p className="mt-1 text-[12.5px] text-[#256B42]">
          E-mail is set up: {view.mode === "smtp" ? "Gmail / SMTP" : "Resend"} · sender {view.from}
        </p>
      )}
      {view.problem && <p className="mt-2 rounded-[6px] bg-[#FFF8E8] px-3 py-2 text-[13px] text-[#8a5a00]">{view.problem}</p>}
      <label className="mt-3 block text-[12.5px] text-mute" htmlFor={fieldId}>
        Recipients (one per line or separated by commas)
      </label>
      <textarea
        id={fieldId}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="name@company.com"
        className="mt-1 w-full rounded-[8px] border border-line px-3 py-2 text-[13.5px] outline-none focus:border-ink/40"
      />
      {parsed.invalid.length > 0 && <p className="mt-1 text-[12.5px] text-[#A12F2F]">Not an e-mail address: {parsed.invalid.slice(0, 3).join(", ")}</p>}
      {!file && (
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={afterCheck} onChange={(e) => setAfterCheck(e.target.checked)} />
            Send after each full check
          </label>
        </div>
      )}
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
          onClick={() => void send("test")}
          disabled={!!busy || !!blocked || !!view.problem}
          className="h-9 rounded-[8px] border border-line px-4 text-[13.5px] font-medium text-ink hover:border-ink/40 disabled:opacity-50"
        >
          {busy === "test" ? "Sending…" : "Send test e-mail"}
        </button>
        <button
          type="button"
          onClick={() => void send("manual")}
          disabled={!!busy || !!blocked || !!view.problem || !canSend}
          className="h-9 rounded-[8px] bg-ink px-4 text-[13.5px] font-medium text-white hover:bg-black disabled:opacity-50"
        >
          {busy === "send" ? "Sending…" : file ? "Send this check" : "Send current report"}
        </button>
        {note && <span className={`text-[13px] ${note.ok ? "text-[#256B42]" : "text-[#A12F2F]"}`}>{note.text}</span>}
      </div>
      {report?.checked ? (
        <p className="mt-2 text-[12.5px] text-mute">
          {file ? `This check of ${file.name}: ` : "Current report: "}
          {report.checked} medicines checked{report.lastRun ? `, last run ${formatDateTime(report.lastRun)}` : ""}. It is sent as it is, without a new check.
          {file ? " The recipients are the same as for the library check." : ""}
        </p>
      ) : null}
      {(blocked || (!canSend && !view.problem)) && (
        <p className="mt-2 text-[12.5px] text-orange-text">
          {blocked ??
            (running
              ? "The check is running: the report can be sent when it has finished (or after Stop)."
              : "No report yet: run “Check … medicines” above once. The test e-mail works without it.")}
        </p>
      )}
      {last && (
        <p className={`mt-2 text-[12px] ${last.error ? "text-[#A12F2F]" : "text-mute"}`}>
          {last.error ? "Last attempt failed" : `Last ${last.test ? "test e-mail" : "report"} sent`} {formatDateTime(last.at)} · {last.to} recipient(s) · {last.by}
          {last.error && `: ${last.error}`}
        </p>
      )}
    </div>
  );
}
