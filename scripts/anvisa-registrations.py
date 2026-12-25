#!/usr/bin/env python3
"""
ANVISA Brazil: reference product and dosage-form code of every active medicine registration.

Source: https://dados.anvisa.gov.br/dados/CONSULTAS/PRODUTOS/TA_CONSULTA_MEDICAMENTOS.CSV (ANVISA open
data, about 115 MB, updated daily): too large to read on a page view, so the weekly job keeps the
two fields PIT's other ANVISA files do not have.

    anvisa/registrations.json  {"asOf": "2026-12-24", "regs": {"100330114": ["ELOCOM", "87"], ...}}

Usage: anvisa-registrations.py OUT [--file CSV]
"""
import argparse
import csv
import io
import json
import os
import re
import sys
import urllib.request

URL = "https://dados.anvisa.gov.br/dados/CONSULTAS/PRODUTOS/TA_CONSULTA_MEDICAMENTOS.CSV"
AGENT = "Mozilla/5.0 (compatible; pharma-patent-index/1.0)"
NEEDED = ["NU_REGISTRO_PRODUTO", "DS_REFERENCIA", "CO_FORMA_FISICA", "VALIDADE_SITUACAO", "TIPO_AUTORIZACAO", "DATA_ULTIMA_ATUALIZACAO"]


def rows(path):
    if path:
        raw = open(path, "rb")
    else:
        raw = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": AGENT}), timeout=300)
    with raw:
        head = raw.read(4096)
        # ANVISA has switched single files between Latin-1 and UTF-8 before.
        encoding = "utf-8-sig" if head.startswith(b"\xef\xbb\xbf") else "latin-1"
        text = io.TextIOWrapper(io.BufferedReader(Chain(head, raw)), encoding=encoding, newline="")
        yield from csv.DictReader(text, delimiter=";")


class Chain(io.RawIOBase):
    """The first bytes, already read, followed by the rest of the stream."""

    def __init__(self, head, rest):
        self.head, self.rest = head, rest

    def readable(self):
        return True

    def readinto(self, b):
        data = self.head[: len(b)] if self.head else self.rest.read(len(b))
        self.head = self.head[len(b):]
        b[: len(data)] = data
        return len(data)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--file")
    o = p.parse_args()
    regs, as_of, checked = {}, None, False
    for r in rows(o.file):
        if not checked:
            missing = [c for c in NEEDED if c not in r]
            if missing:
                raise SystemExit(f"Columns changed, missing {missing}. Nothing was written.")
            checked = True
        if r["VALIDADE_SITUACAO"] != "Ativo" or r["TIPO_AUTORIZACAO"] != "REGISTRADO":
            continue
        reg = re.sub(r"\D", "", r["NU_REGISTRO_PRODUTO"]).zfill(9)[:9]
        ref = re.sub(r"\s+", " ", r["DS_REFERENCIA"]).strip()[:80]
        form = ",".join(re.findall(r"\d+", r["CO_FORMA_FISICA"]))
        day = re.match(r"(\d{2})/(\d{2})/(\d{4})", r["DATA_ULTIMA_ATUALIZACAO"] or "")
        if day:
            as_of = max(as_of or "", f"{day[3]}-{day[2]}-{day[1]}")
        if ref or form:
            regs[reg] = [ref, form]
    if len(regs) < 5000:
        raise SystemExit(f"Only {len(regs)} active registrations read: the file may have changed. Nothing was written.")
    path = os.path.join(o.out, "anvisa", "registrations.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    lines = ",\n".join(f"{json.dumps(k)}:{json.dumps(v, ensure_ascii=False, separators=(',', ':'))}" for k, v in sorted(regs.items()))
    with open(path, "w", encoding="utf-8") as f:
        f.write(f'{{"asOf":{json.dumps(as_of)},"regs":{{\n{lines}\n}}}}\n')
    print(f"{len(regs)} active registrations, file of {as_of}")


if __name__ == "__main__":
    sys.exit(main())
