/**
 * Shows only the values that are available, prominently. Fields without data
 * are collected into one muted "Not available" line instead of a grid of
 * empty cells.
 */
export interface Fact {
  label: string;
  value: React.ReactNode | null | undefined;
  hint?: string;
  wide?: boolean;
}

const empty = (v: Fact["value"]) => v === null || v === undefined || v === "" || v === false;

export function Facts({ items, columns = 3, missingNote }: { items: Fact[]; columns?: 2 | 3 | 4; missingNote?: string }) {
  const present = items.filter((f) => !empty(f.value));
  const missing = items.filter((f) => empty(f.value));
  const cols = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[columns];
  return (
    <div>
      {present.length > 0 && (
        <dl className={`grid grid-cols-1 gap-x-8 gap-y-4 ${cols}`}>
          {present.map((f) => (
            <div key={f.label} className={`min-w-0 ${f.wide ? "sm:col-span-2" : ""}`}>
              <dt className="text-[12px] font-medium text-slate-500">{f.label}</dt>
              <dd className="mt-0.5 text-[15px] leading-snug font-medium break-words text-slate-900">
                {f.value}
                {f.hint && <span className="ml-1.5 text-[12px] font-normal text-slate-400">{f.hint}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {missing.length > 0 && (
        <p className={`text-[12px] text-slate-400 ${present.length ? "mt-4" : ""}`}>
          Not available in the source data: {missing.map((f) => f.label).join(", ")}
          {missingNote ? `. ${missingNote}` : ""}
        </p>
      )}
    </div>
  );
}
