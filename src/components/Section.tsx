interface SectionProps {
  id?: string;
  eyebrow: string;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function Section({ id, eyebrow, title, actions, children, className = "" }: SectionProps) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className={`rounded-lg border border-line bg-white ${className}`}>
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-400 uppercase">{eyebrow}</p>
          <h2 id={id ? `${id}-title` : undefined} className="mt-0.5 text-[16px] font-semibold text-navy">
            {title}
          </h2>
        </div>
        {actions}
      </header>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  );
}

export function EmptyNote({ title, children, tone = "neutral" }: { title: string; children?: React.ReactNode; tone?: "neutral" | "warn" }) {
  return (
    <div className={`rounded-md border px-4 py-3 ${tone === "warn" ? "border-amber/40 bg-[#FCF8F1]" : "border-line bg-[#F8FAFC]"}`}>
      <p className="text-[14px] font-medium text-slate-800">{title}</p>
      {children && <p className="mt-0.5 text-[13px] text-slate-600">{children}</p>}
    </div>
  );
}
