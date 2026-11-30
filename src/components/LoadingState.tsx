export function LoadingState({ number, demo = false }: { number?: string; demo?: boolean }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-md py-32 text-center">
      <div className="relative mx-auto h-[2px] w-48 overflow-hidden rounded-full bg-sand" aria-hidden>
        <div className="pit-bar absolute inset-y-0 left-0 w-1/3 bg-orange" />
      </div>
      <p className="mt-6 text-[15px] text-mute">
        {demo ? "Loading demo data for " : "Retrieving "}
        {number ? <span className="font-medium text-ink tabular">{number}</span> : "the patent"}
        {demo ? "" : " from the European Patent Register"}
      </p>
    </div>
  );
}
