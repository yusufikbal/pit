#!/usr/bin/env python3
"""
INPI Brazil: index of the weekly patent gazette (Revista da Propriedade Industrial, section VI).

Source: https://revistas.inpi.gov.br/rpi/ — INPI publishes every issue as PDF and, "for use in
applications", as a zip with a tagged text (txt/P<issue>.zip). One text entry is one dispatch:

    (Cd) 16.1                          dispatch code
    (11) BR 11 2018 076537-6 B1        number ((21) application, (11) patent)
    (22) 28/06/2018                    filing date (international filing date for PCT phases)
    (51) A61K 9/00 (2006.01), ...      IPC
    (62) BR 11 2020 016817-3  ...      parent of a divisional
    (87) WO 2018/178770 de ...         PCT publication
    (co) Prazo de Validade: ...        INPI's text

Only pharmaceutical applications are kept (IPC below); a PCT national phase whose class is not
published yet is kept until it is. The index is plain JSON, one file per numbering year:

    meta.json          {"last": 2920, "issues": {"2920": "2026-12-22", ...}, ...}
    wo/2018.json       {"2018178770": ["BR112019020241"], ...}
    app/112018.json    {"BR112018076537": {"f": filing, "w": WO, "p": parent, "d": [divisionals],
                        "t": title, "h": holder, "x": [IPC], "e": [[issue, code, text?], ...]}}

Usage:
    inpi-gazette.py update OUT [--zips DIR] [--from N] [--to N]

`update` continues after the last issue in OUT (or starts at --from) and stops at the newest issue
listed on INPI's page. A failed or unreadable issue stops the run there, so none is skipped.
"""
import argparse
import datetime
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile

BASE = "https://revistas.inpi.gov.br"
FIRST = 1878  # 02.01.2007: patents filed earlier have reached the end of their 20 years
AGENT = "Mozilla/5.0 (compatible; pharma-patent-index/1.0)"

PHARMA = re.compile(r"\b(?:A61[KPMJL]|C07[A-Z]|C12[NP])\b")
# Dispatches that open an application: only these start a record without a pharmaceutical class.
OPENING = {"1.1", "1.3", "1.5", "2.1", "2.4", "2.5", "2.10", "3.1", "3.2"}
# Owner / name / address changes, classification and portal notices, priority-examination paperwork.
SKIP = re.compile(r"^(?:25\.|15\.11$|15\.35$|2\.5$|28\.(?!30$))")
# Dispatches whose text says something the code does not (term, cancelled dispatch, parties, dates).
WITH_TEXT = re.compile(r"^(?:1\.2|4\.3|7\.[4-9]|8\.|9\.2\.|9\.1\.4|10\.|11\.|12\.6|15\.(?:7|9|10|12|14|22|23|24|30|32|33|50)|1[6-9]\.|2[0-4]\.|PR|\d{2,3}(?:\.\d+)?$)")
MAX_TEXT = 320


def number(raw):
    """'BR 11 2015 018251-8 A2' -> BR112015018251; 'PI 0415285-4 B1' -> BRPI0415285."""
    s = re.sub(r"\s+", "", raw.upper())
    m = re.match(r"^(?:BR)?(1[0-9]|2[0-9])(\d{4})(\d{6})(?:-\d)?", s)
    if m:
        return "BR" + "".join(m.groups())
    m = re.match(r"^(?:BR)?(PI|MU|C[1-9])(\d{7})(?:-\d)?", s)
    return f"BR{m.group(1)}{m.group(2)}" if m else None


def iso(raw):
    m = re.search(r"(\d{2})/(\d{2})/(\d{4})", raw or "")
    if not m:
        return None
    try:
        return datetime.date(int(m[3]), int(m[2]), int(m[1])).isoformat()
    except ValueError:
        return None


def wo_number(raw):
    """'WO 2025/109499 de 30/05/2025' -> 2025109499; 'WO 01/12345' -> 2001012345."""
    m = re.search(r"(?:WO)?\s*(\d{4}|\d{2})\s*/\s*(\d{4,6})", raw or "")
    if not m:
        return None
    y = m[1] if len(m[1]) == 4 else ("19" if int(m[1]) >= 78 else "20") + m[1]
    return f"{y}{int(m[2]):06d}" if 1978 <= int(y) <= 2100 else None


def decode(raw):
    """A few issues mix UTF-8 and Latin-1 lines."""
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return "\n".join(decode_line(line) for line in raw.split(b"\n"))


def decode_line(line):
    try:
        return line.decode("utf-8-sig")
    except UnicodeDecodeError:
        return line.decode("cp1252", "replace")


