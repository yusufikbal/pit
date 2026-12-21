import { NextResponse } from "next/server";
import { ADAPTERS } from "@/lib/official/adapters";
import { loadChanges, loadDataset, loadHistory } from "@/lib/official/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/official/status — every official dataset: records, last import, history, recent changes. */
export async function GET() {
  const out = await Promise.all(
    ADAPTERS.map(async (a) => {
      const [data, history, changes] = await Promise.all([loadDataset(a).catch(() => null), loadHistory(a).catch(() => []), loadChanges(a).catch(() => [])]);
      const withIngredient = data?.records.filter((r) => r.active_ingredient_normalized.length).length ?? 0;
      const withDate = data?.records.filter((r) => r.registration_date).length ?? 0;
      return {
        country: a.country,
        countryName: a.countryName,
        id: a.id,
        authority: a.authority,
        name: a.name,
        sourceUrl: a.sourceUrl,
        access: a.access,
        exportHowTo: a.exportHowTo,
        meta: data?.meta ?? null,
        counts: data ? { records: data.records.length, withIngredient, withDate } : null,
        history: history.slice(0, 20),
        changes: changes.slice(0, 50).map((c) => ({ at: c.at, kind: c.kind, id: c.internal_id, name: c.before?.product_name ?? null })),
      };
    }),
  );
  return NextResponse.json({ ok: true, data: out }, { headers: { "Cache-Control": "no-store" } });
}
