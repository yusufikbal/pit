/**
 * ANVISA open data "DADOS_ABERTOS_MEDICAMENTOS.csv": medicines registered in Brazil, with the
 * regulatory category ANVISA gives each registration (Novo = new medicine, Genérico, Similar,
 * Biológico, Específico …). The file has no dosage form, so products are matched by ingredient.
 */
import type { RouteGroup } from "../library/productForm";
import type { CmedIndex } from "./cmed";
import { brKeys } from "./innPt";

export interface BrProduct {
  name: string;
  /** ANVISA regulatory category, as written (Novo, Genérico, Similar, Biológico, …). */
  category: string;
  registration: string;
  /** Date the registration process was concluded (ISO). */
  date: string | null;
  holder: string | null;
  active: boolean;
  inn: string[];
  /** From the CMED price list, when the registration is priced there. */
  presentations?: string[];
  groups?: RouteGroup[];
  cmedType?: string;
  /** End of the registration's validity (YYYY-MM). */
  expires?: string | null;
  /** Where the form comes from when no priced presentation states it: ANVISA's form code, or the reference product. */
  formBasis?: "code" | "reference";
  /** Reference product ANVISA names for this registration; "self" when it is a reference product. */
  reference?: string;
}

/** From TA_CONSULTA_MEDICAMENTOS.CSV: active registration → [reference product, dosage-form codes]. */
export interface BrRegistrations {
  asOf: string | null;
  regs: Record<string, [string, string]>;
}

export interface BrProducts {
  asOf: string | null;
  source: "live" | "copy";
  products: BrProduct[];
}

/** Incremental CSV reader (";" separated, "" quoted, newlines inside quotes): feed chunks, get rows. */
export class CsvStream {
  private field = "";
  private row: string[] = [];
  private quoted = false;
  private pendingQuote = false;
  constructor(private onRow: (row: string[]) => void, private sep = ";") {}
  push(text: string) {
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (this.pendingQuote) {
        this.pendingQuote = false;
        if (ch === '"') {
          this.field += '"';
          continue;
        }
        this.quoted = false;
      }
      if (this.quoted) {
        if (ch === '"') this.pendingQuote = true;
        else this.field += ch;
        continue;
      }
      if (ch === '"' && this.field === "") this.quoted = true;
      else if (ch === this.sep) {
        this.row.push(this.field);
        this.field = "";
      } else if (ch === "\n") {
        this.row.push(this.field.replace(/\r$/, ""));
        this.onRow(this.row);
        this.row = [];
        this.field = "";
      } else this.field += ch;
    }
  }
  end() {
    if (this.pendingQuote) this.quoted = false;
    if (this.field || this.row.length) {
      this.row.push(this.field);
      this.onRow(this.row);
    }
    this.row = [];
    this.field = "";
  }
}

/**
 * ANVISA has switched files from Latin-1 to UTF-8 without notice: the encoding is taken from the
 * first bytes that are not plain ASCII.
 */
export class AnvisaDecoder {
  private decoder: TextDecoder | null = null;
  decode(bytes?: Uint8Array): string {
    if (!bytes) return this.decoder?.decode() ?? "";
    if (!this.decoder) {
      if (bytes.every((b) => b < 0x80)) return new TextDecoder().decode(bytes);
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true });
        this.decoder = new TextDecoder("utf-8");
      } catch {
        this.decoder = new TextDecoder("latin1");
      }
    }
    return this.decoder.decode(bytes, { stream: true });
  }
}

