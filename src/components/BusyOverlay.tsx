"use client";

/** A large, clear "working" indicator over a panel while a file is uploaded and checked. */
export function BusyOverlay({ label, detail }: { label: string; detail?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pit-fade-up absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 rounded-[inherit] bg-white/90 backdrop-blur-[2px]"
    >
      <span className="relative block size-16">
        <span className="absolute inset-0 rounded-full border-[5px] border-orange/15" />
        <span className="absolute inset-0 animate-spin rounded-full border-[5px] border-transparent border-t-orange [animation-duration:900ms]" />
      </span>
      <span className="text-center">
        <span className="block text-[17px] font-medium text-ink">{label}</span>
        {detail && <span className="mt-1 block text-[13.5px] text-mute">{detail}</span>}
      </span>
    </div>
  );
}
