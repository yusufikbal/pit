"use client";

import { Search } from "lucide-react";
import { useState } from "react";

interface PatentSearchProps {
  initialValue?: string;
  onSearch: (value: string) => void;
  compact?: boolean;
  disabled?: boolean;
}

export function PatentSearch({ initialValue = "", onSearch, compact = false, disabled = false }: PatentSearchProps) {
  const [value, setValue] = useState(initialValue);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (value.trim()) onSearch(value.trim());
  };

  return (
    <form role="search" onSubmit={submit} className="w-full" aria-label="Search European patent">
      <div
        className={`group relative flex items-center rounded-full border border-line bg-white transition-[box-shadow,border-color,height] duration-300 hover:border-slate-300 focus-within:border-brand-blue focus-within:shadow-[0_0_0_4px_rgba(72,125,194,0.12)] ${
          compact ? "h-11" : "h-14"
        }`}
      >
        <input
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={!compact}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Enter an EP patent number"
          aria-label="EP patent number"
          className={`h-full w-full rounded-full bg-transparent pl-6 pr-14 text-slate-900 placeholder:text-slate-400 outline-none tabular ${
            compact ? "text-[15px]" : "text-[17px]"
          }`}
        />
        <button
          type="submit"
          disabled={disabled}
          aria-label="Search"
          className={`absolute right-1.5 flex items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-surface hover:text-navy focus-visible:outline-2 focus-visible:outline-brand-blue disabled:opacity-50 ${
            compact ? "size-8" : "size-11"
          }`}
        >
          <Search className={compact ? "size-[18px]" : "size-5"} aria-hidden />
        </button>
      </div>
    </form>
  );
}
