import { ShieldCheck, ShieldQuestion } from "lucide-react";
import type { LegalStatus as LegalStatusT, LegalStatusCode } from "@/lib/types";

export function statusColor(code: LegalStatusCode): {
  dot: string;
  text: string;
  bg: string;
  border: string;
} {
  if (code === "FINALLY_REVOKED")
    return {
      dot: "#B83A3A",
      text: "#A12F2F",
      bg: "#FDF4F4",
      border: "#F1CFCF",
    };
  if (
    [
      "MAINTAINED_AS_GRANTED",
      "MAINTAINED_AS_AMENDED",
      "NO_OPPOSITION_FILED",
      "OPPOSITION_REJECTED",
    ].includes(code)
  )
    return {
      dot: "#2E7D4F",
      text: "#256B42",
      bg: "#F3FAF5",
      border: "#CBE6D4",
    };
  if (code.startsWith("APPEAL") || code === "REMITTED_TO_OPPOSITION_DIVISION")
    return {
      dot: "#487DC2",
      text: "#2F5F9E",
      bg: "#F3F7FC",
      border: "#D3E1F3",
    };
  if (code === "UNKNOWN")
    return {
      dot: "#94A3B8",
      text: "#475569",
      bg: "#F8FAFC",
      border: "#E2E8F0",
    };
  return { dot: "#C58A36", text: "#8A5A16", bg: "#FCF8F1", border: "#EEDCC0" };
}

/** Compact status badge. */
export function StatusBadge({
  code,
  label,
  large = false,
}: {
  code: LegalStatusCode;
  label: string;
  large?: boolean;
}) {
  const c = statusColor(code);
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-md border font-semibold ${large ? "px-3.5 py-2 text-[17px]" : "px-2.5 py-1 text-[13px] font-medium"}`}
      style={{ color: c.text, background: c.bg, borderColor: c.border }}
    >
      <span
        className={`${large ? "size-2" : "size-1.5"} rounded-full`}
        style={{ background: c.dot }}
        aria-hidden
      />
      {label}
    </span>
  );
}

/** Current procedural status with provenance and reasoning. */
export function LegalStatus({
  status,
  large = false,
}: {
  status: LegalStatusT;
  large?: boolean;
}) {
  return (
    <div>
      {large && (
        <p className="mb-1.5 text-[12px] font-medium text-slate-500">
          Procedural status
        </p>
      )}
      <div
        className={`flex flex-wrap items-center gap-2 ${large ? "lg:justify-end" : ""}`}
      >
        <StatusBadge code={status.code} label={status.label} large={large} />
        {!large && (
          <span
            className="inline-flex items-center gap-1 text-[11.5px] text-slate-500"
            title="This classification is derived by PIT from EPO Register data. It is not an official EPO status."
          >
            {status.verified ? (
              <ShieldCheck className="size-3.5 text-slate-400" aria-hidden />
            ) : (
              <ShieldQuestion className="size-3.5 text-slate-400" aria-hidden />
            )}
            PIT classification{status.verified ? "" : " · not fully verified"}
          </span>
        )}
      </div>
      {status.detail && (
        <p
          className={`mt-2 text-slate-600 ${large ? "text-[14px]" : "text-[13px]"}`}
        >
          {status.detail}
        </p>
      )}
      <details className="group mt-2">
        <summary className="cursor-pointer list-none text-[12px] text-slate-500 hover:text-navy">
          {large && (
            <span>
              PIT classification{status.verified ? "" : " (not fully verified)"}{" "}
              ·{" "}
            </span>
          )}
          <span className="underline decoration-line underline-offset-2">
            How was this determined?
          </span>
        </summary>
        <ul className="mt-2 space-y-1 border-l border-line pl-3 text-left text-[12.5px] text-slate-600">
          {status.reasoning.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
          <li className="text-slate-500">
            EPO Register status:{" "}
            {status.epoStatusText
              ? `“${status.epoStatusText}”`
              : "Not available"}
          </li>
        </ul>
      </details>
    </div>
  );
}
