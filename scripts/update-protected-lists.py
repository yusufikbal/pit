#!/usr/bin/env python3
"""
Builds src/lib/jurisdictions/protectedLists.json from official data-protection lists (PDF):
  CO — INVIMA "Listado de entidades químicas con información no divulgada protegida según el
       Decreto 2085 de 2002".
Usage: python3 -I scripts/update-protected-lists.py <invima.pdf> <as-of YYYY-MM-DD> <source-url>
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

if __name__ == "__main__":
    pdf, as_of, url = sys.argv[1:4]
    target = Path(__file__).resolve().parent.parent / "src/lib/jurisdictions/protectedLists.json"
    data = json.loads(target.read_text()) if target.exists() else {}
    rows = co_rows(pdf)
    data["CO"] = {"asOf": as_of, "source": "INVIMA · entidades químicas con información no divulgada protegida (Decreto 2085 de 2002)", "url": url, "rows": rows}
    target.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(f"CO: {len(rows)} rows written to {target}")
