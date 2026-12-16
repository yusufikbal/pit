#!/usr/bin/env python3
"""
Builds src/lib/jurisdictions/protectedLists.json from official data-protection lists (PDF):
  CO — INVIMA "Listado de entidades químicas con información no divulgada protegida según el
       Decreto 2085 de 2002".
  SV — SRS "Listado de productos farmacéuticos con protección de datos de prueba".
Usage: python3 -I scripts/update-protected-lists.py CO|SV <list.pdf> <as-of YYYY-MM-DD> <source-url>
Needs pdftotext (poppler). The JSON is committed; PIT shows its as-of date.
"""
import json, re, subprocess, sys
from pathlib import Path

def co_rows(pdf: str):
    text = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
    lines = text.splitlines()
    out = []
    for i, line in enumerate(lines):
        m = re.match(r"^\s*(\d+)\s+(\d{6,9})\s+", line)
        if not m:
            continue
        parts = re.split(r"\s{2,}", line.strip())
        inn = re.split(r"\s+(?=\d)", parts[2])[0].strip().rstrip("/+ ") if len(parts) > 2 else ""
        product = parts[3] if len(parts) > 3 else ""
        DATE = r"\b(?:\d{1,2}/\d{1,2}/\d{4}|\d{4}-\d{2}-\d{2})\b"
        dates = re.findall(DATE, line)
        j = i + 1
        # A wrapped row: its dates can sit on the next lines (until the next numbered row).
        while len(dates) < 2 and j < len(lines) and j <= i + 4 and not re.match(r"^\s*\d+\s+\d{6,9}\s+", lines[j]):
            dates += re.findall(DATE, lines[j])
            j += 1
        if not inn:
            continue
        iso = lambda d: d if "-" in d else "{2}-{1:0>2}-{0:0>2}".format(*d.split("/"))
        if "EN ESTUDIO" in line:
            # Protection requested, decision pending ("en estudio").
            out.append({"file": m.group(2), "inn": inn, "product": product, "start": None, "end": None, "status": "under-study"})
        elif len(dates) >= 2:
            out.append({"file": m.group(2), "inn": inn, "product": product, "start": iso(dates[0]), "end": iso(dates[1]), "status": "protected"})
    return out

def sv_rows(pdf: str):
    """Words with positions (pdftotext -tsv): each registration number anchors a row; the active
    ingredient words of the column are given to the nearest anchor. Form words are dropped."""
    import csv, collections, io
    tsv = subprocess.run(["pdftotext", "-tsv", pdf, "-"], capture_output=True, text=True, check=True).stdout
    words = [r for r in csv.DictReader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE) if r["level"] == "5" and r["text"].strip()]
    pages = collections.defaultdict(list)
    for w in words:
        pages[w["page_num"]].append(w)
    FORM = {"POLVO", "SOLUCION", "SOLUCIÓN", "TABLETA", "INYECTABLE", "SUSPENSION", "SUSPENSIÓN", "Y", "y", "DISOLVENTE", "PARA"}
    out = []
    for ws in pages.values():
        hdr = {w["text"]: float(w["left"]) for w in ws if w["text"] in ("PRINCIPIO", "FORMA")}
        if "PRINCIPIO" not in hdr or "FORMA" not in hdr:
            continue
        lo, hi = hdr["PRINCIPIO"] - 25, hdr["FORMA"] - 8
        head_y = max(float(w["top"]) for w in ws if w["text"] == "PRINCIPIO")
        anchors = [dict(w, y=float(w["top"]), pa=[]) for w in ws if re.match(r"^[A-Z]{1,3}\d{8,}$", w["text"])]
        if not anchors:
            continue
        for w in ws:
            x, y = float(w["left"]), float(w["top"])
            if y <= head_y + 8 or not (lo <= x < hi) or w["text"] in FORM:
                continue
            min(anchors, key=lambda a: abs(a["y"] - y))["pa"].append((y, x, w["text"]))
        for a in anchors:
            dates = [w["text"] for w in ws if abs(float(w["top"]) - a["y"]) < 3 and re.match(r"^\d{1,2}/\d{1,2}/\d{4}$", w["text"])]
            if not dates:
                continue
            d, m_, y_ = dates[-1].split("/")
            out.append({"file": a["text"], "inn": " ".join(t for _, _, t in sorted(a["pa"])), "product": "", "start": None, "end": f"{y_}-{m_:0>2}-{d:0>2}", "status": "protected"})
    return out

SOURCES = {
    "CO": ("INVIMA · entidades químicas con información no divulgada protegida (Decreto 2085 de 2002)", co_rows, "exact"),
    "SV": ("SRS El Salvador · productos farmacéuticos con protección de datos de prueba", sv_rows, "contains"),
}

if __name__ == "__main__":
    cc, pdf, as_of, url = sys.argv[1:5]
    name, parse, match = SOURCES[cc]
    target = Path(__file__).resolve().parent.parent / "src/lib/jurisdictions/protectedLists.json"
    data = json.loads(target.read_text()) if target.exists() else {}
    rows = parse(pdf)
    data[cc] = {"asOf": as_of, "source": name, "url": url, "match": match, "rows": rows}
    target.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(f"{cc}: {len(rows)} rows written to {target}")
