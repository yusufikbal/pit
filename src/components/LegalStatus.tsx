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

/** Compact status label (lists). */
export function StatusBadge({ code, label }: { code: LegalStatusCode; label: string; large?: boolean }) {
  const c = statusColor(code);
  return (
    <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium" style={{ color: c.text }}>
      <span className="size-2 rounded-full" style={{ background: c.dot }} aria-hidden />
      {label}
    </span>
  );
}

/** Current procedural status with its basis. */
export function LegalStatus({ status, large = false }: { status: LegalStatusT; large?: boolean }) {
  const c = statusColor(status.code);
  return (
    <div className={large ? "border-l-[3px] pl-4" : ""} style={large ? { borderColor: c.dot } : undefined}>
      {large && <p className="text-[12.5px] text-slate-500">Procedural status</p>}
      {large ? (
        <p className="mt-0.5 text-[21px] leading-snug font-semibold" style={{ color: c.text }}>
          {status.label}
        </p>
      ) : (
        <StatusBadge code={status.code} label={status.label} />
      )}
      {status.detail && <p className={`mt-1 text-slate-600 ${large ? "text-[14px]" : "text-[13px]"}`}>{status.detail}</p>}
      <details className="mt-2">
        <summary className="cursor-pointer list-none text-[12.5px] text-slate-500 hover:text-navy">
          <span className="underline decoration-slate-300 underline-offset-4">Basis of classification</span>
          {!status.verified && <span className="ml-1.5 text-slate-400">(not fully verified)</span>}
        </summary>
        <ul className="mt-2 space-y-1.5 text-left text-[13px] leading-relaxed text-slate-600">
          {status.reasoning.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
          <li className="text-slate-500">
            Register status: {status.epoStatusText ? `“${status.epoStatusText}”` : "not available"}. This classification is
            made by PIT and is not an official EPO statement.
          </li>
        </ul>
      </details>
    </div>
  );
}
