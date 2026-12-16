#!/usr/bin/env python3
"""
Builds src/lib/jurisdictions/protectedLists.json from official data-protection lists (PDF):
  CO — INVIMA "Listado de entidades químicas con información no divulgada protegida según el
       Decreto 2085 de 2002".
  SV — SRS "Listado de productos farmacéuticos con protección de datos de prueba".
Usage:
  python3 -I scripts/update-protected-lists.py CO|SV <list.pdf> <as-of YYYY-MM-DD> <source-url>
  python3 -I scripts/update-protected-lists.py refresh      # find newer official editions, diff, update
The refresh mode runs weekly in GitHub Actions (.github/workflows/official-lists.yml).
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

TARGET = Path(__file__).resolve().parent.parent / "src/lib/jurisdictions/protectedLists.json"
CHANGES = Path(__file__).resolve().parent.parent / "src/lib/jurisdictions/protectedListsChanges.json"
UA = {"User-Agent": "Mozilla/5.0 (PIT official-list refresh; +https://pitdata.vercel.app)"}
MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

def http_get(url: str, timeout=60) -> bytes:
    import urllib.request
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

def month_end(year: int, month: int) -> str:
    import calendar
    return f"{year}-{month:02d}-{calendar.monthrange(year, month)[1]:02d}"

def invima_latest():
    """Newest 'información no divulgada protegida' list on INVIMA's registrations page: (url, as_of)."""
    import html as h
    page = http_get("https://www.invima.gov.co/productos-vigilados/medicamentos-y-productos-biologicos/autorizacion-de-comercializacion-registros").decode("utf-8", "ignore")
    for m in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', page, re.S):
        label = h.unescape(re.sub(r"<[^>]+>|\s+", " ", m.group(2))).strip()
        if not re.search(r"no divulgada protegid", label, re.I):
            continue
        # "… Decreto 2085 de 2002 corte a Septiembre de 2026": the latest plausible year is the cut-off year.
        years = [int(x) for x in re.findall(r"\b(20[0-3]\d)\b", label)]
        mo = next((i + 1 for i, n in enumerate(MONTHS) if n in label.lower()), None)
        href = m.group(1)
        if href.startswith("/"):
            href = "https://www.invima.gov.co" + href
        if "/biblioteca/" in href and "/download/" not in href:
            sub = http_get(href).decode("utf-8", "ignore")
            d = re.search(r'href="(/biblioteca/download/\d+)"', sub)
            if not d:
                continue
            href = "https://www.invima.gov.co" + d.group(1)
        return href, (month_end(max(years), mo) if years and mo else None)
    return None, None

def srs_latest(after: str):
    """SRS publishes 'Listado-de-moleculas-con-proteccion-de-datos-<Mes>-<YYYY>.pdf' under the month's upload folder."""
    from datetime import date
    y, m = int(after[:4]), int(after[5:7])
    today = date.today()
    found = None
    while (y, m) < (today.year, today.month):
        m += 1
        if m == 13:
            y, m = y + 1, 1
        name = MONTHS[m - 1].capitalize()
        url = f"https://www.srs.gob.sv/wp-content/uploads/{y}/{m:02d}/Listado-de-moleculas-con-proteccion-de-datos-{name}-{y}.pdf"
        try:
            body = http_get(url, timeout=30)
            if body[:5] == b"%PDF-":
                found = (url, month_end(y, m), body)
        except Exception:
            pass
    return found

def diff(old_rows, new_rows):
    key = lambda r: (r["file"], r["inn"])
    o = {key(r): r for r in old_rows}
    n = {key(r): r for r in new_rows}
    added = [r["inn"] for k, r in n.items() if k not in o]
    removed = [r["inn"] for k, r in o.items() if k not in n]
    changed = [n[k]["inn"] for k in n if k in o and (n[k]["end"], n[k]["status"]) != (o[k]["end"], o[k]["status"])]
    return added, removed, changed

def refresh():
    import hashlib, tempfile
    data = json.loads(TARGET.read_text()) if TARGET.exists() else {}
    changes = json.loads(CHANGES.read_text()) if CHANGES.exists() else []
    updated = []
    candidates = []
    url, as_of = invima_latest()
    if url:
        candidates.append(("CO", url, as_of, http_get(url)))
    else:
        print("CO: no list link found on the INVIMA page (layout changed?)")
    sv = srs_latest(data.get("SV", {}).get("asOf", "2026-03-31"))
    if sv:
        candidates.append(("SV", sv[0], sv[1], sv[2]))
    else:
        print(f"SV: no edition newer than {data.get('SV', {}).get('asOf')} found at the usual address")
    for cc, url, as_of, body in candidates:
        sha = hashlib.sha256(body).hexdigest()
        if data.get(cc, {}).get("sha256") == sha:
            print(f"{cc}: unchanged ({as_of})")
            continue
        name, parse, match = SOURCES[cc]
        with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
            f.write(body)
            f.flush()
            rows = parse(f.name)
        if len(rows) < 10:
            print(f"{cc}: only {len(rows)} rows read from {url} — layout changed? Kept the previous copy.")
            continue
        added, removed, changed = diff(data.get(cc, {}).get("rows", []), rows)
        data[cc] = {"asOf": as_of or data.get(cc, {}).get("asOf"), "source": name, "url": url, "match": match, "sha256": sha, "rows": rows}
        changes.insert(0, {"country": cc, "asOf": data[cc]["asOf"], "url": url, "rows": len(rows), "added": added, "removed": removed, "changed": changed})
        updated.append(cc)
        print(f"{cc}: updated to {as_of} — {len(rows)} rows, +{len(added)} −{len(removed)} ~{len(changed)}")
    if updated:
        TARGET.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
        CHANGES.write_text(json.dumps(changes[:100], ensure_ascii=False, indent=1) + "\n")

if __name__ == "__main__":
    if sys.argv[1:2] == ["refresh"]:
        refresh()
        sys.exit(0)
    cc, pdf, as_of, url = sys.argv[1:5]
    name, parse, match = SOURCES[cc]
    target = Path(__file__).resolve().parent.parent / "src/lib/jurisdictions/protectedLists.json"
    data = json.loads(target.read_text()) if target.exists() else {}
    rows = parse(pdf)
    data[cc] = {"asOf": as_of, "source": name, "url": url, "match": match, "rows": rows}
    target.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(f"{cc}: {len(rows)} rows written to {target}")
