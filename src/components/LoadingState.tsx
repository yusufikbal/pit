export function LoadingState({ number, demo = false }: { number?: string; demo?: boolean }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-md py-24 text-center">
      <div className="relative mx-auto h-[2px] w-40 overflow-hidden bg-stone-200" aria-hidden>
        <div className="pit-bar absolute inset-y-0 left-0 w-1/3 bg-navy" />
      </div>
      <p className="mt-5 text-[14px] text-stone-600">
        {demo ? "Loading demo data for " : "Retrieving "}
        {number ? <span className="font-semibold text-navy tabular">{number}</span> : "the patent"}
        {demo ? "" : " from the European Patent Register"}
      </p>
    </div>
  );
}
