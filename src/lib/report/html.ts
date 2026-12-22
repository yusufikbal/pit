/**
 * The counterparts report as one self-contained HTML file (fonts, styles and script inside): pick
 * a patent, pick a country, read the counterpart, its status and its dates. Opens without PIT.
 */
import { formatDate } from "../dates";
import { LOGO_VIEWBOX, logoMarkup } from "../logo";
import type { CountryReport, PatentReport, RightLine, RightState } from "./counterparts";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const d = (x: string | null) => (x ? formatDate(x) : "—");
const GROUP: Record<CountryReport["group"], string> = { CA: "Kanada", CAM: "Orta Amerika", EEU: "Doğu Avrupa" };
const TONE: Record<RightState, string> = { "in-force": "live", granted: "live", pending: "open", window: "open", unconfirmed: "check", none: "none", ended: "end" };

function dates(l: RightLine): string {
  const rows: string[] = [];
  if (l.expires) rows.push(`<strong>${d(l.expires)}</strong><span>${l.state === "pending" ? "tescil edilirse bitiş" : l.state === "unconfirmed" ? "geçerliyse bitiş (20 yıl)" : "bitiş (20 yıl)"}</span>`);
  if (l.endedOn) rows.push(`<strong>${d(l.endedOn)}</strong><span>${l.label === "Süresi doldu" ? "süre sonu" : "sona erme"}</span>`);
  if (l.fee?.date) rows.push(`<em>Son yıllık ücret: ${d(l.fee.date)}${l.fee.year ? ` (${l.fee.year}. yıl)` : ""}</em>`);
  if (l.spc) rows.push(`<em>${esc(l.spc)}</em>`);
  return rows.map((r) => `<div>${r}</div>`).join("") || "—";
}