const brDate = (s: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/** Collects products from parsed rows (header row first); one per registration number and name. */
export function anvisaCollector() {
  const out: BrProduct[] = [];
  const seen = new Set<string>();
  let col: Record<string, number> | null = null;
  return {
    products: out,
    row(r: string[]) {
      if (!col) {
        col = Object.fromEntries(r.map((h, i) => [h.trim().toUpperCase(), i]));
        return;
      }
      const get = (k: string) => (col![k] !== undefined ? (r[col![k]] ?? "").trim() : "");
      if (get("TIPO_PRODUTO") !== "MEDICAMENTO") return;
      const name = get("NOME_PRODUTO");
      const reg = get("NUMERO_REGISTRO_PRODUTO");
      const inn = get("PRINCIPIO_ATIVO");
      if (!name || !inn) return;
      const key = `${reg}|${name}`;
      if (seen.has(key)) return;
      seen.add(key);
      const holder = get("EMPRESA_DETENTORA_REGISTRO");
      out.push({
        name,
        category: get("CATEGORIA_REGULATORIA"),
        registration: reg,
        date: brDate(get("DATA_FINALIZACAO_PROCESSO")),
        holder: holder ? holder.replace(/^\d{8,14}\s*-\s*/, "") : null,
        active: /^ativo$/i.test(get("SITUACAO_REGISTRO")),
        inn: inn.split(/\s*(?:,|\+|;)\s*/).filter(Boolean),
        expires: /^(0[1-9]|1[0-2])(\d{4})$/.exec(get("DATA_VENCIMENTO_REGISTRO"))?.slice(1).reverse().join("-") ?? null,
      });
    },
  };
}

const productKeys = new WeakMap<BrProduct, string>();
const keysOf = (p: BrProduct) => {
  let k = productKeys.get(p);
  if (k === undefined) productKeys.set(p, (k = brKeys(p.inn).join("|")));
  return k;
};

/** Reference product and form codes of the active registrations, from TA_CONSULTA_MEDICAMENTOS.CSV (header row first). */
export function registrationsCollector() {
  const out: BrRegistrations = { asOf: null, regs: {} };
  let col: Record<string, number> | null = null;
  return {
    out,
    row(r: string[]) {
      if (!col) {
        col = Object.fromEntries(r.map((h, i) => [h.replace(/^\uFEFF/, "").trim().toUpperCase(), i]));
        const missing = ["NU_REGISTRO_PRODUTO", "DS_REFERENCIA", "CO_FORMA_FISICA", "VALIDADE_SITUACAO", "TIPO_AUTORIZACAO"].filter((k) => !(k in col!));
        if (missing.length) throw new Error(`ANVISA columns changed: ${missing.join(", ")}`);
        return;
      }
      const get = (k: string) => (r[col![k]] ?? "").trim();
      if (get("VALIDADE_SITUACAO") !== "Ativo" || get("TIPO_AUTORIZACAO") !== "REGISTRADO") return;
      const ref = get("DS_REFERENCIA").replace(/\s+/g, " ").slice(0, 80);
      const form = (get("CO_FORMA_FISICA").match(/\d+/g) ?? []).join(",");
      const day = brDate(get("DATA_ULTIMA_ATUALIZACAO"));
      if (day && day > (out.asOf ?? "")) out.asOf = day;
      if (ref || form) out.regs[registrationKey(get("NU_REGISTRO_PRODUTO"))] = [ref, form];
    },
  };
}

/** Registrations with exactly the record's active ingredients (salts and hydrates of one substance count once). */
export function brProductsFor(ingredients: string[], list: BrProduct[]): BrProduct[] {
  const want = brKeys(ingredients).join("|");
  return want ? list.filter((p) => keysOf(p) === want) : [];
}

const registrationKey = (s: string) => s.replace(/\D/g, "").padStart(9, "0").slice(0, 9);

const learned = new WeakMap<BrRegistrations, { index: CmedIndex; codes: Map<string, RouteGroup> }>();
/**
 * ANVISA publishes no list of its dosage-form codes. Their route is learned from the registrations
 * that have a priced presentation: a code counts when at least 95% of them (three or more) agree.
 */
export function formCodes(regs: BrRegistrations, index: CmedIndex): Map<string, RouteGroup> {
  const known = learned.get(regs);
  if (known?.index === index) return known.codes;
  const seen = new Map<string, Map<RouteGroup, number>>();
  for (const [reg, [, form]] of Object.entries(regs.regs)) {
    const groups = index[reg]?.groups;
    if (!form || form.includes(",") || groups?.length !== 1) continue;
    const n = seen.get(form) ?? seen.set(form, new Map()).get(form)!;
    n.set(groups[0], (n.get(groups[0]) ?? 0) + 1);
  }
  const codes = new Map<string, RouteGroup>();
  for (const [code, n] of seen) {
    const total = [...n.values()].reduce((a, b) => a + b, 0);
    const [group, top] = [...n].sort((a, b) => b[1] - a[1])[0];
    if (total >= 3 && top / total >= 0.95) codes.set(code, group);
  }
  learned.set(regs, { index, codes });
  return codes;
}

/** ANVISA's category for a new medicine (reference) vs. a copy. */
export const BR_REFERENCE = /^(novo|biol[oó]gico|espec[ií]fico)$/i;

/**
 * Adds the CMED presentations (dosage form) to each registration and, for a record with a stated
 * form, leaves out registrations whose priced presentations are all of another route group.
 * Registrations not in the price list are kept: their form is unknown.
 */
export function withCmed(
  products: BrProduct[],
  index: CmedIndex | null,
  group: RouteGroup | null,
  regs: BrRegistrations | null = null,
): { products: BrProduct[]; excluded: BrProduct[] } {
  const codes = index && regs ? formCodes(regs, index) : null;
  const enriched = products.map((p): BrProduct => {
    const reg = registrationKey(p.registration);
    const e = index?.[reg];
    const [ref, form] = regs?.regs[reg] ?? ["", ""];
    const reference = /^MEDICAMENTO DE REFER/i.test(ref) ? "self" : ref || undefined;
    const out: BrProduct = reference ? { ...p, reference } : p;
    if (e) return { ...out, presentations: e.presentations, groups: e.groups, cmedType: e.type };
    const groups = codes && form ? form.split(",").map((c) => codes.get(c)) : [];
    // Every form of the registration must be known, else a form could be left out unseen.
    if (!groups.length || groups.some((g) => !g)) return out;
    return { ...out, groups: [...new Set(groups as RouteGroup[])], formBasis: "code" };
  });
  // A copy has the pharmaceutical form of its reference product (Law 9.787/1999).
  const formOf = new Map<string, Set<RouteGroup>>();
  for (const p of enriched) for (const g of p.groups ?? []) (formOf.get(p.name.toUpperCase()) ?? formOf.set(p.name.toUpperCase(), new Set()).get(p.name.toUpperCase())!).add(g);
  for (const [i, p] of enriched.entries()) {
    const ref = !p.groups?.length && p.reference ? formOf.get(p.reference.toUpperCase()) : undefined;
    if (ref?.size === 1) enriched[i] = { ...p, groups: [...ref], formBasis: "reference" };
  }
  if (!group || !index) return { products: enriched, excluded: [] };
  const keep = enriched.filter((p) => !p.groups?.length || p.groups.includes(group));
  return { products: keep, excluded: enriched.filter((p) => !keep.includes(p)) };
}
