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
        className={`relative flex items-center rounded-md border border-slate-300 bg-white transition-[border-color,box-shadow] hover:border-slate-400 focus-within:border-navy focus-within:shadow-[0_0_0_3px_rgba(16,34,56,0.08)] ${
          compact ? "h-10" : "h-[52px]"
        }`}
      >
        <input
          type="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={!compact}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Enter an EP patent number"
          aria-label="EP patent number"
          className={`h-full w-full bg-transparent pr-12 text-slate-900 outline-none placeholder:text-slate-400 tabular ${
            compact ? "pl-3.5 text-[14.5px]" : "pl-5 text-[17px]"
          }`}
        />
        <button
          type="submit"
          disabled={disabled}
          aria-label="Search"
          className={`absolute right-1 flex items-center justify-center rounded text-slate-500 hover:bg-surface hover:text-navy focus-visible:outline-2 focus-visible:outline-navy disabled:opacity-50 ${
            compact ? "size-8" : "size-11"
          }`}
        >
          <Search className={compact ? "size-[17px]" : "size-5"} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </form>
  );
}
