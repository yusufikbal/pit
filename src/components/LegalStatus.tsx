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
      dot: "#2B2B2B",
      text: "#2B2B2B",
      bg: "#F6F4F1",
      border: "#E6E2DD",
    };
  if (code === "UNKNOWN")
    return {
      dot: "#A8A29E",
      text: "#5E5A55",
      bg: "#F6F4F1",
      border: "#E6E2DD",
    };
  return { dot: "#F07F22", text: "#B8540B", bg: "#FFF6EE", border: "#FDE7D4" };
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
    <div className={large ? "rounded-[6px] bg-sand px-6 py-5" : ""}>
      {large && (
        <p className="flex items-center gap-2 text-[13px] text-mute">
          <span className="size-2 rounded-full" style={{ background: c.dot }} aria-hidden />
          Procedural status
        </p>
      )}
      {large ? (
        <p className="mt-2 text-[24px] leading-tight font-medium tracking-[-0.01em]" style={{ color: c.text }}>
          {status.label}
        </p>
      ) : (
        <StatusBadge code={status.code} label={status.label} />
      )}
      {status.detail && <p className={`mt-2 text-mute ${large ? "text-[14px]" : "text-[13px]"}`}>{status.detail}</p>}
      <details className="mt-3">
        <summary className="cursor-pointer list-none text-[13px] font-medium text-ink/70 hover:text-ink">
          Basis of classification{!status.verified && <span className="ml-1.5 font-normal text-mute">(not fully verified)</span>}
        </summary>
        <ul className="mt-2 space-y-1.5 text-left text-[13px] leading-relaxed text-mute">
          {status.reasoning.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
          <li>
            Register status: {status.epoStatusText ? `“${status.epoStatusText}”` : "not available"}. This classification is
            made by PIT and is not an official EPO statement.
          </li>
        </ul>
      </details>
    </div>
  );
}