def parse(blob):
    """(issue, date, dispatches) of one zip."""
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        names = [n for n in z.namelist() if n.lower().endswith(".txt")]
        if len(names) != 1:
            raise ValueError(f"expected one text file, found {names}")
        text = decode(z.read(names[0])).replace("\r", "")
    head = re.match(r"\s*No\.?\s*(\d+)\s+(?:de\s+)?(\d{2}/\d{2}/\d{4})", text)
    # Issue 2236 has no first line: the file name gives the issue, the caller the date.
    named = re.match(r"P(\d+)\.txt$", os.path.basename(names[0]), re.I)
    if not head and not named:
        raise ValueError("no issue number in the file")
    out = []
    for block in re.split(r"^\(Cd\)", text, flags=re.M)[1:]:
        lines = block.split("\n")
        code = lines[0].strip()
        fields, tag = {}, None
        for line in lines[1:]:
            m = re.match(r"^\((\w\w)\)\s?(.*)$", line)
            if m:
                tag = m[1]
                fields[tag] = f"{fields[tag]} {m[2]}" if tag in fields else m[2]
            elif tag and line.strip() and not line.startswith(("@FIG", "|")):
                fields[tag] += " " + line.strip()
        out.append((code, fields))
    if not out:
        raise ValueError("no dispatches")
    return (int(head[1]), iso(head[2]), out) if head else (int(named[1]), None, out)


def note(code, fields):
    text = " ".join(fields[k] for k in ("De", "co", "Co") if fields.get(k))
    text = re.sub(r"\s+", " ", text).strip()
    # Appeals and nullity decisions: INPI's code is written at the end of the text, "[111]".
    if code.startswith("PR"):
        m = re.search(r"\[(\d{2,3}(?:\.\d+)*)\]", text)
        code = m[1] if m else ("PR-NUL" if "ulidade" in code else "PR-REC")
    if not text or not WITH_TEXT.match(code):
        return code, None
    # The same sentence is sometimes printed twice.
    half = len(text) // 2
    if len(text) > 40 and text[:half].strip(" .") == text[half:].strip(" ."):
        text = text[:half].strip()
    return code, (text[: MAX_TEXT - 1] + "…") if len(text) > MAX_TEXT else text


def apply(apps, issue, dispatches):
    """Adds one issue's dispatches; returns the number kept."""
    kept = 0
    for raw_code, f in dispatches:
        n = number(f.get("11") or f.get("21") or "")
        if not n:
            continue
        code, text = note(raw_code, f)
        ipc = re.findall(r"[A-H]\d{2}[A-Z]\s*\d+/\d+", f.get("51", ""))
        parent = number(f.get("62", ""))
        a = apps.get(n)
        if ipc and not PHARMA.search(" ".join(ipc)) and not (a and a.get("x")):
            apps.pop(n, None)  # first class published is not pharmaceutical
            continue
        if a is None:
            # Without a class, a PCT publication or a known parent nothing links it to a patent family.
            if not ipc and parent not in apps and not (raw_code in OPENING and wo_number(f.get("87"))):
                continue
            a = apps[n] = {"e": []}
        if ipc and (not a.get("x") or PHARMA.search(" ".join(ipc))):
            a["x"] = list(dict.fromkeys(re.sub(r"\s+", " ", c) for c in ipc))[:6]
        filed = iso(f.get("22"))
        if filed:
            a["f"] = filed
        wo = wo_number(f.get("87"))
        if wo:
            a["w"] = wo
        if parent and parent != n:
            a["p"] = parent
        if f.get("54"):
            a["t"] = re.sub(r"\s+", " ", f["54"]).strip()[:200]
        holder = f.get("73") or f.get("71")
        if holder:
            a["h"] = re.sub(r"\s+", " ", holder.split(" ; ")[0]).strip()[:80]
        if SKIP.match(code):
            continue
        event = [issue, code, text] if text else [issue, code]
        if event not in a["e"][-8:]:
            a["e"].append(event)
        kept += 1
    return kept


def prune(apps, issues):
    """Drops applications whose class was never published and that have been silent for four years."""
    last = max(int(i) for i in issues)
    # Only a reclassification or address change since 2007: nothing to say about the application.
    for n in [n for n, a in apps.items() if not a["e"] and not a.get("w") and not a.get("p")]:
        del apps[n]
    for n in [n for n, a in apps.items() if not a.get("x")]:
        a = apps[n]
        if apps.get(a.get("p"), {}).get("x"):
            continue
        seen = a["e"][-1][0] if a["e"] else 0
        if last - seen > 210:
            del apps[n]


def shard(n):
    """File of an application: kind and year, "112015" or "PI09"."""
    return n[2:8] if n[2:4].isdigit() else n[2:6]


