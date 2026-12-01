import { Reveal } from "./Reveal";

export type SectionTone = "white" | "sand" | "desk";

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
      className={`scroll-mt-[150px] md:scroll-mt-[72px] ${band ? `${tone === "sand" ? "bg-sand" : tone === "desk" ? "bg-[#ebe7df]" : "bg-white"} py-16 sm:py-20` : "pt-10"} ${className}`}
    >
      <div className={band ? "mx-auto max-w-6xl px-5 sm:px-8" : ""}>
        <Wrap band={band}>
          <header className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-4 ${band ? "mb-10" : "mb-6"}`}>
            <div>
              {band && <span className="mb-4 block h-[3px] w-10 rounded-full bg-orange" aria-hidden />}
              <h2
                id={id ? `${id}-title` : undefined}
                className={`font-medium tracking-[-0.015em] text-ink ${band ? "text-[34px] leading-tight" : "text-[22px]"}`}
              >
                {title}
              </h2>
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </header>
          {children}
        </Wrap>
      </div>
    </section>
  );
}

function Wrap({ band, children }: { band: boolean; children: React.ReactNode }) {
  return band ? <Reveal>{children}</Reveal> : <>{children}</>;
}

export function EmptyNote({ title, children, tone = "neutral" }: { title: string; children?: React.ReactNode; tone?: "neutral" | "warn" }) {
  return (
    <div className={`rounded-[4px] px-5 py-4 ${tone === "warn" ? "bg-orange-50" : "bg-sand"}`}>
      <p className="text-[15px] font-medium text-ink">{title}</p>
      {children && <p className="mt-1 text-[14px] text-mute">{children}</p>}
    </div>
  );
}

/** Quiet text button with a soft hover background. */
export function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-[4px] px-3 py-1.5 text-[14px] font-medium text-ink transition-colors hover:bg-black/[0.05] focus-visible:outline-2 focus-visible:outline-orange"
    >
      {children}
    </button>
  );
}

/** Solid button: primary (brand orange) or secondary (light grey). */
export function Button({
  onClick,
  children,
  variant = "primary",
  type = "button",
  className = "",
}: {
  onClick?: () => void;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={`inline-flex h-10 min-w-[160px] items-center justify-center rounded-[4px] px-6 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange ${
        variant === "primary" ? "bg-orange text-white hover:bg-orange-strong" : "bg-sand text-ink hover:bg-[#e8e8e8]"
      } ${className}`}
    >
      {children}
    </button>
  );
}
