import { LOGO_VIEWBOX, logoMarkup } from "@/lib/logo";

interface LogoProps {
  height?: number;
  showTagline?: boolean;
  className?: string;
}

export function Logo({ height = 48, showTagline = false, className = "" }: LogoProps) {
  const width = (LOGO_VIEWBOX.width / LOGO_VIEWBOX.height) * height;
  return (
    <div className={`flex flex-col items-center ${className}`}>
      <svg
        role="img"
        aria-label="PIT, Patent Intelligence & Tracking"
        width={width}
        height={height}
        viewBox={`0 0 ${LOGO_VIEWBOX.width} ${LOGO_VIEWBOX.height}`}
        // Static, trusted markup shared with favicon and PNG export.
        dangerouslySetInnerHTML={{ __html: logoMarkup() }}
      />
      {showTagline && (
        <span className="mt-3 text-[13px] font-medium tracking-[0.06em] text-stone-500">
          Patent Intelligence &amp; Tracking
        </span>
      )}
    </div>
  );
}
