"use client";

import { Search } from "lucide-react";
import { useId, useState } from "react";

interface PatentSearchProps {
  initialValue?: string;
  onSearch: (value: string) => void;
  compact?: boolean;
  disabled?: boolean;
  /** Placeholder / label for other kinds of search (e.g. active ingredient). */
  placeholder?: string;
  label?: string;
  /** Suggestions shown while typing (native datalist). */
  suggestions?: string[];
  onType?: (value: string) => void;
}

export function PatentSearch({
  initialValue = "",
  onSearch,
  compact = false,
  disabled = false,
  placeholder = "Enter an EP, WO or national patent number",
  label = "Patent number (EP, WO or national)",
  suggestions,
  onType,
}: PatentSearchProps) {
  const [value, setValue] = useState(initialValue);
  const listId = useId();

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (value.trim()) onSearch(value.trim());
  };

  return (
    <form role="search" onSubmit={submit} className="w-full" aria-label={`Search: ${label}`}>
      <div
        className={`relative flex items-center transition-[box-shadow,background-color] ${
          compact
            ? "h-9 rounded-[6px] bg-black/[0.05] focus-within:bg-white focus-within:shadow-[inset_0_0_0_1.5px_#171a20]"
            : "h-[60px] rounded-[12px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_28px_rgba(0,0,0,0.07)] focus-within:shadow-[0_0_0_2px_#f07f22,0_8px_28px_rgba(240,127,34,0.18)]"
        }`}
      >
        <input
          type="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={!compact}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            onType?.(e.target.value);
          }}
          placeholder={placeholder}
          aria-label={label}
          list={suggestions ? listId : undefined}
          className={`h-full w-full bg-transparent pr-12 text-stone-900 outline-none placeholder:text-mute tabular ${
            compact ? "pl-3.5 text-[14px]" : "pl-6 text-[17px]"
          }`}
        />
        <button
          type="submit"
          disabled={disabled}
          aria-label="Search"
          className={`absolute right-1 flex items-center justify-center rounded-[4px] text-mute hover:text-ink focus-visible:outline-2 focus-visible:outline-orange disabled:opacity-50 ${
            compact ? "size-8" : "size-11"
          }`}
        >
          <Search className={compact ? "size-[17px]" : "size-5"} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      {suggestions && (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </form>
  );
}
