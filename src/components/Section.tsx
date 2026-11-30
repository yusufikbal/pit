export type SectionTone = "white" | "sand";

interface SectionProps {
  id?: string;
  /** Kept for compatibility; not rendered. */
  eyebrow?: string;
  title: string;
  /** Section number ("01"…). When set, the section is full-width with its own background band. */
  number?: string;
  tone?: SectionTone;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Numbered, full-width band (results page) or a plain block with a rule
 * (inside forms). Bands alternate white / sand so the parts of the page are
 * clearly separated.
 */
export function Section({ id, title, number, tone = "white", actions, children, className = "" }: SectionProps) {
  const band = !!number;
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={`scroll-mt-[210px] md:scroll-mt-[124px] ${band ? `${tone === "sand" ? "bg-sand" : "bg-white"} py-14 sm:py-16` : "border-t border-line pt-8"} ${className}`}
    >
      <div className={band ? "mx-auto max-w-6xl px-4 sm:px-6" : ""}>
        <header className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-3 ${band ? "mb-9" : "mb-6"}`}>
          <div>
            {number && <p className="font-mono text-[12.5px] tracking-[0.06em] text-orange-text">§ {number}</p>}
            <h2
              id={id ? `${id}-title` : undefined}
              className={`font-semibold tracking-tight text-ink ${band ? "mt-1.5 text-[30px] leading-tight" : "text-[22px]"}`}
            >
              {title}
            </h2>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </header>
        {children}
      </div>
    </section>
  );
}

export function EmptyNote({ title, children, tone = "neutral" }: { title: string; children?: React.ReactNode; tone?: "neutral" | "warn" }) {
  return (
    <div className={`border-l-2 py-1 pl-4 ${tone === "warn" ? "border-orange" : "border-line"}`}>
      <p className="text-[15px] font-medium text-stone-800">{title}</p>
      {children && <p className="mt-0.5 text-[14px] text-stone-600">{children}</p>}
    </div>
  );
}

/** Plain text button used for secondary actions. */
export function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-[13.5px] font-medium text-ink underline decoration-orange decoration-2 underline-offset-[5px] hover:text-orange-text"
    >
      {children}
    </button>
  );
}
