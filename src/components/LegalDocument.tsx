/**
 * Building blocks for the "legal file" look of the Opposition and Appeal
 * sections: paper sheets, typewritten fields, ruled ledgers and ink stamps.
 * The documents are PIT's own compilations and say so; they do not imitate
 * official EPO forms.
 */

export type StampTone = "red" | "green" | "orange" | "ink";

const STAMP_COLOR: Record<StampTone, string> = {
  red: "#B3261E",
  green: "#1F6B3E",
  orange: "#C2540A",
  ink: "#2F3B66",
};

export function Stamp({
  text,
  sub,
  tone,
  rotate = -7,
  className = "",
}: {
  text: string;
  sub?: string | null;
  tone: StampTone;
  rotate?: number;
  className?: string;
}) {
  const color = STAMP_COLOR[tone];
  return (
    <div
      role="img"
      aria-label={`Stamp: ${text}${sub ? `, ${sub}` : ""}`}
      className={`pit-ink pit-stamp-in inline-flex select-none flex-col items-center rounded-[6px] border-[3px] px-4 py-1.5 text-center ${className}`}
      style={{ color, borderColor: color, ["--r" as string]: `${rotate}deg`, boxShadow: `inset 0 0 0 2px #fbf8f1, inset 0 0 0 3.5px ${color}` }}
    >
      <span className="font-type text-[17px] leading-tight font-bold tracking-[0.12em] uppercase">{text}</span>
      {sub && <span className="font-type mt-0.5 text-[11.5px] font-bold tracking-[0.18em] uppercase">{sub}</span>}
    </div>
  );
}

/** A sheet of paper with an index tab, a document heading and an optional stamp. */
export function DocSheet({
  tab,
  title,
  reference,
  note,
  stamp,
  children,
  footer,
  stacked = true,
  className = "",
}: {
  tab?: string;
  title: string;
  reference?: React.ReactNode;
  note?: string;
  stamp?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  stacked?: boolean;
  className?: string;
}) {
  return (
    <div className={`relative ${tab ? "pt-7" : ""} ${className}`}>
      {tab && (
        <span className="absolute top-0 left-6 rounded-t-[6px] bg-orange px-4 py-1.5 text-[11px] font-semibold tracking-[0.16em] text-white uppercase shadow-[0_-1px_4px_rgba(0,0,0,0.08)]">
          {tab}
        </span>
      )}
      <article className={`${stacked ? "pit-paper-stack" : ""} isolate`}>
        <div className="pit-paper relative rounded-[2px] px-6 py-7 text-[#2b2418] sm:px-10 sm:py-9">
          <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-double border-[#2b2418]/25 pb-5">
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold tracking-[0.22em] text-[#7a6a4f] uppercase">Patent Intelligence &amp; Tracking · Case file</p>
              <h3 className="font-type mt-1.5 text-[24px] leading-tight font-bold tracking-[0.04em] uppercase">{title}</h3>
              {reference && <div className="font-type mt-1.5 text-[14px] text-[#4a3f2c]">{reference}</div>}
              {note && <p className="mt-2 text-[11.5px] text-[#8a7a5e] italic">{note}</p>}
            </div>
            {stamp && <div className="shrink-0 pt-1">{stamp}</div>}
          </header>
          <div className="pt-6">{children}</div>
          {footer && (
            <footer className="font-type mt-8 flex flex-wrap justify-between gap-3 border-t border-dashed border-[#2b2418]/25 pt-4 text-[12px] text-[#7a6a4f]">
              {footer}
            </footer>
          )}
        </div>
      </article>
    </div>
  );
}

/** A typed form field: small-caps label above a typewritten value on a dotted line. */
export function DocField({ label, value, wide = false }: { label: string; value: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2 lg:col-span-3" : ""}`}>
      <dt className="text-[10.5px] font-semibold tracking-[0.16em] text-[#7a6a4f] uppercase">{label}</dt>
      <dd className="font-type mt-1 border-b border-dotted border-[#2b2418]/40 pb-1 text-[15.5px] leading-snug break-words text-[#1f1a10]">
        {value}
      </dd>
    </div>
  );
}

export function DocFields({
  items,
  missingNote,
}: {
  items: { label: string; value: React.ReactNode | null | undefined; wide?: boolean }[];
  missingNote?: string;
}) {
  const present = items.filter((i) => i.value !== null && i.value !== undefined && i.value !== "");
  const missing = items.filter((i) => !present.includes(i));
  return (
    <div>
      {present.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {present.map((i) => (
            <DocField key={i.label} label={i.label} value={i.value} wide={i.wide} />
          ))}
        </dl>
      )}
      {missing.length > 0 && (
        <p className="font-type mt-5 text-[12.5px] text-[#8a7a5e]">
          NOT RECORDED: {missing.map((i) => i.label.toLowerCase()).join(" · ")}
          {missingNote ? `. ${missingNote}` : ""}
        </p>
      )}
    </div>
  );
}

/** Section heading inside a document ("1. Proceedings"). */
export function DocHeading({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h4 className="mt-8 mb-4 flex items-baseline gap-3 text-[11px] font-semibold tracking-[0.2em] text-[#7a6a4f] uppercase first:mt-0">
      <span className="font-type text-[13px] text-[#2b2418]">{n}.</span>
      {children}
      <span className="h-px flex-1 bg-[#2b2418]/15" aria-hidden />
    </h4>
  );
}
