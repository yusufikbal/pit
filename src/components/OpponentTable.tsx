"use client";

import { useState } from "react";
import { formatDate } from "@/lib/dates";
import type { Opponent } from "@/lib/types";

const VISIBLE = 5;

/** Opponents as a typed, ruled ledger. */
export function OpponentTable({
  opponents,
  showStatus,
}: {
  opponents: Opponent[];
  withdrawn?: number;
  showStatus: boolean;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? opponents : opponents.slice(0, VISIBLE);
  return (
    <div>
      {/* Small screens: one typed entry per opponent */}
      <ol className="font-type divide-y divide-dashed divide-[#2b2418]/20 border-y border-[#2b2418]/25 text-[#1f1a10] sm:hidden">
        {shown.map((o, i) => (
          <li key={`m-${o.sequence}-${i}`} className="py-3">
            <p className="text-[14.5px] font-bold">
              <span className="mr-2 font-normal text-[#7a6a4f] tabular">{String(o.sequence ?? i + 1).padStart(2, "0")}</span>
              {o.name}
              {o.country && <span className="ml-1.5 font-normal text-[#8a7a5e]">({o.country})</span>}
            </p>
            <p className="mt-1 text-[12.5px] text-[#4a3f2c]">
              Filed {formatDate(o.dateOfOpposition)}
              {o.representative ? ` · ${o.representative.name}` : ""}
              {showStatus && o.epoStatus ? ` · ${o.epoStatus}` : ""}
            </p>
          </li>
        ))}
      </ol>
      <div className="hidden overflow-x-auto pit-scroll sm:block">
        <table className="font-type w-full min-w-[600px] border-collapse text-left text-[14.5px] text-[#1f1a10]">
          <thead>
            <tr className="border-b-2 border-[#2b2418]/30 font-sans text-[10.5px] font-semibold tracking-[0.16em] text-[#7a6a4f] uppercase">
              <th className="w-12 py-2 pr-3">No.</th>
              <th className="py-2 pr-4">Opponent</th>
              <th className="w-[120px] py-2 pr-4">Filed</th>
              <th className="py-2 pr-4">Representative</th>
              {showStatus && <th className="py-2">Status</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((o, i) => {
              const withdrawn = o.epoStatus?.toUpperCase() === "WITHDRAWN";
              return (
                <tr key={`${o.sequence}-${i}`} className="border-b border-dashed border-[#2b2418]/20 align-top">
                  <td className="py-2.5 pr-3 text-[#7a6a4f] tabular">{String(o.sequence ?? i + 1).padStart(2, "0")}</td>
                  <td className={`py-2.5 pr-4 font-bold ${withdrawn ? "line-through decoration-[#B3261E]/60" : ""}`}>
                    {o.name}
                    {o.country && <span className="ml-2 font-normal text-[#8a7a5e]">({o.country})</span>}
                  </td>
                  <td className="py-2.5 pr-4 whitespace-nowrap tabular">{formatDate(o.dateOfOpposition)}</td>
                  <td className={`py-2.5 pr-4 text-[13px] ${o.representative ? "text-[#4a3f2c]" : "text-[#a8987a]"}`}>
                    {o.representative?.name ?? "—"}
                  </td>
                  {showStatus && (
                    <td className="py-2.5 text-[13px] tracking-[0.08em] uppercase">{o.epoStatus ?? "—"}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {opponents.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setAll((x) => !x)}
          aria-expanded={all}
          className="font-type mt-3 text-[13px] font-bold text-[#C2540A] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
        >
          {all ? "▲ Show fewer" : `▼ Show all ${opponents.length} opponents`}
        </button>
      )}
    </div>
  );
}