function line(l: RightLine): string {
  const nums = l.numbers.map((n) => `${esc(n.number)}`).join("<br>");
  const facts = [
    ["Yol", l.route],
    ["Başvuru no", l.application],
    ["Başvuru tarihi", l.filed ? d(l.filed) : null],
    ["Tescil tarihi", l.granted ? d(l.granted) : null],
    ["Yayınlar", l.numbers.map((n) => `${n.number}${n.date ? ` (${d(n.date)})` : ""}`).join(", ")],
  ].filter(([, v]) => v && v !== "—");
  const more =
    l.numbers.length || l.application || l.evidence.length
      ? `<details><summary>Ayrıntı ve EPO kaydı</summary><dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>${
          l.evidence.length ? `<ul class="ev">${l.evidence.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""
        }${l.link ? `<a href="${esc(l.link)}" target="_blank" rel="noopener">Espacenet'te aç</a>` : ""}</details>`
      : "";
  return `<div class="l"><div class="n">${nums || "—"}</div><div class="s ${TONE[l.state]}"><b>${esc(l.label)}</b></div><div class="t">${dates(l)}</div><div class="m">${l.notes.map((n) => `<p>${esc(n)}</p>`).join("")}${more}</div></div>`;
}

function country(c: CountryReport): string {
  return `<article data-cc="${c.code}"><h4>${esc(c.name)}</h4><div class="ls">${c.lines.map(line).join("")}${
    c.related.length ? `<details class="rel"><summary>Aynı ailede ${c.related.length} başka başvuru (kapsamı farklı olabilir)</summary>${c.related.map(line).join("")}</details>` : ""
  }</div></article>`;
}

function patent(p: PatentReport, i: number): string {
  if (p.error)
    return `<section class="p" data-p="${i}"><h2>${esc(p.input)}</h2><p class="err">EPO verisi alınamadı: ${esc(p.error)}</p></section>`;
  const year = p.expires?.slice(0, 4);
  const differs = p.givenYear && year && p.givenYear !== year;
  const facts: [string, string | null][] = [
    ["Başvuru sahibi", p.applicant],
    ["EP durumu", p.epStatus.label],
    ["Öncelik", p.priority ? d(p.priority) : null],
    ["Başvuru", p.filed ? d(p.filed) : null],
    ["EP tescil", p.granted ? d(p.granted) : null],
    ["20 yıl sonu", p.expires ? d(p.expires) : null],
    ["PCT", p.wo && p.wo !== p.number.replace(/[A-Z]\d?$/, "") ? p.wo : null],
    ["EP bölgesel aşama", p.ep],
    ["Diğer EP'ler", p.otherEps.join(", ") || null],
  ];
  const groups = (["CA", "CAM", "EEU"] as const)
    .map((g) => {
      const cs = p.countries.filter((c) => c.group === g);
      return cs.length ? `<div class="g" data-g="${g}"><h3>${GROUP[g]}</h3>${cs.map(country).join("")}</div>` : "";
    })
    .join("");
  return `<section class="p" data-p="${i}"><header><h2>${esc(p.number)}</h2>${p.title ? `<p class="title">${esc(p.title)}</p>` : ""}${p.note ? `<p class="note">${esc(p.note)}</p>` : ""}</header>
<dl class="facts">${facts.filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
${p.unitary ? `<p class="up">${esc(p.unitary)}</p>` : ""}${differs ? `<p class="up">Listenizde ${esc(p.givenYear)} yazıyor; başvuru tarihinden hesaplanan yıl ${esc(year)}.</p>` : ""}
<div class="head" aria-hidden="true"><span>Ülke</span><span>Karşılık</span><span>Durum</span><span>Geçerlilik</span><span>Açıklama</span></div>
${groups}</section>`;
}

const CSS = `
:root{--ink:#171a20;--mute:#5c5e62;--line:#e5e5e5;--sand:#f4f4f4;--orange:#f07f22;--ot:#b8540b;--o50:#fff6ee;--bg:#fff;--live:#256b42;--end:#a23322;--check:#8a5a00}
*{box-sizing:border-box}[hidden]{display:none!important}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-feature-settings:"kern","tnum"}
.w{max-width:1180px;margin:0 auto;padding:28px 24px 64px}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid var(--line);padding-bottom:18px}
.top svg{height:30px;width:auto;display:block}.top button{font:inherit;font-size:13.5px;border:1px solid var(--line);background:#fff;color:var(--ink);padding:7px 14px;border-radius:4px;cursor:pointer}.top button:hover{border-color:var(--ink)}
h1{font-size:28px;line-height:1.2;font-weight:600;margin:26px 0 20px;letter-spacing:-.015em}
.k{font-size:13.5px;font-weight:500;color:var(--mute);margin:0 0 8px}
.tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px}
.tabs button{font:inherit;text-align:left;border:1px solid var(--line);background:#fff;color:var(--ink);padding:9px 14px;border-radius:4px;cursor:pointer;font-weight:600}
.tabs button small{display:block;font-weight:400;font-size:12.5px;color:var(--mute)}
.tabs button:hover{border-color:var(--orange)}.tabs button[aria-pressed=true]{border-color:var(--orange);background:var(--o50);box-shadow:inset 0 0 0 1px var(--orange)}
select{font:inherit;width:100%;max-width:340px;padding:10px 12px;border:1px solid #c9c9c9;border-radius:4px;background:#fff;color:var(--ink)}
button:focus-visible,select:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--orange);outline-offset:2px}
.p{margin-top:32px}.js .p{display:none}.js .p.on{display:block}
h2{font-size:22px;font-weight:600;margin:0;letter-spacing:-.01em}.title{margin:4px 0 0;max-width:80ch}.note{margin:2px 0 0;color:var(--mute);font-size:14px}
.facts{display:flex;flex-wrap:wrap;gap:12px 32px;margin:18px 0 0}.facts dt{font-size:12.5px;color:var(--mute)}.facts dd{margin:0;font-weight:500}
.up{margin:14px 0 0;font-size:14px;color:var(--ot)}
.head,article{display:grid;grid-template-columns:120px 1fr;gap:16px}
.head{grid-template-columns:120px 170px 180px 170px 1fr;margin-top:28px;padding:0 0 8px;border-bottom:1px solid var(--ink);font-size:12.5px;color:var(--mute)}
h3{font-size:15px;font-weight:600;margin:22px 0 2px;color:var(--ot)}
article{border-bottom:1px solid var(--line);padding:12px 0}h4{margin:0;font-size:15px;font-weight:600}
.l{display:grid;grid-template-columns:170px 180px 170px 1fr;gap:16px}.l+.l{margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)}
.n{font-weight:500;overflow-wrap:anywhere}.s b{font-weight:600}.live{color:var(--live)}.open{color:var(--ot)}.check{color:var(--check)}.end{color:var(--end)}.none{color:var(--mute)}
.t strong{font-weight:600;display:block}.t span,.t em{font-style:normal;font-size:13px;color:var(--mute);display:block}
.m{font-size:14px;color:var(--mute);min-width:0}.m p{margin:0 0 4px}
details summary{cursor:pointer;color:var(--ot);font-size:13.5px;width:max-content;max-width:100%}
details dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 14px;margin:8px 0;color:var(--ink);font-size:13.5px}details dt{color:var(--mute)}details dd{margin:0;overflow-wrap:anywhere}
.ev{margin:8px 0;padding-left:16px;font-size:12.5px;overflow-wrap:anywhere}a{color:var(--ot)}
.rel{margin-top:10px}.rel .l{margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)}
.err{color:var(--end)}
footer{margin-top:44px;border-top:1px solid var(--line);padding-top:18px;font-size:13.5px;color:var(--mute);max-width:85ch}footer p{margin:0 0 8px}
@media(max-width:860px){.w{padding:20px 16px 48px}.head{display:none}.g h3{margin-top:26px}article{grid-template-columns:1fr;gap:6px}.l{grid-template-columns:1fr 1fr;gap:4px 14px}.m{grid-column:1/-1}.n{grid-column:1/-1}select{max-width:none}}
@media print{.top button,.tabs,.k,select{display:none}.js .p,.js .p.on{display:block;break-before:page}.p:first-of-type{break-before:auto}article{break-inside:avoid}article[hidden]{display:grid!important}.g[hidden]{display:block!important}.w{padding:0;max-width:none}body{font-size:11px}}
`;

const JS = `
(function(){var r=document.documentElement;r.classList.add('js');
var tabs=[].slice.call(document.querySelectorAll('.tabs button')),ps=[].slice.call(document.querySelectorAll('.p')),sel=document.querySelector('select');
function tab(i){tabs.forEach(function(b,j){b.setAttribute('aria-pressed',String(i===j))});ps.forEach(function(p,j){p.classList.toggle('on',i===j)})}
function pick(){var v=sel.value;document.querySelectorAll('article').forEach(function(a){var on=v==='*'||a.dataset.cc===v||a.parentNode.dataset.g===v;a.hidden=!on;a.querySelectorAll('.m details').forEach(function(x){x.open=v!=='*'&&a.dataset.cc===v})});
document.querySelectorAll('.g').forEach(function(g){g.hidden=!g.querySelector('article:not([hidden])')})}
tabs.forEach(function(b,i){b.addEventListener('click',function(){tab(i)})});sel.addEventListener('change',pick);
document.querySelector('.top button').addEventListener('click',function(){window.print()});tab(0);pick()})();
`;

export function reportHtml(patents: PatentReport[], opts: { createdAt: string; fonts?: string }): string {
  const cs = patents.find((p) => p.countries.length)?.countries ?? [];
  const options = (["CA", "CAM", "EEU"] as const)
    .map((g) => {
      const list = cs.filter((c) => c.group === g);
      if (g === "CA") return list.map((c) => `<option value="${c.code}">${esc(c.name)}</option>`).join("");
      return `<optgroup label="${GROUP[g]}"><option value="${g}">${GROUP[g]} (tümü)</option>${list.map((c) => `<option value="${c.code}">${esc(c.name)}</option>`).join("")}</optgroup>`;
    })
    .join("");
  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Patent karşılıkları</title>
<style>${opts.fonts ?? ""}${CSS}</style></head><body><div class="w">
<div class="top"><svg viewBox="0 0 ${LOGO_VIEWBOX.width} ${LOGO_VIEWBOX.height}" role="img" aria-label="PIT">${logoMarkup()}</svg><button type="button">Yazdır / PDF</button></div>
<h1>Patent karşılıkları ve durumları</h1>
<p class="k">Patent</p><div class="tabs">${patents.map((p, i) => `<button type="button" aria-pressed="${i === 0}">${esc(p.error ? p.input : p.number)}<small>${esc([p.expires?.slice(0, 4), p.note].filter(Boolean).join(" · ") || (p.error ? "veri alınamadı" : ""))}</small></button>`).join("")}</div>
<label class="k" for="c">Ülke</label><br><select id="c"><option value="*">Tüm ülkeler</option>${options}</select>
${patents.map(patent).join("\n")}
<footer>
<p>Kaynak: EPO Open Patent Services (INPADOC patent ailesi ve hukuki olaylar, European Patent Register)${patents.some((p) => p.countries.some((c) => c.lines.some((l) => l.notes.some((n) => n.startsWith("Health Canada"))))) ? ", Health Canada Patent Register" : ""}. Veri alınma zamanı: ${esc(opts.createdAt)}.</p>
<p>Bitiş tarihi, başvuru (PCT'de uluslararası başvuru) tarihine 20 yıl eklenerek hesaplanır; süre uzatmaları ve ulusal düzeltmeler dahil değildir.</p>
<p>"Karşılık bulunamadı", EPO verisinde kayıt olmadığı anlamına gelir; ülkede patent olmadığını kanıtlamaz. Ulusal siciller bu raporda taranmamıştır.</p>
</footer></div><script>${JS}</script></body></html>`;
}
