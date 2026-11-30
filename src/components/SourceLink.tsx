import { ExternalLink } from "lucide-react";

interface SourceLinkProps {
  href: string | null | undefined;
  children?: React.ReactNode;
  title?: string;
  className?: string;
  iconOnly?: boolean;
}

/** External link to an official EPO page (opens in a new tab). */
export function SourceLink({ href, children, title, className = "", iconOnly = false }: SourceLinkProps) {
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={iconOnly ? title : undefined}
      className={`inline-flex items-center gap-1 text-brand-blue hover:text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue rounded-sm ${className}`}
    >
      {!iconOnly && <span className="underline decoration-line underline-offset-2">{children}</span>}
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
    </a>
  );
}
