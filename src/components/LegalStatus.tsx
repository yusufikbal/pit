import { formatDate } from "@/lib/dates";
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
  if (["APPLICATION_REFUSED", "APPLICATION_WITHDRAWN"].includes(code))
    return { dot: "#8A8580", text: "#5E5A55", bg: "#F4F4F4", border: "#E5E5E5" };
  if (["UNDER_EXAMINATION", "GRANT_INTENDED", "APPLICATION_PUBLISHED"].includes(code))
    return { dot: "#393C41", text: "#393C41", bg: "#F4F4F4", border: "#E5E5E5" };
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
export function LegalStatus({ status, large = false, dark = false }: { status: LegalStatusT; large?: boolean; dark?: boolean }) {
  const c = statusColor(status.code);
  // The appeal dot is near-black; on the dark band it would disappear.
  const dot = dark && c.dot === "#2B2B2B" ? "#FFFFFF" : c.dot;
  // On the dark band the status colour is shown by the dot and a tinted panel; text stays light.
  const panel = large
    ? dark
      ? "rounded-[10px] border border-white/10 bg-white/[0.06] px-6 py-5 backdrop-blur-sm"
      : "rounded-[10px] bg-sand px-6 py-5"
    : "";
  return (
    <div className={panel}>
      {large && (
        <p className={`flex items-center gap-2 text-[13px] ${dark ? "text-white/55" : "text-mute"}`}>
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full opacity-40" style={{ background: dot }} />
            <span className="relative inline-flex size-2.5 rounded-full" style={{ background: dot }} />
          </span>
          Procedural status
        </p>
      )}
      {status.breakdown ? (
        <Breakdown status={status} large={large} dark={dark} />
      ) : large ? (
        <p
          className="mt-2.5 text-[26px] leading-tight font-medium tracking-[-0.01em]"
          style={{ color: dark ? "#ffffff" : c.text }}
        >
          {status.label}
        </p>
      ) : (
        <StatusBadge code={status.code} label={status.label} />
      )}
      {status.detail && !status.breakdown && (
        <p className={`mt-2 ${large ? "text-[14px]" : "text-[13px]"} ${dark ? "text-white/60" : "text-mute"}`}>{status.detail}</p>
      )}
      <details className="mt-3">
        <summary
          className={`cursor-pointer list-none text-[13px] font-medium ${dark ? "text-white/70 hover:text-white" : "text-ink/70 hover:text-ink"}`}
        >
          Basis of classification →{!status.verified && <span className="ml-1.5 font-normal opacity-70">(not fully verified)</span>}
        </summary>
        <ul className={`mt-2 space-y-1.5 text-left text-[13px] leading-relaxed ${dark ? "text-white/60" : "text-mute"}`}>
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

/** Pending appeal: the opposition outcome and the appeal status on two lines. */
function Breakdown({ status, large, dark }: { status: LegalStatusT; large: boolean; dark: boolean }) {
  const b = status.breakdown!;
  const caption = dark ? "text-white/55" : "text-mute";
  const value = large ? "text-[22px] leading-tight font-medium tracking-[-0.01em]" : "text-[14px] font-medium";
  const color = dark ? "#ffffff" : "#171A20";
  const rows = [
    { k: "Opposition outcome", v: b.oppositionOutcome, date: b.decisionDate },
    { k: "Appeal status", v: b.appealStatus, date: null },
  ];
  return (
    <dl className={large ? "mt-3 space-y-3" : "space-y-1.5"}>
      {rows.map((r) => (
        <div key={r.k}>
          <dt className={`${large ? "text-[12.5px]" : "text-[12px]"} ${caption}`}>{r.k}</dt>
          <dd className={value} style={{ color }}>
            {r.v}
            {r.date && <span className={`ml-2 text-[14px] font-normal ${caption}`}>{formatDate(r.date)}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
