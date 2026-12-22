"use client";

import { useEffect, useState } from "react";
import { CENTRAL_AMERICA, EASTERN_EUROPE, LATIN_AMERICA } from "@/lib/epo/familyParser";

type Shape = { iso: string | null; group: "TR" | "EU" | "US" | "CA" | "LA" | "SA" | "AE" | "CAM" | "EEU" | null; name: string; d: string };

/** Groups whose countries are also chosen one by one: LA-<country>, CAM-<country>, EEU-<country>. */
const GROUPS = ["LA", "CAM", "EEU"] as const;

/** A choice: TR, EU, US, CA, SA, AE, a group (LA, CAM, EEU) or one of its countries. */
export type CountryChoice = string;

export const CHOICE_LABEL: Record<string, string> = {
  TR: "Türkiye",
  EU: "European Union",
  US: "United States",
  CA: "Canada",
  LA: "Latin America",
  SA: "Saudi Arabia",
  AE: "United Arab Emirates",
  CAM: "Central America",
  EEU: "Eastern Europe",
  ...Object.fromEntries(Object.entries(LATIN_AMERICA).map(([k, v]) => [`LA-${k}`, v])),
  ...Object.fromEntries(Object.entries(CENTRAL_AMERICA).map(([k, v]) => [`CAM-${k}`, v])),
  ...Object.fromEntries(Object.entries(EASTERN_EUROPE).map(([k, v]) => [`EEU-${k}`, v])),
};

const isGroup = (g: string | null): g is (typeof GROUPS)[number] => !!g && (GROUPS as readonly string[]).includes(g);
const choiceOf = (s: Shape): CountryChoice | null => (!s.group ? null : isGroup(s.group) ? `${s.group}-${s.iso}` : s.group);
const groupOf = (c: CountryChoice | null) => (!c ? null : c.split("-")[0]);
const GROUP_FILL: Record<string, string> = { LA: "#F6C79F", CAM: "#F3B98A", EEU: "#F4BE8E" };

/**
 * Asks which country to assess first. The map shows the target countries: Türkiye, the European
 * Union, the United States, Canada, Saudi Arabia, the UAE and three groups — Latin America, Central
 * America and Eastern Europe (one country on its own, or the whole group with its button).
 */
export function CountryChooser({ onPick, title }: { onPick: (c: CountryChoice) => void; title?: string }) {
  const [shapes, setShapes] = useState<Shape[] | null>(null);
  const [hover, setHover] = useState<CountryChoice | null>(null);
  useEffect(() => {
    let alive = true;
    void import("./worldMap.json").then((m) => alive && setShapes(m.default as Shape[]));
    return () => {
      alive = false;
    };
  }, []);
  const hoverGroup = groupOf(hover);

  return (
    <section aria-label="Choose a country" className="rounded-[12px] border border-line bg-white p-5">
      <h2 className="text-[20px] font-semibold text-ink">{title ?? "Which country do you want to assess?"}</h2>
      <p className="mt-1 text-[13.5px] text-mute">Click a country on the map, or a button. Each country is assessed on its own.</p>

      <div className="relative mt-4">
        <svg viewBox="0 0 1000 520" className="h-auto w-full" role="img" aria-label="World map of the target countries">
          {(shapes ?? []).map((s, i) => {
            const c = choiceOf(s);
            const target = !!c;
            const lit = c && (hover === c || (!isGroup(s.group) && hoverGroup === s.group) || (isGroup(s.group) && hover === s.group));
            return (
              <path
                key={i}
                d={s.d}
                onMouseEnter={() => c && setHover(c)}
                onMouseLeave={() => setHover(null)}
                onClick={() => c && onPick(c)}
                className={target ? "cursor-pointer transition-colors" : ""}
                fill={!target ? "#ECEAE6" : lit ? "#E8711A" : isGroup(s.group) ? GROUP_FILL[s.group] : "#F2A365"}
                stroke="#ffffff"
                strokeWidth={0.6}
              >
                <title>{c ? CHOICE_LABEL[c] : s.name}</title>
              </path>
            );
          })}
        </svg>
        {!shapes && <p className="absolute inset-0 flex items-center justify-center text-[13px] text-mute">Loading the map…</p>}
        {hover && (
          <p className="pointer-events-none absolute top-2 left-2 rounded-[6px] bg-ink px-2.5 py-1 text-[13px] font-medium text-white">{CHOICE_LABEL[hover]}</p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2.5">
        {(["TR", "EU", "US", "CA", "SA", "AE", "LA", "CAM", "EEU"] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onPick(c)}
            onMouseEnter={() => setHover(c)}
            onMouseLeave={() => setHover(null)}
            className="rounded-[10px] border-2 border-black/12 bg-white px-5 py-3 text-[16px] font-semibold text-ink transition-colors hover:border-orange hover:bg-orange-50"
          >
            {isGroup(c) ? `${CHOICE_LABEL[c]} (all)` : CHOICE_LABEL[c]}
          </button>
        ))}
      </div>
    </section>
  );
}
