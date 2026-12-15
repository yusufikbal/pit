import { describe, expect, it } from "vitest";
import { anvisaCollector, brProductsFor, CsvStream } from "../anvisa";

const CSV = `TIPO_PRODUTO;NOME_PRODUTO;DATA_FINALIZACAO_PROCESSO;CATEGORIA_REGULATORIA;NUMERO_REGISTRO_PRODUTO;DATA_VENCIMENTO_REGISTRO;NUMERO_PROCESSO;CLASSE_TERAPEUTICA;EMPRESA_DETENTORA_REGISTRO;SITUACAO_REGISTRO;PRINCIPIO_ATIVO
"MEDICAMENTO";"OZEMPIC";"06/08/2018";"Biológico";117660036;"082028";"1";"ANTIDIABETICOS";"82277955000155 - NOVO NORDISK FARMACÊUTICA DO BRASIL LTDA";"Ativo";"semaglutida"
"MEDICAMENTO";"OZEMPIC";"06/08/2018";"Biológico";117660036;"082028";"1";"ANTIDIABETICOS";"82277955000155 - NOVO NORDISK FARMACÊUTICA DO BRASIL LTDA";"Ativo";"semaglutida"
"MEDICAMENTO";"SEMAGLUTIDA";"17/08/2026";"Genérico";102351478;"082036";"2";"ANTI
DIABETICOS";"57507378000365 - EMS S/A";"Ativo";"semaglutida"
"MEDICAMENTO";"KYINSU";"28/09/2026";"Biológico";117660046;"092036";"3";"X";"1 - NOVO";"Ativo";"insulina icodeca, semaglutida"
"MEDICAMENTO";"ANTIGO";"01/01/2000";"Novo";1;"";"4";"X";"12345678000190 - ""ACME"" SA";"Inativo";"cloridrato de cariprazina"
`;

describe("ANVISA medicines", () => {
  const c = anvisaCollector();
  const csv = new CsvStream((r) => c.row(r));
  csv.push(CSV.slice(0, 300));
  csv.push(CSV.slice(300));
  csv.end();
  it("reads quoted fields across chunks and lines, once per registration", () => {
    expect(c.products).toHaveLength(4);
    expect(c.products[0]).toMatchObject({ name: "OZEMPIC", category: "Biológico", date: "2018-08-06", holder: "NOVO NORDISK FARMACÊUTICA DO BRASIL LTDA", active: true });
    expect(c.products[3]).toMatchObject({ holder: '"ACME" SA', active: false });
  });
  it("matches Portuguese INNs and combinations exactly", () => {
    expect(brProductsFor(["Semaglutide"], c.products).map((p) => p.name)).toEqual(["OZEMPIC", "SEMAGLUTIDA"]);
    expect(brProductsFor(["Insulin Icodec", "Semaglutide"], c.products).map((p) => p.name)).toEqual(["KYINSU"]);
    expect(brProductsFor(["Cariprazine"], c.products).map((p) => p.name)).toEqual(["ANTIGO"]);
  });
});
