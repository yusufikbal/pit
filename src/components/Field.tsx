export const NOT_AVAILABLE = "Not available";

interface FieldProps {
  label: string;
  value?: React.ReactNode;
  hint?: string;
  className?: string;
}

/** Label/value pair. Missing values are shown as "Not available". */
export function Field({ label, value, hint, className = "" }: FieldProps) {
  const empty = value === null || value === undefined || value === "" || value === NOT_AVAILABLE;
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className="text-[11.5px] font-medium tracking-wide text-stone-500">{label}</dt>
      <dd className={`mt-1 text-[14px] leading-snug break-words ${empty ? "text-stone-400" : "text-stone-900"}`}>
        {empty ? NOT_AVAILABLE : value}
        {hint && !empty && <span className="ml-1.5 text-[11.5px] text-stone-400">{hint}</span>}
      </dd>
    </div>
  );
}
