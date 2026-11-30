"use client";

import { CalendarDays } from "lucide-react";
import { useId, useRef } from "react";
import { parseEpoDate } from "@/lib/dates";

interface DateInputProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  required?: boolean;
}

/** Date field in DD.MM.YYYY with an optional native calendar picker. */
export function DateInput({ label, value, onChange, hint, required }: DateInputProps) {
  const id = useId();
  const pickerRef = useRef<HTMLInputElement>(null);
  const iso = value.trim() ? parseEpoDate(value.trim()) : null;
  const invalid = value.trim() !== "" && !iso;

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[12px] font-medium text-slate-600">
        {label}
        {required && <span className="text-amber-text" aria-hidden> *</span>}
      </label>
      <div
        className={`relative mt-1 flex h-9 items-center rounded-md border bg-white transition-colors focus-within:border-brand-blue ${
          invalid ? "border-[#D97777]" : "border-line hover:border-slate-300"
        }`}
      >
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD.MM.YYYY"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            const p = parseEpoDate(value.trim());
            if (p) {
              const [y, m, d] = p.split("-");
              onChange(`${d}.${m}.${y}`);
            }
          }}
          aria-invalid={invalid}
          aria-describedby={invalid || hint ? `${id}-hint` : undefined}
          className="h-full w-full min-w-0 rounded-md bg-transparent px-2.5 text-[13.5px] text-slate-900 outline-none placeholder:text-slate-300 tabular"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Pick ${label}`}
          onClick={() => {
            const el = pickerRef.current;
            if (!el) return;
            el.value = iso ?? "";
            try {
              el.showPicker();
            } catch {
              el.click();
            }
          }}
          className="mr-1 flex size-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-surface hover:text-navy"
        >
          <CalendarDays className="size-4" aria-hidden />
        </button>
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none absolute size-0 opacity-0"
          onChange={(e) => {
            const v = e.target.value;
            if (v) {
              const [y, m, d] = v.split("-");
              onChange(`${d}.${m}.${y}`);
            }
          }}
        />
      </div>
      {(invalid || hint) && (
        <p id={`${id}-hint`} className={`mt-1 text-[11.5px] ${invalid ? "text-[#A12F2F]" : "text-slate-400"}`}>
          {invalid ? "Use DD.MM.YYYY" : hint}
        </p>
      )}
    </div>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="block text-[12px] font-medium text-slate-600">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2.5 text-[13.5px] text-slate-900 outline-none transition-colors placeholder:text-slate-300 hover:border-slate-300 focus:border-brand-blue"
      />
    </div>
  );
}

export function SelectInput<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[12px] font-medium text-slate-600">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="mt-1 h-9 w-full rounded-md border border-line bg-white px-2 text-[13.5px] text-slate-900 outline-none hover:border-slate-300 focus:border-brand-blue"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function CheckInput({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="mt-6 inline-flex cursor-pointer items-center gap-2 text-[13px] text-slate-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[#102238]" />
      {label}
    </label>
  );
}
