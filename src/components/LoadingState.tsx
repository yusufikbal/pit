export function LoadingState({ number, demo = false }: { number?: string; demo?: boolean }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-4 py-24 pit-fade-up">
      <div className="flex items-center gap-2" aria-hidden>
        <span className="pit-dot size-2 rounded-full bg-navy" style={{ animationDelay: "0ms" }} />
        <span className="h-px w-6 bg-line" />
        <span className="pit-dot size-2 rounded-full bg-brand-blue" style={{ animationDelay: "150ms" }} />
        <span className="h-px w-6 bg-line" />
        <span className="pit-dot size-2 rounded-full bg-amber" style={{ animationDelay: "300ms" }} />
      </div>
      <p className="text-[13px] text-slate-500">
        {demo ? "Loading demo data for " : "Retrieving "}
        {number ? <span className="font-medium text-slate-700">{number}</span> : "data"}
        {demo ? "…" : " from the European Patent Register…"}
      </p>
    </div>
  );
}
