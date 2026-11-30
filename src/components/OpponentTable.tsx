"use client";

import { useState } from "react";
import { formatDate } from "@/lib/dates";
import type { Opponent } from "@/lib/types";

const VISIBLE = 5;

export function OpponentTable({
  opponents,
  withdrawn,
  showStatus,
}: {
  opponents: Opponent[];
  withdrawn: number;
  showStatus: boolean;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? opponents : opponents.slice(0, VISIBLE);
  return (
    <div>
      <p className="mb-2 text-[13px] font-semibold text-navy">
        {opponents.length} opponent{opponents.length === 1 ? "" : "s"}
        {withdrawn ? <span className="font-normal text-stone-500"> · {withdrawn} withdrawn</span> : null}
      </p>
      <div className="overflow-x-auto pit-scroll">
        <table className="w-full min-w-[560px] border-collapse text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-line text-[12px] text-stone-500">
              <th className="py-2 pr-3 font-medium">#</th>
              <th className="py-2 pr-4 font-medium">Opponent</th>
              <th className="py-2 pr-4 font-medium">Filed</th>
              <th className="py-2 pr-4 font-medium">Representative</th>
              {showStatus && <th className="py-2 font-medium">Status</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((o, i) => (
              <tr key={`${o.sequence}-${i}`} className="border-b border-line/70 align-top last:border-0">
                <td className="py-2 pr-3 text-stone-400 tabular">{o.sequence ?? i + 1}</td>
                <td className="py-2 pr-4 font-medium text-stone-900">{o.name}</td>
                <td className="py-2 pr-4 whitespace-nowrap text-stone-700 tabular">{formatDate(o.dateOfOpposition)}</td>
                <td className={`py-2 pr-4 text-[12.5px] ${o.representative ? "text-stone-500" : "text-stone-300"}`}>
                  {o.representative?.name ?? "—"}
                </td>
                {showStatus && (
                  <td className="py-2 text-[12.5px] text-stone-600">
                    {o.epoStatus ? o.epoStatus.charAt(0) + o.epoStatus.slice(1).toLowerCase() : "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {opponents.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setAll((x) => !x)}
          aria-expanded={all}
          className="mt-2 text-[13px] font-medium text-brand-blue hover:text-navy"
        >
          {all ? "Show fewer" : `Show all ${opponents.length} opponents`}
        </button>
      )}
    </div>
  );
}
