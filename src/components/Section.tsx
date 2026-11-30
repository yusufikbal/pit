interface SectionProps {
  id?: string;
  /** Kept for compatibility; not rendered (no eyebrow labels in the document layout). */
  eyebrow?: string;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/** Document-style section: serif heading on a hairline rule, no card chrome. */
export function Section({ id, title, actions, children, className = "" }: SectionProps) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className={`border-t border-slate-300 pt-6 ${className}`}>
      <header className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
        <h2 id={id ? `${id}-title` : undefined} className="font-serif text-[22px] leading-tight font-semibold text-navy">
          {title}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function EmptyNote({ title, children, tone = "neutral" }: { title: string; children?: React.ReactNode; tone?: "neutral" | "warn" }) {
  return (
    <div className={`border-l-2 py-1 pl-4 ${tone === "warn" ? "border-amber" : "border-slate-300"}`}>
      <p className="text-[15px] font-medium text-slate-800">{title}</p>
      {children && <p className="mt-0.5 text-[14px] text-slate-600">{children}</p>}
    </div>
  );
}

/** Plain text button used for secondary actions. */
export function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-[13.5px] font-medium text-brand-blue underline decoration-slate-300 underline-offset-4 hover:text-navy hover:decoration-navy"
    >
      {children}
    </button>
  );
}
