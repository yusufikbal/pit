/**
 * Official national datasets kept by PIT (products / marketing authorisations of one country,
 * from one official source). Records come from the source's own files — an automated fetch where
 * the source allows it, otherwise an official export imported by a signed-in user. Nothing is
 * filled in that the source does not give: missing fields stay null.
 */

export interface OfficialProduct {
  /** PIT's id: `${country}:${source}:${official_product_id ?? hash}`. */
  internal_id: string;
  country_code: string;
  source_id: string;
  official_product_id: string | null;
  registration_number: string | null;
  product_name: string;
  active_ingredient_raw: string | null;
  /** Ingredients split and normalised (lower case, salts kept as written — matching decides). */
  active_ingredient_normalized: string[];
  strength: string | null;
  dosage_form: string | null;
  route_of_administration: string | null;
  manufacturer: string | null;
  marketing_authorisation_holder: string | null;
  country_of_origin: string | null;
  /** ISO date as given by the source. */
  registration_date: string | null;
  /** What the date is, in the source's words — never assumed to be the first authorisation. */
  registration_date_type: string | null;
  registration_status: string | null;
  product_classification: string | null;
  /** Originator / generic / biosimilar only when the source says so; otherwise null. */
  originator_status: string | null;
  source_url: string;
  source_record_url: string | null;
  /** Date of the source's data, when the file or page states it. */
  source_last_updated: string | null;
  retrieved_at: string;
  /** When PIT last saw the record unchanged in an official file. */
  verified_at: string;
  /** sha256 of the normalised source row: detects changed records. */
  raw_record_hash: string;
  /** Excel / CSV row of the last import. */
  source_row: number | null;
}

export interface ImportIssue {
  row: number | null;
  message: string;
}

export interface ImportDiff {
  added: number;
  changed: number;
  unchanged: number;
  removed: number;
  duplicates: number;
}

/** One import or sync attempt, kept in the dataset's history (also failures). */
export interface ImportRun {
  at: string;
  by: string;
  method: "import" | "sync";
  file: string | null;
  ok: boolean;
  records: number;
  diff: ImportDiff | null;
  errors: number;
  message: string | null;
  /** sha256 of the uploaded file. */
  fileHash: string | null;
}

export interface DatasetMeta {
  country_code: string;
  source_id: string;
  updatedAt: string | null;
  updatedBy: string | null;
  file: string | null;
  records: number;
  /** Header row of the imported file, to detect schema changes. */
  columns: string[];
}

export interface OfficialDataset {
  meta: DatasetMeta;
  records: OfficialProduct[];
}

/** A change of one record between two imports (kept so earlier values are not lost). */
export interface RecordChange {
  at: string;
  internal_id: string;
  kind: "added" | "changed" | "removed";
  before: Partial<OfficialProduct> | null;
}
