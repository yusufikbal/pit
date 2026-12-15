/**
 * ANVISA open data "DADOS_ABERTOS_MEDICAMENTOS.csv": medicines registered in Brazil, with the
 * regulatory category ANVISA gives each registration (Novo = new medicine, Genérico, Similar,
 * Biológico, Específico …). The file has no dosage form, so products are matched by ingredient.
 */
import { innKey } from "../inn";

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
      });
    },
  };
}

/** Registrations with exactly the record's active ingredients. */
export function brProductsFor(ingredients: string[], list: BrProduct[]): BrProduct[] {
  const want = ingredients.map(innKey);
  return list.filter((p) => {
    const have = p.inn.map(innKey);
    return have.length === want.length && want.every((w) => have.includes(w));
  });
}

/** ANVISA's category for a new medicine (reference) vs. a copy. */
export const BR_REFERENCE = /^(novo|biol[oó]gico|espec[ií]fico)$/i;