def link(apps):
    """Divisionals on their parents."""
    children = {}
    for n, a in apps.items():
        if a.get("p"):
            children.setdefault(a["p"], []).append(n)
    for n, a in apps.items():
        if n in children:
            a["d"] = sorted(children[n])
        else:
            a.pop("d", None)


def dump(path, data):
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    # One application per line: small, readable differences between weekly versions.
    if path.split(os.sep)[-2] in ("app", "wo"):
        body = "{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v, ensure_ascii=False, separators=(',', ':'), sort_keys=True)}" for k, v in sorted(data.items())) + "\n}\n"
    try:
        with open(path, encoding="utf-8") as f:
            if f.read() == body:
                return False
    except FileNotFoundError:
        pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    return True


def load(out):
    apps, meta = {}, {"issues": {}}
    try:
        with open(os.path.join(out, "meta.json"), encoding="utf-8") as f:
            meta = json.load(f)
    except FileNotFoundError:
        return apps, meta
    for name in os.listdir(os.path.join(out, "app")):
        with open(os.path.join(out, "app", name), encoding="utf-8") as f:
            apps.update(json.load(f))
    return apps, meta


def save(out, apps, meta):
    link(apps)
    shards, wos = {}, {}
    for n, a in apps.items():
        shards.setdefault(shard(n), {})[n] = a
        if a.get("w"):
            wos.setdefault(a["w"][:4], {}).setdefault(a["w"], []).append(n)
    changed = 0
    for sub, files in (("app", shards), ("wo", {y: {w: sorted(v) for w, v in m.items()} for y, m in wos.items()})):
        folder = os.path.join(out, sub)
        for name in os.listdir(folder) if os.path.isdir(folder) else []:
            if name[:-5] not in files:
                os.remove(os.path.join(folder, name))
        for name, data in files.items():
            changed += dump(os.path.join(folder, f"{name}.json"), data)
    dump(os.path.join(out, "meta.json"), meta)
    return changed


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404 or i == tries - 1:
                raise
        except OSError:
            if i == tries - 1:
                raise
        time.sleep(5 * (i + 1))


def newest():
    page = get(f"{BASE}/rpi/").decode("utf-8", "replace")
    found = [int(n) for n in re.findall(r"/txt/P(\d{4})\.zip", page)]
    if not found:
        raise SystemExit("INPI's page lists no patent file: its layout may have changed. Nothing was changed.")
    return max(found)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("command", choices=["update"])
    p.add_argument("out")
    p.add_argument("--zips", help="folder with P<issue>.zip files already downloaded")
    p.add_argument("--from", dest="start", type=int)
    p.add_argument("--to", dest="end", type=int)
    o = p.parse_args()

    apps, meta = load(o.out)
    done = {int(i) for i in meta["issues"]}
    start = o.start or (max(done) + 1 if done else FIRST)
    end = o.end or newest()
    failed = None
    for n in range(start, end + 1):
        if n in done:
            continue
        local = os.path.join(o.zips, f"P{n}.zip") if o.zips else None
        try:
            if local and os.path.exists(local):
                with open(local, "rb") as f:
                    blob = f.read()
            else:
                blob = get(f"{BASE}/txt/P{n}.zip")
                time.sleep(0.5)
            issue, date, dispatches = parse(blob)
            before = meta["issues"].get(str(n - 1))
            if not date and before:  # published every Tuesday
                date = (datetime.date.fromisoformat(before) + datetime.timedelta(days=7)).isoformat()
            if issue != n or not date:
                raise ValueError(f"file says issue {issue} of {date}")
        except Exception as e:  # noqa: BLE001 - reported, and the run stops at this issue
            failed = f"issue {n}: {type(e).__name__} {e}"
            break
        kept = apply(apps, n, dispatches)
        meta["issues"][str(n)] = date
        if n % 50 == 0 or end - n < 3:
            print(f"{n} {date}: {len(dispatches)} dispatches, {kept} kept, {len(apps)} applications", flush=True)
    if not meta["issues"]:
        raise SystemExit(f"Nothing read. {failed or ''}")
    prune(apps, meta["issues"])
    meta["last"] = max(int(i) for i in meta["issues"])
    meta["lastDate"] = meta["issues"][str(meta["last"])]
    meta["first"] = min(int(i) for i in meta["issues"])
    meta["applications"] = len(apps)
    changed = save(o.out, apps, meta)
    print(f"Last issue {meta['last']} ({meta['lastDate']}), {len(apps)} applications, {changed} files changed.")
    if failed:
        # What was read before the failure is kept; the next run continues at the failed issue.
        print(f"Stopped at {failed}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
