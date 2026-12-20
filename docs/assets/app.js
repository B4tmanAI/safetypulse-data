(function(){
"use strict";

const $ = id => document.getElementById(id);
const SAFE_FLAG_RE = /^[a-z0-9_-]+$/i;
const safeFlagKey = k => (typeof k === "string" && SAFE_FLAG_RE.test(k) ? k : "");
const safeHttpUrl = u => (typeof u === "string" && /^https?:\/\//i.test(u.trim()) ? u.trim() : "");
const applyStyle = (n, css) => {
  if (!css || typeof css !== "string") return;
  for (const decl of css.split(";")) {
    const idx = decl.indexOf(":");
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim();
    const val = decl.slice(idx + 1).trim();
    if (prop && val) n.style.setProperty(prop, val);
  }
};
const el = (t, a = {}, ...kids) => {
  const n = document.createElement(t);
  for (const [k, v] of Object.entries(a)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "style") applyStyle(n, String(v));
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "href") { const su = safeHttpUrl(String(v)); if (su) n.setAttribute(k, su); }
    else n.setAttribute(k, String(v));
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
};
const SVG_NS = "http://www.w3.org/2000/svg";
const svgEl = (t, a = {}, ...kids) => {
  const n = document.createElementNS(SVG_NS, t);
  for (const [k, v] of Object.entries(a)) {
    if (v == null || v === false) continue;
    if (k === "style") applyStyle(n, String(v));
    else n.setAttribute(k, String(v));
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
};

/* Kaavamainen Euroopan kartta: 8 saraketta x 6 riviä, kaikki 29 ERA-maata/aluetta */
const TILES = [
  ["NO",3,0],["SE",4,0],["FI",6,0],
  ["DK",3,1],["EE",6,1],
  ["IE",0,2],["UK",1,2],["NL",2,2],["DE",3,2],["PL",4,2],["LV",6,2],
  ["CT",1,3],["BE",2,3],["CZ",3,3],["SK",4,3],["LT",6,3],
  ["FR",1,4],["LU",2,4],["CH",3,4],["AT",4,4],["HU",5,4],["RO",6,4],
  ["PT",0,5],["ES",1,5],["IT",3,5],["SI",4,5],["HR",5,5],["BG",6,5],["EL",7,5]
];

const LINE_COLORS = ["var(--fi)","var(--c2)","var(--c3)","var(--c4)","var(--c5)","var(--c6)"];
const FWSI_HELP = "FWSI (Fatalities and Weighted Serious Injuries): kuolleet (TK00) + 0,1 × vakavasti loukkaantuneet (TS00) jaettuna miljoonilla junakilometreillä (R01). Sisältää luvattomat liikkujat (UK00/US00), ei sisällä itsemurhia (N07). Pienempi luku tarkoittaa parempaa turvallisuutta.";
const TK00_HELP = "Kaikki kuolleet merkittävissä onnettomuuksissa (TK00): sisältää luvattomat radalla liikkujat (UK00), matkustajat (PK00), henkilöstön (SK00), tasoristeysten käyttäjät (LK00) ja muut (OK00). Ei sisällä itsemurhia (N07).";
const ACC_TYPES = [
  ["N01","Törmäykset","var(--c1)"],
  ["N02","Suistumiset","var(--c5)"],
  ["N03","Tasoristeykset","var(--c4)"],
  ["N04","Henkilöonnettomuudet","var(--c2)"],
  ["N05","Tulipalot","var(--c3)"],
  ["N06","Muut","var(--off)"]
];
const PRESET_GROUPS = [
  ["Pohjoismaat", ["FI","SE","NO","DK"]],
  ["Baltia + FI", ["FI","EE","LV","LT"]],
  ["Suuret", ["DE","FR","PL","IT","ES"]],
  ["Keski-Eurooppa", ["AT","CH","CZ","NL","BE"]]
];

const EU27_EXCLUDE = new Set(["CH","NO","UK","CT"]);
const WINDOW_OPTS = [[1,"1 v."],[3,"3 v. ka."],[5,"5 v. ka."],[10,"10 v. ka."]];
const OV_THEMES = [
  ["outcomes", "Päätulokset & trendit"],
  ["people", "Matkustajat & henkilöstö"],
  ["lc", "Tasoristeykset & ulkoiset"],
  ["costs", "Kustannukset & tekniikka"]
];

const cache = {};
let IDX = null, STATUS = null, INCIDENTS = null;
const st = {
  tab: "yleiskuva",
  incYear: "ALL",
  incCountry: "ALL",
  incCategory: "ALL",
  incInvStatus: "all",
  incSearch: "",
  incSortCol: "date",
  incSortDir: -1,
  ovScope: "EU27",
  ovYear: null,
  ovWin: 1,
  ovTheme: "outcomes",
  ovSmooth: 1,
  mapInd: "N00",
  mapNorm: "r01",
  exTable: "t0",
  exSearch: "",
  exInd: "N00",
  exNorm: "abs",
  exY0: 2006,
  exY1: 2025,
  exFlags: true,
  exRankMode: "last",
  exSmooth: 1,
  exCountries: ["FI","SE","NO","DK","DE"],
  exSortCol: "last",
  exSortDir: -1,
  cmpCountries: ["FI","SE","NO","DK"],
  cmpYear: null,
  cmpWin: 1,
  cmpSmooth: 1,
  cmpRankMetric: "fat_rate",
  fiYear: null,
  fiWin: 1,
  fiSmooth: 1,
  scX: "T01",
  scY: "N00",
  scNormY: "r01",
  scYear: null,
  scWin: 1,
  scMode: "std"
};

const countryName = cc => (IDX && IDX.countryMap[cc]) || cc;
const indMeta = code => (IDX && IDX.indMap[code]) || null;
const yearIdx = y => IDX ? IDX.years.indexOf(y) : -1;

function fmtNum(v, dec) {
  if (v == null || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (dec == null) {
    if (Number.isInteger(v) && a < 1e7) dec = 0;
    else if (a >= 100) dec = 1;
    else if (a >= 1) dec = 2;
    else dec = 3;
  }
  return v.toLocaleString("fi-FI", {minimumFractionDigits: dec, maximumFractionDigits: dec});
}
function fmtCompact(v) {
  if (v == null || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a >= 1e9) return (v/1e9).toLocaleString("fi-FI",{maximumFractionDigits:1}) + " mrd";
  if (a >= 1e6) return (v/1e6).toLocaleString("fi-FI",{maximumFractionDigits:1}) + " M";
  if (a >= 1e4) return Math.round(v).toLocaleString("fi-FI");
  return fmtNum(v);
}
function fmtDateFi(iso) {
  if (!iso) return "–";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${+m[3]}.${+m[2]}.${m[1]}`;
}
const pad2 = n => String(n).padStart(2, "0");
function isoDateObj(s) {
  const d = s ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}
function median(arr) {
  const s = arr.filter(v => v != null && Number.isFinite(v)).sort((a,b) => a - b);
  if (!s.length) return null;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

async function fetchJson(url) {
  const sep = url.includes("?") ? "&" : "?";
  const r = await fetch(`${url}${sep}t=${Date.now()}`, {cache: "no-store"});
  if (!r.ok) throw new Error(`HTTP ${r.status} (${url})`);
  return r.json();
}
async function ensureTable(tid) {
  if (cache[tid]) return cache[tid];
  const d = await fetchJson(`data/${tid}.json`);
  cache[tid] = d;
  return d;
}
async function ensureTablesForCodes(codes) {
  const tids = new Set(["t6"]);
  for (const c of codes) {
    const m = indMeta(c);
    if (m) tids.add(m.table);
  }
  await Promise.all([...tids].map(ensureTable));
}

function rawVal(code, cc, yi) {
  const m = indMeta(code);
  if (!m || !cache[m.table]) return null;
  const arr = cache[m.table].v[code] && cache[m.table].v[code][cc];
  return arr ? arr[yi] : null;
}
function flagOf(code, cc, yi) {
  const m = indMeta(code);
  if (!m || !cache[m.table]) return null;
  const fl = cache[m.table].f[code] && cache[m.table].f[code][cc];
  if (!fl) return null;
  const hit = fl.find(x => x[0] === yi);
  return hit ? hit[1] : null;
}
function normVal(code, cc, yi, norm) {
  const v = rawVal(code, cc, yi);
  if (v == null) return null;
  if (!norm || norm === "abs") return v;
  const m = indMeta(code);
  if (m && (m.unit === "pct" || m.unit === "rate_tkm" || m.unit === "rate_trk")) return v;
  const refCode = norm === "r01b" ? "R01" : norm.toUpperCase();
  const denom = rawVal(refCode, cc, yi);
  if (!denom || denom <= 0) return null;
  if (norm === "r01") return v / denom;             // R01 = milj. junakm -> per milj. junakm
  if (norm === "r01b") return (v / denom) * 1000;   // R01 = milj. junakm -> per mrd. junakm (ERA A-26)
  if (norm === "r02") return (v / denom) * 1000;    // R02 = milj. henkilökm -> per mrd. henkilökm
  if (norm === "r03") return (v / denom) * 1000;    // R03 = raidekm -> per 1 000 raidekm
  if (norm === "r07") return (v / denom) * 1000;    // R07 = milj. tonnikm -> per mrd. tonnikm
  if (norm === "r08") return v / denom;             // R08 = ratakm -> per ratakm (ERA A-22)
  return v;
}
function normLabel(norm) {
  return {
    abs:"", r01:" / milj. junakm", r01b:" / mrd. junakm",
    r02:" / mrd. henkilökm", r03:" / 1 000 raidekm", r07:" / mrd. tonnikm", r08:" / ratakm"
  }[norm] || "";
}
function scopeCountries(scope) {
  if (!IDX) return [];
  if (scope === "EU27") return IDX.countries.filter(c => !EU27_EXCLUDE.has(c.code)).map(c => c.code);
  if (scope === "ALL" || scope === "EU") return IDX.countries.map(c => c.code);
  return [scope];
}
function windowIndices(endYi, win) {
  const start = Math.max(0, endYi - win + 1);
  const idxs = [];
  for (let i = start; i <= endYi; i++) idxs.push(i);
  const y0 = IDX.years[start], y1 = IDX.years[endYi];
  const label = win <= 1 || y0 === y1 ? String(y1) : `${y0}–${y1} (${idxs.length} v. ka.)`;
  return {idxs, y0, y1, label};
}
function sumCodesAt(codes, cc, yi) {
  let s = 0, has = false;
  for (const c of codes) {
    const v = rawVal(c, cc, yi);
    if (v != null) { s += v; has = true; }
  }
  return has ? s : null;
}
function denomScale(norm) {
  if (norm === "r01") return ["R01", 1];
  if (norm === "r01b") return ["R01", 1000];
  if (norm === "r02") return ["R02", 1000];
  if (norm === "r03") return ["R03", 1000];
  if (norm === "r07") return ["R07", 1000];
  if (norm === "r08") return ["R08", 1];
  return [null, 1];
}
/* Monivuotinen keskiarvo yhdelle maalle: suhdeluvuille suoritepainotettu (ERA:n menetelmä), muille vuosikeskiarvo */
function aggVal(code, cc, endYi, win = 1, norm = "abs") {
  if (endYi < 0) return null;
  if (win <= 1) return normVal(code, cc, endYi, norm);
  const {idxs} = windowIndices(endYi, win);
  const m = indMeta(code);
  const skipNorm = !norm || norm === "abs" || (m && (m.unit === "pct" || m.unit === "rate_tkm" || m.unit === "rate_trk"));
  if (skipNorm) {
    let s = 0, n = 0;
    for (const yi of idxs) { const v = rawVal(code, cc, yi); if (v != null) { s += v; n++; } }
    return n ? s / n : null;
  }
  const [refCode, scale] = denomScale(norm);
  let num = 0, den = 0;
  for (const yi of idxs) {
    const v = rawVal(code, cc, yi);
    const d = rawVal(refCode, cc, yi);
    if (v != null && d != null && d > 0) { num += v; den += d; }
  }
  return den > 0 ? (num / den) * scale : null;
}
function aggSum(code, cc, endYi, win = 1) {
  if (endYi < 0) return null;
  const {idxs} = windowIndices(endYi, win);
  let s = 0, n = 0;
  for (const yi of idxs) { const v = rawVal(code, cc, yi); if (v != null) { s += v; n++; } }
  return n ? s : null;
}
/* Aluekohtainen (EU27 / ALL / yksittäinen maa) vuosiarvo tai monivuotinen keskiarvo */
function scopeYearVal(code, scope, yi, norm = "abs") {
  const ccs = scopeCountries(scope);
  if (ccs.length === 1) return normVal(code, ccs[0], yi, norm);
  const [refCode, scale] = denomScale(norm);
  if (!refCode) {
    let s = 0, n = 0;
    for (const cc of ccs) { const v = rawVal(code, cc, yi); if (v != null) { s += v; n++; } }
    return n ? s : null;
  }
  let num = 0, den = 0;
  for (const cc of ccs) {
    const v = rawVal(code, cc, yi);
    const d = rawVal(refCode, cc, yi);
    if (v != null && d != null && d > 0) { num += v; den += d; }
  }
  return den > 0 ? (num / den) * scale : null;
}
function scopeAgg(code, scope, endYi, win = 1, norm = "abs") {
  if (endYi < 0) return null;
  if (win <= 1) return scopeYearVal(code, scope, endYi, norm);
  const ccs = scopeCountries(scope);
  const {idxs} = windowIndices(endYi, win);
  const [refCode, scale] = denomScale(norm);
  if (!refCode) {
    let tot = 0, yrs = 0;
    for (const yi of idxs) {
      let s = 0, n = 0;
      for (const cc of ccs) { const v = rawVal(code, cc, yi); if (v != null) { s += v; n++; } }
      if (n) { tot += s; yrs++; }
    }
    return yrs ? tot / yrs : null;
  }
  let num = 0, den = 0;
  for (const yi of idxs) {
    for (const cc of ccs) {
      const v = rawVal(code, cc, yi);
      const d = rawVal(refCode, cc, yi);
      if (v != null && d != null && d > 0) { num += v; den += d; }
    }
  }
  return den > 0 ? (num / den) * scale : null;
}
function fwsiAt(scope, endYi, win = 1) {
  if (endYi < 0) return null;
  const ccs = scopeCountries(scope);
  const {idxs} = windowIndices(endYi, win);
  let num = 0, den = 0;
  for (const yi of idxs) {
    for (const cc of ccs) {
      const k = rawVal("TK00", cc, yi);
      const s = rawVal("TS00", cc, yi);
      const r = rawVal("R01", cc, yi);
      if ((k != null || s != null) && r != null && r > 0) {
        num += (k || 0) + 0.1 * (s || 0);
        den += r;
      }
    }
  }
  return den > 0 ? num / den : null;
}
function costVal(cc, yi) {
  const c10 = rawVal("C10", cc, yi);
  if (c10 != null) return c10;
  return rawVal("C00", cc, yi);
}
function costAgg(cc, endYi, win = 1) {
  const {idxs} = windowIndices(endYi, win);
  let s = 0, n = 0;
  for (const yi of idxs) { const v = costVal(cc, yi); if (v != null) { s += v; n++; } }
  return n ? s / n : null;
}
function renderWinChips(container, currentWin, onChange) {
  container.textContent = "";
  WINDOW_OPTS.forEach(([w, lbl]) => {
    container.append(el("button", {
      class: "chip", type: "button", "aria-pressed": String(currentWin === w),
      onclick: () => onChange(w)
    }, lbl));
  });
}

/* Teemanappi (jaettu tk-theme) */
const mqDark = matchMedia("(prefers-color-scheme: dark)");
function effTheme() {
  return document.documentElement.dataset.theme || (mqDark.matches ? "dark" : "light");
}
function paintThemeBtn() {
  const d = effTheme() === "dark";
  const b = $("themeBtn");
  b.textContent = d ? "\u2600\uFE0E" : "\u263E";
  const l = d ? "Vaihda vaaleaan teemaan" : "Vaihda tummaan teemaan";
  b.setAttribute("aria-label", l);
  b.title = l;
}
function initTheme() {
  $("themeBtn").addEventListener("click", () => {
    const n = effTheme() === "dark" ? "light" : "dark";
    const r = document.documentElement;
    if (n === (mqDark.matches ? "dark" : "light")) {
      delete r.dataset.theme;
      try { localStorage.removeItem("tk-theme"); } catch (e) {}
    } else {
      r.dataset.theme = n;
      try { localStorage.setItem("tk-theme", n); } catch (e) {}
    }
    paintThemeBtn();
  });
  mqDark.addEventListener("change", paintThemeBtn);
  paintThemeBtn();
}

/* Välilehdet */
const TABS = ["yleiskuva", "onnettomuudet", "selain", "vertailu", "suomi", "korrelaatio", "lahteet"];
function showTab(name) {
  if (!TABS.includes(name)) name = "yleiskuva";
  st.tab = name;
  TABS.forEach(k => {
    const on = k === name;
    $("tab-" + k).hidden = !on;
    const b = $("tabbtn-" + k);
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  });
  try { localStorage.setItem("sp-tab", name); } catch (e) {}
  renderActiveTab();
}
function goTab(name) {
  if (!TABS.includes(name)) name = "yleiskuva";
  if (location.hash.slice(1) === name) showTab(name);
  else location.hash = name;
  window.scrollTo(0, 0);
}
function initTabs() {
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (TABS.includes(h)) showTab(h);
  });
  document.querySelectorAll(".tab").forEach(b => {
    b.addEventListener("click", () => goTab(b.dataset.tab));
    b.addEventListener("keydown", e => {
      const i = TABS.indexOf(b.dataset.tab);
      let n = null;
      if (e.key === "ArrowRight") n = (i + 1) % TABS.length;
      else if (e.key === "ArrowLeft") n = (i - 1 + TABS.length) % TABS.length;
      if (n != null) {
        e.preventDefault();
        goTab(TABS[n]);
        $("tabbtn-" + TABS[n]).focus();
      }
    });
  });
  const footerSrc = $("footerSourcesBtn");
  if (footerSrc) {
    footerSrc.addEventListener("click", () => goTab("lahteet"));
  }
  const tabs = document.querySelector(".tabs");
  const updH = () => document.documentElement.style.setProperty("--tabs-h", tabs.offsetHeight + "px");
  updH();
  if (window.ResizeObserver) new ResizeObserver(updH).observe(tabs);
  else addEventListener("resize", updH);
}

/* Tilapalkki (yksi päivitystieto oikeassa yläkulmassa) */
function setStatus(kind, text) {
  $("dot").className = "dot" + (kind ? " " + kind : "");
  $("statusText").textContent = text;
}
function renderStatus() {
  if (!STATUS) return;
  const yrs = STATUS.years || [];
  const span = yrs.length ? `${yrs[0]}–${yrs[yrs.length - 1]}` : "";
  const stamps = [STATUS.updatedAt, STATUS.incidentsUpdatedAt, STATUS.checkedAt]
    .map(isoDateObj).filter(Boolean).sort((a, b) => b - a);
  if (stamps.length) {
    const d = stamps[0];
    setStatus("live", `Päivitetty ${d.getDate()}.${d.getMonth() + 1}. klo ${pad2(d.getHours())}.${pad2(d.getMinutes())}`);
  } else {
    const era = STATUS.eraLastUpdate ? `Päivitetty ${fmtDateFi(STATUS.eraLastUpdate)}` : "ERA CSI";
    setStatus("live", era);
  }
  const tip = [
    "ERA CSI" + (span ? ` ${span}` : ""),
    STATUS.eraLastUpdate ? `ERA-julkaisu ${fmtDateFi(STATUS.eraLastUpdate)}` : "",
    STATUS.countryCount ? `${STATUS.countryCount} maata` : "",
    STATUS.indicatorCount ? `${STATUS.indicatorCount} indikaattoria` : "",
    STATUS.incidentCount ? `${STATUS.incidentCount} onnettomuutta` : "",
  ].filter(Boolean).join(" · ");
  $("status").title = tip;
  renderFooter();
}
function renderFooter() {
  const ft = $("foot");
  if (!ft) return;
  const stats = [];
  if (STATUS && STATUS.countryCount) stats.push(`${STATUS.countryCount} maata`);
  if (STATUS && STATUS.indicatorCount) stats.push(`${STATUS.indicatorCount} indikaattoria`);
  if (STATUS && STATUS.incidentCount) stats.push(`${STATUS.incidentCount} onnettomuutta`);
  ft.replaceChildren(
    "SafetyPulse · Epävirallinen visualisointi · Lähde: © ",
    el("a", {
      href: "https://www.era.europa.eu/domains/accident-incident/common-safety-indicators-csis",
      target: "_blank",
      rel: "noopener noreferrer"
    }, "European Union Agency for Railways (ERA), Common Safety Indicators"),
    stats.length ? ` · ${stats.join(", ")}.` : ".",
    " Tarkista sitovat viralliset luvut aina ERA:n alkuperäisestä julkaisusta. ",
    el("button", {class: "reset", type: "button", onclick: () => goTab("lahteet")}, "Lähteet ja menetelmät →")
  );
}

/* SVG-viivakaavio (monisarjainen) */
function renderLineSvg(container, legendEl, years, series, opts = {}) {
  container.textContent = "";
  if (legendEl) legendEl.textContent = "";
  const W = 560, H = opts.height || 235, pl = 44, pr = 14, pt = 14, pb = 26;
  const iw = W - pl - pr, ih = H - pt - pb;

  const allVals = [];
  series.forEach(s => s.vals.forEach(v => { if (v != null && Number.isFinite(v)) allVals.push(v); }));
  if (!allVals.length) {
    container.append(el("div", {class: "empty-state"}, "Valituille maille ei ole dataa tällä aikavälillä."));
    return;
  }
  const maxV = Math.max(...allVals, 1e-6);
  const minV = Math.min(0, ...allVals);
  const span = (maxV - minV) || 1;
  const x = i => pl + (years.length > 1 ? i * (iw / (years.length - 1)) : iw / 2);
  const y = v => pt + ih - ((v - minV) / span) * ih;

  const svg = svgEl("svg", {viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": opts.aria || "Aikasarjakaavio"});
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = minV + (span * i) / ticks;
    const yy = y(val);
    svg.append(
      svgEl("line", {x1: pl, x2: W - pr, y1: yy, y2: yy, stroke: "var(--line)", "stroke-width": 1}),
      svgEl("text", {x: pl - 6, y: yy + 3, "text-anchor": "end"}, fmtCompact(val))
    );
  }
  const stepX = Math.max(1, Math.ceil(years.length / 8));
  years.forEach((yr, i) => {
    if (i === years.length - 1 || (i % stepX === 0 && years.length - 1 - i >= 2)) {
      svg.append(svgEl("text", {x: x(i), y: H - 6, "text-anchor": "middle"}, String(yr)));
    }
  });

  series.forEach(s => {
    let d = "";
    s.vals.forEach((v, i) => {
      if (v == null) return;
      const prevNull = i === 0 || s.vals[i - 1] == null;
      d += `${prevNull ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
    });
    if (d) {
      svg.append(svgEl("path", {
        d, fill: "none", stroke: s.color, "stroke-width": s.bold ? 2.6 : 1.9,
        "stroke-dasharray": s.dashed ? "4 3" : null, "stroke-linejoin": "round", "stroke-linecap": "round"
      }));
    }
    s.vals.forEach((v, i) => {
      if (v == null) return;
      const flg = safeFlagKey(s.flags && s.flags[i]);
      const tip = `${s.label} (${years[i]}): ${fmtNum(v)}${opts.unitSuffix || ""}` +
        (flg && IDX.flags[flg] ? ` · ${IDX.flags[flg].label}` : "");
      const ptEl = svgEl("circle", {
        cx: x(i).toFixed(1), cy: y(v).toFixed(1), r: flg ? 4.2 : 2.6,
        fill: flg ? `var(--f-${flg})` : s.color,
        stroke: flg ? "var(--panel)" : null, "stroke-width": flg ? 1.2 : null
      }, svgEl("title", {}, tip));
      svg.append(ptEl);
    });
    if (legendEl) {
      legendEl.append(el("span", {}, el("i", {class: "swatch", style: `background:${s.color}`}), s.label));
    }
  });
  container.append(svg);
}

/* SVG yleiskäyttöinen pinottu pylväskaavio */
function renderStackedBarsSvg(container, legendEl, years, series, opts = {}) {
  container.textContent = "";
  if (legendEl) legendEl.textContent = "";
  const rows = years.map((yr, i) => {
    const vals = series.map(s => Math.max(0, s.vals[i] || 0));
    return {yr, vals, tot: vals.reduce((a, b) => a + b, 0)};
  });
  const max = Math.max(opts.minMax || 5, ...rows.map(r => r.tot));
  const W = 560, H = opts.height || 225, pl = 44, pr = 10, pt = 14, pb = 26;
  const iw = W - pl - pr, ih = H - pt - pb;
  const y = v => pt + ih - (v / max) * ih;
  const bw = Math.min(20, (iw / Math.max(1, years.length)) * 0.68);
  const x = i => pl + (i + 0.5) * (iw / Math.max(1, years.length));

  const svg = svgEl("svg", {viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": opts.aria || "Pinottu pylväskaavio"});
  for (let k = 0; k <= 4; k++) {
    const val = (max * k) / 4;
    svg.append(
      svgEl("line", {x1: pl, x2: W - pr, y1: y(val), y2: y(val), stroke: "var(--line)", "stroke-width": 1}),
      svgEl("text", {x: pl - 6, y: y(val) + 3, "text-anchor": "end"}, fmtCompact(val))
    );
  }
  const stepX = Math.max(1, Math.ceil(years.length / 8));
  rows.forEach((r, i) => {
    let acc = 0;
    r.vals.forEach((v, j) => {
      if (!v) return;
      const y0 = y(acc), y1 = y(acc + v);
      svg.append(svgEl("rect", {
        x: (x(i) - bw / 2).toFixed(1), y: y1.toFixed(1),
        width: bw.toFixed(1), height: Math.max(0.8, y0 - y1 - 0.5).toFixed(1),
        fill: series[j].color
      }, svgEl("title", {}, `${r.yr} · ${series[j].label}: ${fmtNum(v, opts.dec ?? 0)} (yht. ${fmtNum(r.tot, opts.dec ?? 0)})`)));
      acc += v;
    });
    if (i === rows.length - 1 || (i % stepX === 0 && rows.length - 1 - i >= 2)) {
      svg.append(svgEl("text", {x: x(i), y: H - 6, "text-anchor": "middle"}, String(r.yr)));
    }
  });
  container.append(svg);
  if (legendEl) {
    series.forEach(s => {
      legendEl.append(el("span", {}, el("i", {class: "swatch", style: `background:${s.color}`}), s.label));
    });
  }
}

/* SVG pinottu pylväs + viiva -yhdistelmäkaavio (ERA A-3, A-27) */
function renderComboBarLineSvg(container, legendEl, years, barSeries, lineSeries, opts = {}) {
  container.textContent = "";
  if (legendEl) legendEl.textContent = "";
  const totals = years.map((_, i) => barSeries.reduce((a, s) => a + Math.max(0, s.vals[i] || 0), 0));
  const lineVals = lineSeries.flatMap(s => s.vals.filter(v => v != null && Number.isFinite(v)));
  const max = Math.max(opts.minMax || 5, ...totals, ...lineVals);
  const W = 560, H = opts.height || 230, pl = 44, pr = 12, pt = 14, pb = 26;
  const iw = W - pl - pr, ih = H - pt - pb;
  const y = v => pt + ih - (v / max) * ih;
  const bw = Math.min(18, (iw / Math.max(1, years.length)) * 0.64);
  const x = i => pl + (i + 0.5) * (iw / Math.max(1, years.length));

  const svg = svgEl("svg", {viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": opts.aria || "Yhdistelmäkaavio"});
  for (let k = 0; k <= 4; k++) {
    const val = (max * k) / 4;
    svg.append(
      svgEl("line", {x1: pl, x2: W - pr, y1: y(val), y2: y(val), stroke: "var(--line)", "stroke-width": 1}),
      svgEl("text", {x: pl - 6, y: y(val) + 3, "text-anchor": "end"}, fmtCompact(val))
    );
  }
  const stepX = Math.max(1, Math.ceil(years.length / 8));
  years.forEach((yr, i) => {
    let acc = 0;
    barSeries.forEach(s => {
      const v = Math.max(0, s.vals[i] || 0);
      if (!v) return;
      const y0 = y(acc), y1 = y(acc + v);
      svg.append(svgEl("rect", {
        x: (x(i) - bw / 2).toFixed(1), y: y1.toFixed(1),
        width: bw.toFixed(1), height: Math.max(0.8, y0 - y1 - 0.5).toFixed(1),
        fill: s.color, opacity: 0.88
      }, svgEl("title", {}, `${yr} · ${s.label}: ${fmtNum(v, 0)}`)));
      acc += v;
    });
    if (i === years.length - 1 || (i % stepX === 0 && years.length - 1 - i >= 2)) {
      svg.append(svgEl("text", {x: x(i), y: H - 6, "text-anchor": "middle"}, String(yr)));
    }
  });
  lineSeries.forEach(s => {
    let d = "";
    s.vals.forEach((v, i) => {
      if (v == null) return;
      const prevNull = i === 0 || s.vals[i - 1] == null;
      d += `${prevNull ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
    });
    if (d) {
      svg.append(svgEl("path", {
        d, fill: "none", stroke: s.color, "stroke-width": 2.4,
        "stroke-linejoin": "round", "stroke-linecap": "round"
      }));
    }
    s.vals.forEach((v, i) => {
      if (v == null) return;
      svg.append(svgEl("circle", {
        cx: x(i).toFixed(1), cy: y(v).toFixed(1), r: 2.8, fill: s.color, stroke: "var(--panel)", "stroke-width": 1
      }, svgEl("title", {}, `${yrLabel(years, i)} · ${s.label}: ${fmtNum(v, 0)}`)));
    });
  });
  container.append(svg);
  if (legendEl) {
    barSeries.forEach(s => legendEl.append(el("span", {}, el("i", {class: "swatch", style: `background:${s.color}`}), s.label)));
    lineSeries.forEach(s => legendEl.append(el("span", {}, el("i", {class: "swatch", style: `background:${s.color};height:3px;border-radius:1px`}), s.label)));
  }
}
function yrLabel(years, i) { return years[i] != null ? String(years[i]) : ""; }

/* SVG kaksiakselinen viivakaavio (ERA A-26: matkustajat vs. henkilöstö) */
function renderDualAxisLineSvg(container, legendEl, years, leftS, rightS, opts = {}) {
  container.textContent = "";
  if (legendEl) legendEl.textContent = "";
  const lVals = leftS.vals.filter(v => v != null && Number.isFinite(v));
  const rVals = rightS.vals.filter(v => v != null && Number.isFinite(v));
  if (!lVals.length && !rVals.length) {
    container.append(el("div", {class: "empty-state"}, "Ei riittävästi dataa tälle jaksolle."));
    return;
  }
  const maxL = Math.max(1e-4, ...lVals), maxR = Math.max(1e-4, ...rVals);
  const W = 560, H = opts.height || 235, pl = 44, pr = 44, pt = 14, pb = 26;
  const iw = W - pl - pr, ih = H - pt - pb;
  const x = i => pl + (years.length > 1 ? i * (iw / (years.length - 1)) : iw / 2);
  const yL = v => pt + ih - (v / maxL) * ih;
  const yR = v => pt + ih - (v / maxR) * ih;

  const svg = svgEl("svg", {viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": opts.aria || "Kaksiakselinen aikasarja"});
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const yy = pt + ih - frac * ih;
    svg.append(
      svgEl("line", {x1: pl, x2: W - pr, y1: yy, y2: yy, stroke: "var(--line)", "stroke-width": 1}),
      svgEl("text", {x: pl - 6, y: yy + 3, "text-anchor": "end", style: `fill:${leftS.color}`}, fmtNum(maxL * frac, maxL < 1 ? 2 : 1)),
      svgEl("text", {x: W - pr + 6, y: yy + 3, "text-anchor": "start", style: `fill:${rightS.color}`}, fmtNum(maxR * frac, maxR < 1 ? 2 : 1))
    );
  }
  const stepX = Math.max(1, Math.ceil(years.length / 8));
  years.forEach((yr, i) => {
    if (i === years.length - 1 || (i % stepX === 0 && years.length - 1 - i >= 2)) {
      svg.append(svgEl("text", {x: x(i), y: H - 6, "text-anchor": "middle"}, String(yr)));
    }
  });
  [[leftS, yL], [rightS, yR]].forEach(([s, yFn]) => {
    let d = "";
    s.vals.forEach((v, i) => {
      if (v == null) return;
      const prevNull = i === 0 || s.vals[i - 1] == null;
      d += `${prevNull ? "M" : "L"}${x(i).toFixed(1)},${yFn(v).toFixed(1)} `;
    });
    if (d) svg.append(svgEl("path", {d, fill: "none", stroke: s.color, "stroke-width": 2.3, "stroke-linejoin": "round", "stroke-linecap": "round"}));
    s.vals.forEach((v, i) => {
      if (v == null) return;
      svg.append(svgEl("circle", {cx: x(i).toFixed(1), cy: yFn(v).toFixed(1), r: 2.8, fill: s.color},
        svgEl("title", {}, `${s.label} (${years[i]}): ${fmtNum(v, 3)}${s.unit || ""}`)));
    });
    if (legendEl) legendEl.append(el("span", {}, el("i", {class: "swatch", style: `background:${s.color}`}), s.label));
  });
  container.append(svg);
}

/* SVG pinottu pylväskaavio (onnettomuustyypit) */
function renderStackedAccidents(container, legendEl, scopeCc) {
  const series = ACC_TYPES.map(([code, label, color]) => ({
    label, color,
    vals: IDX.years.map((_, yi) => scopeYearVal(code, scopeCc, yi, "abs") || 0)
  }));
  renderStackedBarsSvg(container, legendEl, IDX.years, series, {aria: "Merkittävät onnettomuudet tyypeittäin vuosittain"});
}

/* 1. YLEISKUVA */
async function renderOverview() {
  await ensureTablesForCodes([
    "N00","N01","N02","N03","N04","N05","N06","N07","N19","N20",
    "TK00","PK00","SK00","LK00","UK00","OK00","TK03",
    "TS00","PS00","SS00","LS00","US00","OS00","TS03",
    "I00","C00","C01","C02","C10","C13","C14","C17",
    "T01","TP01","TP02","TP03","T07","T08","T081","T09","T10","T14","T15",
    "R01","R02","R08"
  ]);
  const yi = yearIdx(st.ovYear);
  const prevYi = yi > 0 ? yi - 1 : -1;
  const scope = st.ovScope;
  const win = st.ovWin;
  const wInfo = windowIndices(yi, win);
  const scopeLbl = scope === "EU27" ? "EU-27" : (scope === "ALL" ? "Kaikki maat" : "Suomi (FI)");

  // Scope & window chips
  const sc = $("ovScope"); sc.textContent = "";
  [["EU27","EU-27"],["ALL","Kaikki maat"],["FI","Suomi (FI)"]].forEach(([k, lbl]) => {
    sc.append(el("button", {
      class: "chip", type: "button", "aria-pressed": String(st.ovScope === k),
      onclick: () => { st.ovScope = k; renderOverview(); }
    }, lbl));
  });
  renderWinChips($("ovWin"), st.ovWin, w => { st.ovWin = w; renderOverview(); });

  // KPIs
  const metric = (code, yIdx, w = win) => yIdx < 0 ? null : scopeAgg(code, scope, yIdx, w, "abs");
  const rate = (code, yIdx, norm = "r01", w = win) => yIdx < 0 ? null : scopeAgg(code, scope, yIdx, w, norm);

  const n00 = metric("N00", yi), tk00 = metric("TK00", yi), ts00 = metric("TS00", yi), i00 = metric("I00", yi);
  const pk00 = metric("PK00", yi), ps00 = metric("PS00", yi), sk00 = metric("SK00", yi), ss00 = metric("SS00", yi);
  const rN00 = rate("N00", yi, "r01"), rTk = rate("TK00", yi, "r01"), rPk = rate("PK00", yi, "r02"), rSk = rate("SK00", yi, "r01b");
  const fwsi = fwsiAt(scope, yi, win);

  $("picLabel").textContent = `ERA CSI · ${scopeLbl} · ${wInfo.label}`;
  $("picTitle").textContent = win === 1
    ? `${st.ovYear}: ${fmtNum(n00, 0)} merkittävää onnettomuutta (${scopeLbl})`
    : `${wInfo.label}: ${fmtNum(n00, 1)} onnettomuutta / v. (${scopeLbl})`;
  $("picText").className = "";
  $("picText").textContent =
    `${win === 1 ? `Vuonna ${st.ovYear}` : `Jaksolla ${wInfo.y0}–${wInfo.y1} keskimäärin vuodessa`} tilastoitiin ` +
    `${fmtNum(tk00, win === 1 ? 0 : 1)} kuollutta (${fmtNum(rTk, 3)} / milj. junakm) ja ` +
    `${fmtNum(ts00, win === 1 ? 0 : 1)} vakavasti loukkaantunutta (FWSI ${fmtNum(fwsi, 3)} / milj. junakm). ` +
    `Matkustajakuolleisuus oli ${fmtNum(rPk, 3)} / mrd. henkilökm ja henkilöstökuolleisuus ${fmtNum(rSk, 2)} / mrd. junakm.`;

  const kpis = $("kpis"); kpis.textContent = "";
  const dec0 = win === 1 ? 0 : 1;
  const cards = [
    ["Merkittävät onnettomuudet", n00, "N00", rN00 != null ? `${fmtNum(rN00, 3)} / milj. junakm` : ""],
    ["Kuolleet (kaikki)", tk00, "TK00", rTk != null ? `${fmtNum(rTk, 3)} / milj. junakm` : "", null, TK00_HELP],
    ["Vakavasti loukkaantuneet", ts00, "TS00", fwsi != null ? `FWSI ${fmtNum(fwsi, 3)} / milj. junakm` : "", null, FWSI_HELP],
    ["Matkustajat (kuol. / loukk.)", null, null, rPk != null ? `${fmtNum(rPk, 3)} kuol. / mrd. hkm` : "", `${fmtNum(pk00, dec0)} / ${fmtNum(ps00, dec0)}`],
    ["Henkilöstö (kuol. / loukk.)", null, null, rSk != null ? `${fmtNum(rSk, 2)} kuol. / mrd. junakm` : "", `${fmtNum(sk00, dec0)} / ${fmtNum(ss00, dec0)}`],
    ["Ennakkotapaukset", i00, "I00", rate("I00", yi, "r01") != null ? `${fmtNum(rate("I00", yi, "r01"), 2)} / milj. junakm` : ""]
  ];
  cards.forEach(([label, val, code, sub2, customVal, sub2Tip]) => {
    let dTxt = "", dCls = "delta";
    if (win === 1 && code && val != null && prevYi >= 0) {
      const prev = metric(code, prevYi, 1);
      if (prev != null && prev > 0) {
        const pct = ((val - prev) / prev) * 100;
        dTxt = `${pct >= 0 ? "+" : "−"}${fmtNum(Math.abs(pct), 1)} % ed. vuoteen`;
        dCls += pct <= 0 ? " good" : " bad";
      }
    } else if (win > 1 && code) {
      dTxt = `${wInfo.y0}–${wInfo.y1} keskiarvo / v.`;
    }
    kpis.append(el("div", {class: "kpi"},
      el("b", {}, customVal != null ? customVal : fmtNum(val, dec0)),
      el("span", {}, label),
      dTxt ? el("span", {class: dCls}, dTxt) : null,
      sub2 ? el("span", {class: sub2Tip ? "delta hint" : "delta", title: sub2Tip || null}, sub2) : null
    ));
  });

  // Teemavalitsin
  const thBox = $("ovTheme"); thBox.textContent = "";
  OV_THEMES.forEach(([k, lbl]) => {
    thBox.append(el("button", {
      class: "chip", type: "button", "aria-pressed": String(st.ovTheme === k),
      onclick: () => { st.ovTheme = k; renderOverview(); }
    }, lbl));
  });
  renderOverviewTheme(scope, yi, win, wInfo, scopeLbl);

  // Kartta (tukee myös 1/3/5/10 v. keskiarvoa ja FWSI:tä)
  const mapCode = st.mapInd;
  const disableMapNorm = mapCode === "FWSI" || mapCode === "T01";
  $("mapNorm").disabled = disableMapNorm;
  const effMapNorm = mapCode === "T01" ? "abs" : (mapCode === "FWSI" ? "r01" : st.mapNorm);
  const valsByCc = {};
  IDX.countries.forEach(c => {
    valsByCc[c.code] = mapCode === "FWSI" ? fwsiAt(c.code, yi, win) : aggVal(mapCode, c.code, yi, win, effMapNorm);
  });
  const posVals = Object.values(valsByCc).filter(v => v != null && v > 0);
  const maxMap = Math.max(1e-6, ...posVals);
  const box = $("tiles"); box.textContent = "";
  const mapUnit = mapCode === "FWSI" ? " / milj. junakm" : (mapCode === "T01" ? " %" : normLabel(effMapNorm));
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 8; c++) {
      const t = TILES.find(x => x[1] === c && x[2] === r);
      if (!t) { box.append(el("div", {"aria-hidden": "true"})); continue; }
      const cc = t[0], v = valsByCc[cc];
      const lvl = v != null && v > 0 ? Math.min(4, Math.max(1, Math.ceil((v / maxMap) * 4))) : (v === 0 ? 1 : 0);
      const disp = v == null ? "" : (mapCode === "T01" ? `${fmtNum(v, 0)}%` : (effMapNorm === "abs" && mapCode !== "FWSI" ? fmtCompact(v) : fmtNum(v, v >= 10 ? 1 : 2)));
      const b = el("button", {
        type: "button",
        class: `tile h${lvl}` + (cc === "FI" ? " fi" : "") + (v == null ? " empty" : ""),
        title: `${countryName(cc)} (${wInfo.label}): ${v == null ? "ei dataa" : fmtNum(v) + mapUnit}`,
        style: lvl ? `background:var(--heat${lvl})` : "",
        onclick: () => {
          if (cc === "FI") { goTab("suomi"); return; }
          if (!st.cmpCountries.includes(cc)) st.cmpCountries = ["FI", cc, ...st.cmpCountries.filter(x => x !== "FI" && x !== cc)].slice(0, 5);
          goTab("vertailu");
        }
      }, el("span", {class: "cc"}, cc), disp ? el("span", {class: "n"}, disp) : null);
      box.append(b);
    }
  }
  const mapSub = $("mapSub");
  const mapTitleMap = {
    N00: "Merkittävät onnettomuudet", TK00: "Kuolleet", FWSI: "FWSI",
    PK00: "Matkustajakuolemat", SK00: "Henkilöstökuolemat", TS00: "Vakavasti loukkaantuneet",
    N03: "Tasoristeysonnettomuudet", I00: "Ennakkotapaukset", T01: "ATP-kattavuus"
  };
  mapSub.textContent = `${mapTitleMap[mapCode] || mapCode} · ${wInfo.label}${mapUnit}`;
  mapSub.title = mapCode === "FWSI" ? FWSI_HELP : "";
  mapSub.classList.toggle("hint", mapCode === "FWSI");

  // Onnettomuustrendi
  $("ovTrendTitle").textContent = `Merkittävät onnettomuudet tyypeittäin (${scopeLbl})`;
  $("ovTrendScope").textContent = `${IDX.years[0]}–${IDX.years[IDX.years.length - 1]}`;
  renderStackedAccidents($("ovTrend"), $("ovTrendLegend"), scope);
}

/* Yleiskuvan teemakaaviot */
function renderOverviewTheme(scope, yi, win, wInfo, scopeLbl) {
  const grid = $("ovThemeGrid");
  grid.textContent = "";
  const yrs = IDX.years;
  const sm = st.ovSmooth;
  const smTxt = sm > 1 ? ` · ${sm} v. liukuva ka.` : "";

  const makePanel = (title, eyebrow, note) => {
    const body = el("div"), leg = el("div", {class: "legend"});
    const p = el("div", {class: "panel"},
      el("header", {}, el("h2", {}, title), el("span", {class: "eyebrow"}, eyebrow)),
      body, leg,
      note ? el("p", {class: "chart-note"}, note) : null
    );
    grid.append(p);
    return [body, leg];
  };

  if (st.ovTheme === "outcomes") {
    const [b1, l1] = makePanel(
      `Pääturvallisuustulokset (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}`,
      "Kuolleet ja vakavasti loukkaantuneet pinottuina pylväinä, merkittävät onnettomuudet viivana. Sisältää luvattomat liikkujat, ei sisällä itsemurhia."
    );
    renderComboBarLineSvg(b1, l1, yrs, [
      {label: "Kuolleet", color: "var(--c2)", vals: yrs.map((_, i) => scopeYearVal("TK00", scope, i, "abs"))},
      {label: "Vakavasti loukkaantuneet", color: "var(--c4)", vals: yrs.map((_, i) => scopeYearVal("TS00", scope, i, "abs"))}
    ], [
      {label: "Merkittävät onnettomuudet", color: "var(--c1)", vals: yrs.map((_, i) => scopeYearVal("N00", scope, i, "abs"))}
    ], {aria: "Pääturvallisuustulokset vuosittain"});

    const [b2, l2] = makePanel(
      `Onnettomuus-, kuolleisuus- ja FWSI-trendit (${scopeLbl})`,
      `Suhteelliset tunnusluvut${smTxt}`,
      "Onnettomuudet, kuolleet ja FWSI per milj. junakm; matkustajakuolemat per mrd. henkilökm. Kuolleet ja FWSI sisältävät luvattomat liikkujat, eivät itsemurhia."
    );
    renderLineSvg(b2, l2, yrs, [
      {label: "Onnettomuudet / milj. junakm", color: "var(--c1)", vals: yrs.map((_, i) => scopeAgg("N00", scope, i, sm, "r01"))},
      {label: "FWSI / milj. junakm", color: "var(--c5)", dashed: true, vals: yrs.map((_, i) => fwsiAt(scope, i, sm))},
      {label: "Kuolleet / milj. junakm", color: "var(--c2)", vals: yrs.map((_, i) => scopeAgg("TK00", scope, i, sm, "r01"))},
      {label: "Matkustajakuolemat / mrd. hkm", color: "var(--c4)", vals: yrs.map((_, i) => scopeAgg("PK00", scope, i, sm, "r02"))}
    ], {height: 230});

    const [b3, l3] = makePanel(
      `Sisäiset vs. ulkoiset merkittävät onnettomuudet (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}${smTxt}`,
      "Ulkoiset: tasoristeys- ja henkilöonnettomuudet. Sisäiset: törmäykset, suistumiset, tulipalot ja muut."
    );
    const sumScopeCodes = (codes, endYi, w) => {
      const {idxs} = windowIndices(endYi, w);
      let tot = 0, n = 0;
      for (const i of idxs) {
        let s = 0, has = false;
        for (const c of codes) { const v = scopeYearVal(c, scope, i, "abs"); if (v != null) { s += v; has = true; } }
        if (has) { tot += s; n++; }
      }
      return n ? tot / n : null;
    };
    renderLineSvg(b3, l3, yrs, [
      {label: "Ulkoiset (tasoristeykset + henkilö)", color: "var(--c2)", bold: true, vals: yrs.map((_, i) => sumScopeCodes(["N03","N04"], i, sm))},
      {label: "Sisäiset (törmäys, suistuminen, palo, muu)", color: "var(--c1)", bold: true, vals: yrs.map((_, i) => sumScopeCodes(["N01","N02","N05","N06"], i, sm))}
    ], {height: 220});

    const [b4] = makePanel(
      `Kuolleet ja loukkaantuneet uhriryhmittäin (${scopeLbl})`,
      wInfo.label,
      "Merkittävien onnettomuuksien uhrit (keskiarvo / v. monivuotisella jaksolla): sisältää luvattomat liikkujat, ei sisällä itsemurhia."
    );
    const vGroups = [
      ["Luvattomat radalla", "UK00", "US00"],
      ["Tasoristeyskäyttäjät", "LK00", "LS00"],
      ["Henkilöstö", "SK00", "SS00"],
      ["Matkustajat", "PK00", "PS00"],
      ["Muut henkilöt", "OK00", "OS00"]
    ].map(([lbl, kC, sC]) => ({
      lbl,
      k: scopeAgg(kC, scope, yi, win, "abs") || 0,
      s: scopeAgg(sC, scope, yi, win, "abs") || 0
    }));
    const maxVg = Math.max(1, ...vGroups.map(g => g.k + g.s));
    const attr = el("div", {class: "attr"});
    vGroups.forEach(g => {
      const tot = g.k + g.s;
      const pk = (g.k / maxVg) * 100, ps = (g.s / maxVg) * 100;
      attr.append(el("div", {class: "attr-row", title: `${g.lbl}: ${fmtNum(g.k, win===1?0:1)} kuollutta, ${fmtNum(g.s, win===1?0:1)} vakavasti loukkaantunutta`},
        el("span", {}, g.lbl),
        el("div", {class: "bar-seg"},
          el("i", {style: `width:${pk.toFixed(1)}%;background:var(--c2)`}),
          el("i", {style: `width:${ps.toFixed(1)}%;background:var(--c4)`})
        ),
        el("span", {class: "mono"}, `${fmtNum(g.k, win===1?0:1)} / ${fmtNum(g.s, win===1?0:1)}`)
      ));
    });
    b4.append(attr, el("div", {class: "legend"},
      el("span", {}, el("i", {class: "swatch", style: "background:var(--c2)"}), "Kuolleet"),
      el("span", {}, el("i", {class: "swatch", style: "background:var(--c4)"}), "Vakavasti loukkaantuneet")
    ));
  } else if (st.ovTheme === "people") {
    const [b1, l1] = makePanel(
      `Henkilöstön kuolemat ja vakavat loukkaantumiset (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}`,
      "Rautatiehenkilöstön ja urakoitsijoiden kuolemat ja vakavat loukkaantumiset vuosittain."
    );
    renderStackedBarsSvg(b1, l1, yrs, [
      {label: "Kuolleet", color: "var(--c2)", vals: yrs.map((_, i) => scopeYearVal("SK00", scope, i, "abs"))},
      {label: "Vakavasti loukkaantuneet", color: "var(--c4)", vals: yrs.map((_, i) => scopeYearVal("SS00", scope, i, "abs"))}
    ], {aria: "Henkilöstön kuolemat ja vakavat loukkaantumiset"});

    const [b2, l2] = makePanel(
      `Matkustajien kuolemat ja vakavat loukkaantumiset (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}`,
      "Matkustajien kuolemat ja vakavat loukkaantumiset vuosittain. Yksittäiset suuronnettomuudet näkyvät piikkeinä."
    );
    renderStackedBarsSvg(b2, l2, yrs, [
      {label: "Kuolleet", color: "var(--c1)", vals: yrs.map((_, i) => scopeYearVal("PK00", scope, i, "abs"))},
      {label: "Vakavasti loukkaantuneet", color: "var(--c3)", vals: yrs.map((_, i) => scopeYearVal("PS00", scope, i, "abs"))}
    ], {aria: "Matkustajien kuolemat ja vakavat loukkaantumiset"});

    const rateWin = sm === 1 ? 3 : sm;
    const [b3, l3] = makePanel(
      `Matkustaja- ja henkilöstökuolleisuus (${scopeLbl})`,
      `Suhteellinen taso · ${rateWin} v. liukuva ka.`,
      "Vasen akseli: matkustajakuolemat / mrd. henkilökm. Oikea akseli: henkilöstökuolemat / mrd. junakm."
    );
    renderDualAxisLineSvg(b3, l3, yrs,
      {label: "Matkustajat / mrd. hkm", color: "var(--c1)", unit: " / mrd. hkm", vals: yrs.map((_, i) => scopeAgg("PK00", scope, i, rateWin, "r02"))},
      {label: "Henkilöstö / mrd. junakm", color: "var(--c2)", unit: " / mrd. junakm", vals: yrs.map((_, i) => scopeAgg("SK00", scope, i, rateWin, "r01b"))}
    );

    const [b4, l4] = makePanel(
      `Matkustajien ja henkilöstön vakavat loukkaantumiset (${scopeLbl})`,
      `Suhteellinen taso · ${rateWin} v. liukuva ka.`,
      "Vasen akseli: matkustajien vakavat loukkaantumiset / mrd. henkilökm. Oikea akseli: henkilöstön vakavat loukkaantumiset / mrd. junakm."
    );
    renderDualAxisLineSvg(b4, l4, yrs,
      {label: "Matkustajat / mrd. hkm", color: "var(--c3)", unit: " / mrd. hkm", vals: yrs.map((_, i) => scopeAgg("PS00", scope, i, rateWin, "r02"))},
      {label: "Henkilöstö / mrd. junakm", color: "var(--c4)", unit: " / mrd. junakm", vals: yrs.map((_, i) => scopeAgg("SS00", scope, i, rateWin, "r01b"))}
    );
  } else if (st.ovTheme === "lc") {
    const [b1, l1] = makePanel(
      `Tasoristeysonnettomuudet ja uhrit (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}`,
      "Kuolleet ja vakavasti loukkaantuneet pylväinä, tasoristeysonnettomuudet viivana."
    );
    renderComboBarLineSvg(b1, l1, yrs, [
      {label: "Kuolleet", color: "var(--c2)", vals: yrs.map((_, i) => scopeYearVal("TK03", scope, i, "abs"))},
      {label: "Vakavasti loukkaantuneet", color: "var(--c4)", vals: yrs.map((_, i) => scopeYearVal("TS03", scope, i, "abs"))}
    ], [
      {label: "Tasoristeysonnettomuudet", color: "var(--c1)", vals: yrs.map((_, i) => scopeYearVal("N03", scope, i, "abs"))}
    ]);

    const [b2, l2] = makePanel(
      `Tasoristeykset suojaustyypeittäin (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}`,
      "Passiiviset (vartioimattomat) vs. aktiiviset tasoristeykset suojausluokittain."
    );
    renderStackedBarsSvg(b2, l2, yrs, [
      {label: "Passiiviset", color: "var(--c2)", vals: yrs.map((_, i) => scopeYearVal("T14", scope, i, "abs"))},
      {label: "Automaattinen varoitus", color: "var(--c4)", vals: yrs.map((_, i) => scopeYearVal("T07", scope, i, "abs"))},
      {label: "Automaattinen puomi/suojaus", color: "var(--c1)", vals: yrs.map((_, i) => (scopeYearVal("T081", scope, i, "abs") || 0) + (scopeYearVal("T08", scope, i, "abs") || 0) + (scopeYearVal("T09", scope, i, "abs") || 0))},
      {label: "Rata- ja tiesuojattu", color: "var(--ok)", vals: yrs.map((_, i) => scopeYearVal("T10", scope, i, "abs"))},
      {label: "Manuaalinen", color: "var(--c5)", vals: yrs.map((_, i) => scopeYearVal("T15", scope, i, "abs"))}
    ]);

    const [b3, l3] = makePanel(
      `Itsemurhat ja luvattomien kuolemat (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}${smTxt}`,
      "Itsemurhat raportoidaan erillään merkittävistä onnettomuuksista; luvattomat liikkujat sisältyvät onnettomuuskuolemiin."
    );
    renderLineSvg(b3, l3, yrs, [
      {label: "Itsemurhat", color: "var(--c4)", bold: true, vals: yrs.map((_, i) => scopeAgg("N07", scope, i, sm, "abs"))},
      {label: "Luvattomat radalla", color: "var(--c2)", bold: true, vals: yrs.map((_, i) => scopeAgg("UK00", scope, i, sm, "abs"))}
    ], {height: 220});

    const [b4, l4] = makePanel(
      `Vaarallisten aineiden (TDG) onnettomuudet (${scopeLbl})`,
      `${yrs[0]}–${yrs[yrs.length - 1]}`,
      "Onnettomuudet, joissa mukana vaarallisia aineita kuljettava yksikkö (päästöllä / ilman päästöä)."
    );
    renderStackedBarsSvg(b4, l4, yrs, [
      {label: "Ainepäästöllä", color: "var(--c2)", vals: yrs.map((_, i) => scopeYearVal("N20", scope, i, "abs"))},
      {label: "Ilman päästöä", color: "var(--c1)", vals: yrs.map((_, i) => scopeYearVal("N19", scope, i, "abs"))}
    ]);
  } else if (st.ovTheme === "costs") {
    const [b1] = makePanel(
      `Onnettomuuksien kustannukset maittain (milj. €)`,
      wInfo.label,
      "Kuolemat, vakavat loukkaantumiset, aineelliset vahingot, myöhästymiset ja ympäristövahingot."
    );
    const cRows = IDX.countries.map(c => {
      const c1 = (aggVal("C01", c.code, yi, win, "abs") || 0) / 1e6;
      const c2 = (aggVal("C02", c.code, yi, win, "abs") || 0) / 1e6;
      const c3 = (aggVal("C13", c.code, yi, win, "abs") || 0) / 1e6;
      const c4 = (aggVal("C14", c.code, yi, win, "abs") || 0) / 1e6;
      const c5 = (aggVal("C17", c.code, yi, win, "abs") || 0) / 1e6;
      const tot = c1 + c2 + c3 + c4 + c5;
      return {cc: c.code, name: c.name, segs: [c1, c2, c3, c4, c5], tot};
    }).filter(r => r.tot > 0).sort((a, b) => b.tot - a.tot).slice(0, 16);
    const maxC = Math.max(1, ...cRows.map(r => r.tot));
    const cCols = ["var(--c2)","var(--c4)","var(--c5)","var(--c1)","var(--ok)"];
    const cAttr = el("div", {class: "attr"});
    cRows.forEach(r => {
      cAttr.append(el("div", {class: "attr-row" + (r.cc === "FI" ? " fi" : ""), title: `${r.name}: ${fmtNum(r.tot, 1)} M€`},
        el("span", {}, `${r.cc} · ${r.name}`),
        el("div", {class: "bar-seg"}, r.segs.map((v, j) => v > 0 ? el("i", {style: `width:${((v / maxC) * 100).toFixed(1)}%;background:${cCols[j]}`}) : null)),
        el("span", {class: "mono"}, `${fmtNum(r.tot, 1)} M€`)
      ));
    });
    b1.append(cAttr, el("div", {class: "legend"},
      ...[["Kuolemat",cCols[0]],["Loukkaantumiset",cCols[1]],["Aineelliset",cCols[2]],["Myöhästymiset",cCols[3]],["Ympäristö",cCols[4]]]
        .map(([lbl, col]) => el("span", {}, el("i", {class: "swatch", style: `background:${col}`}), lbl))
    ));

    const [b2] = makePanel(
      `Kulunvalvontajärjestelmien (ATP) kattavuus (%)`,
      `Vuosi ${st.ovYear}`,
      "Erittely kulunvalvonnan tason mukaan. Jos maa ei ole eritellyt tasoja (esim. Suomi), näytetään kokonais-ATP-kattavuus."
    );
    const tRows = IDX.countries.map(c => {
      const p1 = rawVal("TP01", c.code, yi) || 0;
      const p2 = rawVal("TP02", c.code, yi) || 0;
      const p3 = rawVal("TP03", c.code, yi) || 0;
      const t01 = rawVal("T01", c.code, yi);
      const sumP = p1 + p2 + p3;
      const useFallback = sumP < 1 && t01 != null && t01 > 0;
      const tot = useFallback ? t01 : Math.min(100, sumP);
      return {cc: c.code, name: c.name, p1, p2, p3, t01: useFallback ? t01 : 0, tot};
    }).filter(r => r.tot > 0).sort((a, b) => b.tot - a.tot).slice(0, 18);
    const tAttr = el("div", {class: "attr"});
    tRows.forEach(r => {
      tAttr.append(el("div", {class: "attr-row" + (r.cc === "FI" ? " fi" : ""), title: `${r.name}: ${fmtNum(r.tot, 1)} %`},
        el("span", {}, `${r.cc} · ${r.name}`),
        el("div", {class: "bar-seg"},
          r.t01 > 0
            ? el("i", {style: `width:${Math.min(100, r.t01).toFixed(1)}%;background:var(--c1)`})
            : [
                r.p3 > 0 ? el("i", {style: `width:${Math.min(100, r.p3).toFixed(1)}%;background:var(--ok)`}) : null,
                r.p2 > 0 ? el("i", {style: `width:${Math.min(100, r.p2).toFixed(1)}%;background:var(--c3)`}) : null,
                r.p1 > 0 ? el("i", {style: `width:${Math.min(100, r.p1).toFixed(1)}%;background:var(--c4)`}) : null
              ]
        ),
        el("span", {class: "mono"}, `${fmtNum(r.tot, 1)} %`)
      ));
    });
    b2.append(tAttr, el("div", {class: "legend"},
      el("span", {}, el("i", {class: "swatch", style: "background:var(--ok)"}), "Nopeusvalvonta"),
      el("span", {}, el("i", {class: "swatch", style: "background:var(--c3)"}), "Automaattinen pysäytys"),
      el("span", {}, el("i", {class: "swatch", style: "background:var(--c4)"}), "Varoitus"),
      el("span", {}, el("i", {class: "swatch", style: "background:var(--c1)"}), "Kokonais-ATP")
    ));
  }
}

/* 2. INDIKAATTORISELAIN */
function matchingIndicators() {
  const q = st.exSearch.trim().toLowerCase();
  return IDX.indicators.filter(ind => {
    if (!q && ind.table !== st.exTable) return false;
    if (q) return ind.code.toLowerCase().includes(q) || ind.label.toLowerCase().includes(q);
    return true;
  });
}

async function renderExplorer() {
  // Table chips
  const tc = $("exTables"); tc.textContent = "";
  IDX.tables.forEach(t => {
    tc.append(el("button", {
      class: "chip", type: "button",
      "aria-pressed": String(!st.exSearch.trim() && st.exTable === t.id),
      onclick: () => {
        st.exSearch = ""; $("exSearch").value = "";
        st.exTable = t.id;
        const first = IDX.indicators.find(x => x.table === t.id);
        if (first) st.exInd = first.code;
        renderExplorer();
      }
    }, `${t.short} (${t.count})`));
  });

  // Indicator dropdown
  const list = matchingIndicators();
  const sel = $("exInd"); sel.textContent = "";
  if (!list.length) {
    sel.append(el("option", {value: ""}, "Ei hakutuloksia"));
    sel.disabled = true;
    $("exRankTitle").textContent = "Maavertailu";
    $("exRankSub").textContent = "";
    $("exRank").textContent = "";
    $("exRank").append(el("div", {class: "empty-state"}, `Hakusanalla ”${st.exSearch.trim()}” ei löytynyt indikaattoreita. Indikaattorien nimet ovat englanniksi (esim. level crossing, SPAD, ATP).`));
    $("exLineTitle").textContent = "Aikasarja maittain";
    $("exLineSub").textContent = "";
    $("exLine").textContent = "";
    $("exLineLegend").textContent = "";
    $("exTableTitle").textContent = "Datataulukko";
    $("exTableSub").textContent = "";
    $("exGrid").textContent = "";
    $("exFlagLegend").textContent = "";
    return;
  }
  sel.disabled = false;
  list.forEach(ind => sel.append(el("option", {value: ind.code}, `${ind.code} — ${ind.label}`)));
  if (!list.some(x => x.code === st.exInd)) st.exInd = list[0].code;
  sel.value = st.exInd;

  const meta = indMeta(st.exInd);
  if (!meta) return;
  await ensureTablesForCodes([meta.code, "R01", "R02", "R03", "R07"]);

  const disableNorm = meta.unit === "pct" || meta.unit === "rate_tkm" || meta.unit === "rate_trk";
  $("exNorm").disabled = disableNorm;
  const effNorm = disableNorm ? "abs" : st.exNorm;
  const y0 = Math.min(st.exY0, st.exY1), y1 = Math.max(st.exY0, st.exY1);
  const yIdxs = [];
  const yearsSlice = [];
  IDX.years.forEach((yr, i) => { if (yr >= y0 && yr <= y1) { yIdxs.push(i); yearsSlice.push(yr); } });

  // 1) Ranking bar chart
  const lastYi = yIdxs[yIdxs.length - 1];
  const winMap = {avg3: 3, avg5: 5, avg10: 10};
  const rankRows = IDX.countries.map(c => {
    const vals = yIdxs.map(yi => normVal(meta.code, c.code, yi, effNorm)).filter(v => v != null);
    let score = null;
    if (st.exRankMode === "last") score = normVal(meta.code, c.code, lastYi, effNorm);
    else if (winMap[st.exRankMode]) score = aggVal(meta.code, c.code, lastYi, winMap[st.exRankMode], effNorm);
    else if (st.exRankMode === "avg" && vals.length) score = vals.reduce((a, b) => a + b, 0) / vals.length;
    else if (st.exRankMode === "sum" && vals.length) score = vals.reduce((a, b) => a + b, 0);
    return {cc: c.code, name: c.name, val: score};
  }).filter(r => r.val != null).sort((a, b) => b.val - a.val);

  const maxR = Math.max(1e-6, ...rankRows.map(r => Math.abs(r.val)));
  const medR = median(rankRows.map(r => r.val));
  const rk = $("exRank"); rk.textContent = "";
  const wMode = winMap[st.exRankMode];
  const modeTxt = wMode
    ? windowIndices(lastYi, wMode).label
    : {last: `vuosi ${y1}`, avg: `ka. ${y0}–${y1}`, sum: `summa ${y0}–${y1}`}[st.exRankMode];
  $("exRankTitle").textContent = `${meta.code} maittain`;
  $("exRankSub").textContent = `${modeTxt}${normLabel(effNorm)}` + (medR != null ? ` · mediaani ${fmtNum(medR)}` : "");

  if (!rankRows.length) {
    rk.append(el("div", {class: "empty-state"}, "Ei arvoja tälle valinnalle."));
  } else {
    rankRows.forEach(r => {
      const pct = Math.max(0, Math.min(100, (Math.abs(r.val) / maxR) * 100));
      rk.append(el("button", {
        type: "button",
        class: "attr-row click" + (r.cc === "FI" ? " fi" : ""),
        title: `${r.name}: ${fmtNum(r.val)}${normLabel(effNorm)} (klikkaa lisätäksesi aikasarjaan)`,
        onclick: () => {
          if (st.exCountries.includes(r.cc)) st.exCountries = st.exCountries.filter(x => x !== r.cc);
          else st.exCountries = [...st.exCountries.slice(-5), r.cc];
          renderExplorer();
        }
      },
        el("span", {}, `${r.cc} · ${r.name}`),
        el("div", {class: "bar"}, el("i", {style: `width:${pct.toFixed(1)}%;background:${r.cc === "FI" ? "var(--fi)" : "var(--accent)"}`})),
        el("span", {class: "mono"}, fmtNum(r.val))
      ));
    });
  }

  // 2) Multi-country time series
  const pr = $("exPresets"); pr.textContent = "";
  PRESET_GROUPS.forEach(([lbl, ccs]) => {
    pr.append(el("button", {
      class: "chip", type: "button",
      onclick: () => { st.exCountries = ccs.slice(); renderExplorer(); }
    }, lbl));
  });
  const ccBox = $("exCountries"); ccBox.textContent = "";
  st.exCountries.forEach((cc, i) => {
    ccBox.append(el("button", {
      class: "chip", type: "button", "aria-pressed": "true",
      onclick: () => { st.exCountries = st.exCountries.filter(x => x !== cc); renderExplorer(); }
    }, el("i", {style: `background:${LINE_COLORS[i % LINE_COLORS.length]}`}), `${cc} ✕`));
  });

  const exSm = st.exSmooth;
  const series = st.exCountries.map((cc, i) => ({
    label: `${cc} (${countryName(cc)})`,
    color: cc === "FI" ? "var(--fi)" : LINE_COLORS[i % LINE_COLORS.length],
    bold: cc === "FI",
    vals: yIdxs.map(yi => aggVal(meta.code, cc, yi, exSm, effNorm)),
    flags: st.exFlags && exSm === 1 ? yIdxs.map(yi => flagOf(meta.code, cc, yi)) : null
  }));
  // Lisää Euroopan mediaani vertailuviivaksi
  series.push({
    label: "Euroopan mediaani",
    color: "var(--muted)",
    dashed: true,
    vals: yIdxs.map(yi => median(IDX.countries.map(c => aggVal(meta.code, c.code, yi, exSm, effNorm))))
  });

  $("exLineTitle").textContent = `Aikasarja · ${meta.code}`;
  $("exLineSub").textContent = `${meta.label}${normLabel(effNorm)}${exSm > 1 ? ` · ${exSm} v. liukuva ka.` : ""}`;
  renderLineSvg($("exLine"), $("exLineLegend"), yearsSlice, series, {unitSuffix: normLabel(effNorm)});

  // 3) Matrix table + CSV/TSV export
  $("exTableTitle").textContent = `Datataulukko · ${meta.code}`;
  $("exTableSub").textContent = `${meta.label} (${y0}–${y1}${normLabel(effNorm)})`;
  const tbl = $("exGrid"); tbl.textContent = "";
  const thead = el("thead");
  const hr = el("tr");
  hr.append(el("th", {onclick: () => { st.exSortCol = "cc"; st.exSortDir *= -1; renderExplorer(); }}, "Maa"));
  yearsSlice.forEach(yr => {
    hr.append(el("th", {onclick: () => { st.exSortCol = yr; st.exSortDir = st.exSortCol === yr ? -st.exSortDir : -1; renderExplorer(); }}, String(yr)));
  });
  thead.append(hr);
  tbl.append(thead);

  const tableData = IDX.countries.map(c => ({
    cc: c.code,
    name: c.name,
    vals: yIdxs.map(yi => normVal(meta.code, c.code, yi, effNorm)),
    flags: yIdxs.map(yi => flagOf(meta.code, c.code, yi))
  }));
  tableData.sort((a, b) => {
    if (st.exSortCol === "cc") return a.name.localeCompare(b.name, "fi") * st.exSortDir;
    const colIdx = st.exSortCol === "last" ? yearsSlice.length - 1 : yearsSlice.indexOf(st.exSortCol);
    const av = colIdx >= 0 ? a.vals[colIdx] : null;
    const bv = colIdx >= 0 ? b.vals[colIdx] : null;
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return (av - bv) * st.exSortDir;
  });

  const tbody = el("tbody");
  tableData.forEach(r => {
    const tr = el("tr", {class: r.cc === "FI" ? "fi" : ""});
    tr.append(el("th", {scope: "row"}, `${r.cc} · ${r.name}`));
    r.vals.forEach((v, idx) => {
      const flg = st.exFlags ? r.flags[idx] : null;
      const safeFlg = safeFlagKey(flg);
      const tip = safeFlg && IDX.flags[safeFlg] ? `${r.name} ${yearsSlice[idx]}: ${IDX.flags[safeFlg].label}` : null;
      tr.append(el("td", {class: "num" + (safeFlg ? ` flag-${safeFlg}` : ""), title: tip}, fmtNum(v)));
    });
    tbody.append(tr);
  });
  tbl.append(tbody);

  const flLeg = $("exFlagLegend"); flLeg.textContent = "";
  if (st.exFlags) {
    Object.entries(IDX.flags).forEach(([k, info]) => {
      const sk = safeFlagKey(k);
      if (sk) flLeg.append(el("span", {}, el("i", {class: "swatch", style: `background:var(--f-${sk})`}), info.label));
    });
  }

  // Export handlers (kaavainjektiosuojattu ja RFC-lainattu)
  const safeCell = (val, sep) => {
    if (val == null) return "";
    if (typeof val === "number") return Number.isFinite(val) ? String(val) : "";
    let s = String(val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (s.includes(sep) || s.includes('"') || s.includes("\n") || s.includes("\r")) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  };
  const buildDelim = sep => {
    const lines = [["Koodi","Maa", ...yearsSlice].map(c => safeCell(c, sep)).join(sep)];
    tableData.forEach(r => {
      lines.push([safeCell(r.cc, sep), safeCell(r.name, sep), ...r.vals.map(v => safeCell(v, sep))].join(sep));
    });
    return lines.join("\n");
  };
  $("btnCsv").onclick = () => {
    const blob = new Blob(["\uFEFF" + buildDelim(";")], {type: "text/csv;charset=utf-8"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const safeCode = String(meta.code).replace(/[^A-Za-z0-9._-]/g, "_");
    a.download = `safetypulse-${safeCode}-${y0}-${y1}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $("btnTsv").onclick = async () => {
    try {
      await navigator.clipboard.writeText(buildDelim("\t"));
      const b = $("btnTsv");
      b.textContent = "Kopioitu!";
      setTimeout(() => { b.textContent = "Kopioi Exceliin"; }, 1500);
    } catch (e) {}
  };
}

/* 3. MAAVERTAILU */
async function renderCompare() {
  await ensureTablesForCodes([
    "N00","N03","N07","TK00","PK00","SK00","UK00","TS00","PS00","SS00",
    "I00","T01","T02","R01","R02","C00","C10"
  ]);
  const pr = $("cmpPresets"); pr.textContent = "";
  PRESET_GROUPS.forEach(([lbl, ccs]) => {
    pr.append(el("button", {class: "chip", type: "button", onclick: () => { st.cmpCountries = ccs.slice(); renderCompare(); }}, lbl));
  });
  renderWinChips($("cmpWin"), st.cmpWin, w => { st.cmpWin = w; renderCompare(); });

  const ccBox = $("cmpCountries"); ccBox.textContent = "";
  IDX.countries.forEach(c => {
    const on = st.cmpCountries.includes(c.code);
    ccBox.append(el("button", {
      class: "chip", type: "button", "aria-pressed": String(on),
      disabled: !on && st.cmpCountries.length >= 6,
      onclick: () => {
        if (on && st.cmpCountries.length > 1) st.cmpCountries = st.cmpCountries.filter(x => x !== c.code);
        else if (!on && st.cmpCountries.length < 6) st.cmpCountries = [...st.cmpCountries, c.code];
        renderCompare();
      }
    }, c.code));
  });

  const yi = yearIdx(st.cmpYear);
  const win = st.cmpWin;
  const sm = st.cmpSmooth;
  const wInfo = windowIndices(yi, win);
  const smTxt = sm > 1 ? ` · ${sm} v. liukuva ka.` : "";

  $("cmpTableSub").textContent = `${wInfo.label} · ${st.cmpCountries.map(countryName).join(", ")}`;
  const suicTrespRate = cc => {
    const {idxs} = windowIndices(yi, win);
    let num = 0, den = 0;
    for (const i of idxs) {
      const n7 = rawVal("N07", cc, i), uk = rawVal("UK00", cc, i), r1 = rawVal("R01", cc, i);
      if ((n7 != null || uk != null) && r1 != null && r1 > 0) { num += (n7 || 0) + (uk || 0); den += r1; }
    }
    return den > 0 ? num / den : null;
  };
  const metrics = [
    ["Merkittävät onnettomuudet / v.", cc => aggVal("N00", cc, yi, win, "abs")],
    ["Onnettomuudet / milj. junakm", cc => aggVal("N00", cc, yi, win, "r01")],
    ["Kuolleet yhteensä / v.", cc => aggVal("TK00", cc, yi, win, "abs"), TK00_HELP],
    ["Kuolleet / milj. junakm", cc => aggVal("TK00", cc, yi, win, "r01"), TK00_HELP],
    ["FWSI / milj. junakm", cc => fwsiAt(cc, yi, win), FWSI_HELP],
    ["Vakavasti loukkaantuneet / v.", cc => aggVal("TS00", cc, yi, win, "abs")],
    ["Matkustajakuolemat (jakso yht.)", cc => aggSum("PK00", cc, yi, win)],
    ["Matkustajakuolemat / mrd. hkm", cc => aggVal("PK00", cc, yi, win, "r02")],
    ["Matkustajien loukkaantumiset (jakso yht.)", cc => aggSum("PS00", cc, yi, win)],
    ["Matkustajien loukkaantumiset / mrd. hkm", cc => aggVal("PS00", cc, yi, win, "r02")],
    ["Henkilöstökuolemat (jakso yht.)", cc => aggSum("SK00", cc, yi, win)],
    ["Henkilöstökuolemat / mrd. junakm", cc => aggVal("SK00", cc, yi, win, "r01b")],
    ["Henkilöstön loukkaantumiset (jakso yht.)", cc => aggSum("SS00", cc, yi, win)],
    ["Henkilöstön loukkaantumiset / mrd. junakm", cc => aggVal("SS00", cc, yi, win, "r01b")],
    ["Tasoristeysonnettomuudet / milj. junakm", cc => aggVal("N03", cc, yi, win, "r01")],
    ["Itsemurhat + luvattomat / milj. junakm", suicTrespRate],
    ["Ennakkotapaukset / v.", cc => aggVal("I00", cc, yi, win, "abs")],
    ["ATP-kattavuus radoilla (%)", cc => aggVal("T01", cc, yi, win, "abs")],
    ["Junakilometrit (milj. / v.)", cc => aggVal("R01", cc, yi, win, "abs")],
    ["Taloudellinen vaikutus (€ / v.)", cc => costAgg(cc, yi, win)]
  ];
  const tbl = $("cmpTable"); tbl.textContent = "";
  const hr = el("tr", {}, el("th", {}, "Mittari"), ...st.cmpCountries.map(cc => el("th", {}, `${cc} · ${countryName(cc)}`)));
  tbl.append(el("thead", {}, hr));
  const tb = el("tbody");
  metrics.forEach(([lbl, fn, tip]) => {
    tb.append(el("tr", {}, el("th", {scope: "row", class: tip ? "hint" : null, title: tip || null}, lbl), ...st.cmpCountries.map(cc => el("td", {class: "num"}, fmtCompact(fn(cc))))));
  });
  tbl.append(tb);

  const mkSeries = (code, norm) => st.cmpCountries.map((cc, i) => ({
    label: cc,
    color: cc === "FI" ? "var(--fi)" : LINE_COLORS[i % LINE_COLORS.length],
    bold: cc === "FI",
    vals: IDX.years.map((_, yIdx) => aggVal(code, cc, yIdx, sm, norm))
  }));
  const mkFwsiSeries = () => st.cmpCountries.map((cc, i) => ({
    label: cc,
    color: cc === "FI" ? "var(--fi)" : LINE_COLORS[i % LINE_COLORS.length],
    bold: cc === "FI",
    vals: IDX.years.map((_, yIdx) => fwsiAt(cc, yIdx, sm))
  }));

  $("cmpSub1").textContent = `Aikasarja${smTxt}`;
  $("cmpSub2").textContent = `Kaikki onnettomuusuhrit${smTxt}`;
  $("cmpSub3").textContent = `Ennakkotapaukset${smTxt}`;
  $("cmpSub4").textContent = `Automaattinen kulunvalvonta${smTxt}`;
  $("cmpSub5").textContent = `Matkustajat${smTxt}`;
  $("cmpSub6").textContent = `Matkustajat${smTxt}`;
  $("cmpSub7").textContent = `Henkilöstö${smTxt}`;
  $("cmpSub8").textContent = `Henkilöstö${smTxt}`;
  $("cmpSub9").textContent = `Tasoristeykset${smTxt}`;
  $("cmpSub10").textContent = `Yhdistetty turvallisuusindeksi${smTxt}`;

  renderLineSvg($("cmpChart1"), $("cmpLeg1"), IDX.years, mkSeries("N00", "r01"), {height: 195, unitSuffix: " / milj. junakm"});
  renderLineSvg($("cmpChart2"), $("cmpLeg2"), IDX.years, mkSeries("TK00", "r01"), {height: 195, unitSuffix: " / milj. junakm"});
  renderLineSvg($("cmpChart5"), $("cmpLeg5"), IDX.years, mkSeries("PK00", "r02"), {height: 195, unitSuffix: " / mrd. hkm"});
  renderLineSvg($("cmpChart6"), $("cmpLeg6"), IDX.years, mkSeries("PS00", "r02"), {height: 195, unitSuffix: " / mrd. hkm"});
  renderLineSvg($("cmpChart7"), $("cmpLeg7"), IDX.years, mkSeries("SK00", "r01b"), {height: 195, unitSuffix: " / mrd. junakm"});
  renderLineSvg($("cmpChart8"), $("cmpLeg8"), IDX.years, mkSeries("SS00", "r01b"), {height: 195, unitSuffix: " / mrd. junakm"});
  renderLineSvg($("cmpChart9"), $("cmpLeg9"), IDX.years, mkSeries("N03", "r01"), {height: 195, unitSuffix: " / milj. junakm"});
  renderLineSvg($("cmpChart3"), $("cmpLeg3"), IDX.years, mkSeries("I00", "r01"), {height: 195, unitSuffix: " / milj. junakm"});
  renderLineSvg($("cmpChart10"), $("cmpLeg10"), IDX.years, mkFwsiSeries(), {height: 195, unitSuffix: " / milj. junakm"});
  renderLineSvg($("cmpChart4"), $("cmpLeg4"), IDX.years, mkSeries("T01", "abs"), {height: 195, unitSuffix: " %"});

  // Kaikkien 29 maan ERA-ranking
  const mKey = st.cmpRankMetric;
  const calcRank = target => {
    if (mKey === "fat_rate") return scopeAgg("TK00", target, yi, win, "r01");
    if (mKey === "pass_fat") return scopeAgg("PK00", target, yi, win, "r02");
    if (mKey === "pass_inj") return scopeAgg("PS00", target, yi, win, "r02");
    if (mKey === "staff_fat") return scopeAgg("SK00", target, yi, win, "r01b");
    if (mKey === "staff_inj") return scopeAgg("SS00", target, yi, win, "r01b");
    if (mKey === "fwsi") return fwsiAt(target, yi, win);
    if (mKey === "lc_rate") return scopeAgg("N03", target, yi, win, "r01");
    if (mKey === "prec_ratio") {
      const i0 = scopeAgg("I00", target, yi, win, "abs"), n0 = scopeAgg("N00", target, yi, win, "abs");
      return i0 != null && n0 != null && n0 > 0 ? i0 / n0 : null;
    }
    if (mKey === "costs") {
      if (target === "EU27") {
        let s = 0, n = 0;
        scopeCountries("EU27").forEach(cc => { const v = costAgg(cc, yi, win); if (v != null) { s += v; n++; } });
        return n ? s / 1e6 : null;
      }
      const v = costAgg(target, yi, win);
      return v != null ? v / 1e6 : null;
    }
    return null;
  };
  const rankMeta = {
    fat_rate: ["Kaikki kuolleet / milj. junakm", " / milj. junakm", 3],
    pass_fat: ["Matkustajakuolemat / mrd. henkilökm", " / mrd. hkm", 3],
    pass_inj: ["Matkustajien vakavat loukkaantumiset / mrd. hkm", " / mrd. hkm", 2],
    staff_fat: ["Henkilöstökuolemat / mrd. junakm", " / mrd. junakm", 2],
    staff_inj: ["Henkilöstön vakavat loukkaantumiset / mrd. junakm", " / mrd. junakm", 2],
    fwsi: ["FWSI / milj. junakm", " / milj. junakm", 3],
    lc_rate: ["Tasoristeysonnettomuudet / milj. junakm", " / milj. junakm", 3],
    prec_ratio: ["Ennakkotapaukset / onnettomuus -suhde", "×", 1],
    costs: ["Onnettomuuksien kustannukset (milj. € / v.)", " M€", 1]
  }[mKey];

  const rows = IDX.countries.map(c => ({cc: c.code, name: c.name, val: calcRank(c.code)})).filter(r => r.val != null);
  const euVal = mKey === "costs" ? null : calcRank("EU27");
  if (euVal != null) rows.push({cc: "EU27", name: "EU-27 (painotettu)", val: euVal, isEu: true});
  rows.sort((a, b) => b.val - a.val);

  const maxV = Math.max(1e-6, ...rows.map(r => r.val));
  $("cmpRankTitle").textContent = rankMeta[0];
  $("cmpRankSub").textContent = `${wInfo.label}${euVal != null ? ` · EU-27: ${fmtNum(euVal, rankMeta[2])}${rankMeta[1]}` : ""}`;
  $("cmpRankNote").textContent =
    "Klikkaa maata lisätäksesi tai poistaaksesi sen rinnakkaisvertailusta. EU-27-rivi on laskettu suoritepainotetusti ERA:n raportointimenetelmällä." +
    (mKey === "fwsi" ? ` ${FWSI_HELP}` : mKey === "fat_rate" ? ` ${TK00_HELP}` : "");
  const rk = $("cmpRank"); rk.textContent = "";
  rows.forEach(r => {
    const pct = Math.max(0, Math.min(100, (r.val / maxV) * 100));
    const cls = "attr-row" + (r.isEu ? " eu" : " click") + (r.cc === "FI" ? " fi" : "");
    rk.append(el(r.isEu ? "div" : "button", {
      type: r.isEu ? null : "button",
      class: cls,
      title: `${r.name}: ${fmtNum(r.val, rankMeta[2])}${rankMeta[1]}`,
      onclick: r.isEu ? null : () => {
        if (st.cmpCountries.includes(r.cc) && st.cmpCountries.length > 1) st.cmpCountries = st.cmpCountries.filter(x => x !== r.cc);
        else if (!st.cmpCountries.includes(r.cc)) st.cmpCountries = [...st.cmpCountries.slice(0, 5), r.cc];
        renderCompare();
      }
    },
      el("span", {}, r.isEu ? r.name : `${r.cc} · ${r.name}`),
      el("div", {class: "bar"}, el("i", {style: `width:${pct.toFixed(1)}%;background:${r.cc === "FI" ? "var(--fi)" : (r.isEu ? "var(--muted)" : "var(--accent)")}`})),
      el("span", {class: "mono"}, `${fmtNum(r.val, rankMeta[2])}`)
    ));
  });
}

/* 4. SUOMI */
async function renderFinland() {
  await ensureTablesForCodes([
    "N00","N01","N02","N03","N04","N05","N06","N07",
    "TK00","PK00","SK00","LK00","UK00","OK00","TK03",
    "TS00","PS00","SS00","LS00","US00","OS00","TS03",
    "I00","I01","I02","I03","I04","I05","I06",
    "T01","T02","T03","T06","R01","R02"
  ]);
  const yi = yearIdx(st.fiYear);
  const win = st.fiWin;
  const sm = st.fiSmooth;
  const wInfo = windowIndices(yi, win);
  const yrs = IDX.years;
  const dec0 = win === 1 ? 0 : 1;

  renderWinChips($("fiWin"), st.fiWin, w => { st.fiWin = w; renderFinland(); });

  const fiRate = aggVal("N00", "FI", yi, win, "r01");
  const euRate = scopeAgg("N00", "EU27", yi, win, "r01");
  const nordics = ["SE","NO","DK"].map(cc => aggVal("N00", cc, yi, win, "r01")).filter(v => v != null);
  const nordAvg = nordics.length ? nordics.reduce((a, b) => a + b, 0) / nordics.length : null;
  const fiFwsi = fwsiAt("FI", yi, win);
  const fiPkRate = aggVal("PK00", "FI", yi, win, "r02");
  const fiSkRate = aggVal("SK00", "FI", yi, win, "r01b");

  $("fiEyebrow").textContent = `Suomi · FI · ${wInfo.label}`;
  $("fiTitle").textContent = win === 1
    ? `Suomi ${st.fiYear}: ${fmtNum(rawVal("N00","FI",yi), 0)} merkittävää onnettomuutta`
    : `Suomi ${wInfo.label}: ${fmtNum(aggVal("N00","FI",yi,win,"abs"), 1)} onnettomuutta / v.`;
  $("fiText").className = "";
  $("fiText").textContent =
    `Suomen suhteellinen onnettomuustaso (${wInfo.label}) oli ${fmtNum(fiRate, 3)} / milj. junakm ` +
    `(EU-27 ${fmtNum(euRate, 3)}, muiden Pohjoismaiden keskiarvo ${fmtNum(nordAvg, 3)}). ` +
    `FWSI-aste oli ${fmtNum(fiFwsi, 3)} / milj. junakm ja liikennesuorite ${fmtNum(aggVal("R01","FI",yi,win,"abs"), 1)} milj. junakm / v.`;

  const fk = $("fiKpis"); fk.textContent = "";
  const fiPkSum = aggSum("PK00", "FI", yi, win), fiPsSum = aggSum("PS00", "FI", yi, win);
  const fiSkSum = aggSum("SK00", "FI", yi, win), fiSsSum = aggSum("SS00", "FI", yi, win);
  [
    ["Merkittävät onnettomuudet", fmtNum(aggVal("N00","FI",yi,win,"abs"), dec0), `${fmtNum(fiRate, 3)} / milj. junakm`],
    ["Kuolleet", fmtNum(aggVal("TK00","FI",yi,win,"abs"), dec0), `${fmtNum(aggVal("TK00","FI",yi,win,"r01"), 3)} / milj. junakm`, TK00_HELP],
    ["Vakavasti loukkaantuneet", fmtNum(aggVal("TS00","FI",yi,win,"abs"), dec0), `FWSI ${fmtNum(fiFwsi, 3)} / milj. junakm`, FWSI_HELP],
    ["Matkustajat (kuol. / loukk.)", `${fmtNum(fiPkSum, 0)} / ${fmtNum(fiPsSum, 0)}`, `${win > 1 ? `${win} v. yht. · ` : ""}${fmtNum(fiPkRate, 3)} kuol. / mrd. hkm`],
    ["Henkilöstö (kuol. / loukk.)", `${fmtNum(fiSkSum, 0)} / ${fmtNum(fiSsSum, 0)}`, `${win > 1 ? `${win} v. yht. · ` : ""}${fmtNum(fiSkRate, 2)} kuol. / mrd. junakm`],
    ["ATP-kattavuus radoilla", `${fmtNum(aggVal("T01","FI",yi,win,"abs"), 1)} %`, "Automaattinen kulunvalvonta"]
  ].forEach(([lbl, val, sub, tip]) => {
    fk.append(el("div", {class: "kpi"},
      el("b", {}, val),
      el("span", {}, lbl),
      el("span", {class: tip ? "delta hint" : "delta", title: tip || null}, sub)
    ));
  });

  // Henkilöstön ja matkustajien kuolemat ja vakavat loukkaantumiset (FI)
  renderStackedBarsSvg($("fiStaff"), $("fiStaffLeg"), yrs, [
    {label: "Henkilöstö, kuolleet", color: "var(--c2)", vals: yrs.map((_, i) => rawVal("SK00","FI",i) || 0)},
    {label: "Henkilöstö, vakavasti loukk.", color: "var(--c4)", vals: yrs.map((_, i) => rawVal("SS00","FI",i) || 0)}
  ], {minMax: 4, aria: "Suomen rautatiehenkilöstön kuolemat ja vakavat loukkaantumiset"});

  renderStackedBarsSvg($("fiPass"), $("fiPassLeg"), yrs, [
    {label: "Matkustajat, kuolleet", color: "var(--c1)", vals: yrs.map((_, i) => rawVal("PK00","FI",i) || 0)},
    {label: "Matkustajat, vakavasti loukk.", color: "var(--c3)", vals: yrs.map((_, i) => rawVal("PS00","FI",i) || 0)}
  ], {minMax: 4, aria: "Suomen matkustajien kuolemat ja vakavat loukkaantumiset"});

  // Pääturvallisuustulokset (FI)
  renderComboBarLineSvg($("fiOutcomes"), $("fiOutcomesLeg"), yrs, [
    {label: "Kuolleet", color: "var(--c2)", vals: yrs.map((_, i) => rawVal("TK00","FI",i))},
    {label: "Vakavasti loukkaantuneet", color: "var(--c4)", vals: yrs.map((_, i) => rawVal("TS00","FI",i))}
  ], [
    {label: "Merkittävät onnettomuudet", color: "var(--fi)", vals: yrs.map((_, i) => rawVal("N00","FI",i))}
  ]);

  // Sisäiset vs. ulkoiset (FI)
  $("fiIntExtSub").textContent = `${yrs[0]}–${yrs[yrs.length - 1]}${sm > 1 ? ` · ${sm} v. liukuva ka.` : ""}`;
  const fiGroupSeries = codes => yrs.map((_, i) => {
    const {idxs} = windowIndices(i, sm);
    let tot = 0, n = 0;
    for (const k of idxs) {
      const v = sumCodesAt(codes, "FI", k);
      if (v != null) { tot += v; n++; }
    }
    return n ? tot / n : null;
  });
  renderLineSvg($("fiIntExt"), $("fiIntExtLeg"), yrs, [
    {label: "Ulkoiset (tasoristeykset + henkilö)", color: "var(--c2)", bold: true, vals: fiGroupSeries(["N03","N04"])},
    {label: "Sisäiset (törmäys, suistuminen, palo, muu)", color: "var(--fi)", bold: true, vals: fiGroupSeries(["N01","N02","N05","N06"])}
  ], {height: 225});

  // Trend: FI vs Nordics avg vs EU-27
  $("fiTrendSub").textContent = `Merkittävät onnettomuudet / milj. junakm${sm > 1 ? ` · ${sm} v. liukuva ka.` : ""}`;
  const fiSeries = [
    {label: "Suomi (FI)", color: "var(--fi)", bold: true, vals: yrs.map((_, i) => aggVal("N00","FI",i,sm,"r01"))},
    {label: "Muut Pohjoismaat (SE/NO/DK ka.)", color: "var(--c3)", vals: yrs.map((_, i) => {
      const a = ["SE","NO","DK"].map(cc => aggVal("N00",cc,i,sm,"r01")).filter(v => v != null);
      return a.length ? a.reduce((x,y) => x+y, 0) / a.length : null;
    })},
    {label: "EU-27 (painotettu)", color: "var(--muted)", dashed: true, vals: yrs.map((_, i) => scopeAgg("N00","EU27",i,sm,"r01"))}
  ];
  renderLineSvg($("fiTrend"), $("fiTrendLeg"), yrs, fiSeries, {unitSuffix: " / milj. junakm"});
  $("fiTypesSub").textContent = `${yrs[0]}–${yrs[yrs.length - 1]}`;
  renderStackedAccidents($("fiTypes"), $("fiTypesLeg"), "FI");

  // Tasoristeysonnettomuudet ja uhrit (FI) + Itsemurhat & luvattomat (FI)
  renderComboBarLineSvg($("fiLc"), $("fiLcLeg"), yrs, [
    {label: "Kuolleet", color: "var(--c2)", vals: yrs.map((_, i) => rawVal("TK03","FI",i))},
    {label: "Vakavasti loukk.", color: "var(--c4)", vals: yrs.map((_, i) => rawVal("TS03","FI",i))}
  ], [
    {label: "Tasoristeysonnettomuudet", color: "var(--fi)", vals: yrs.map((_, i) => rawVal("N03","FI",i))}
  ]);
  $("fiSuicSub").textContent = `${yrs[0]}–${yrs[yrs.length - 1]}${sm > 1 ? ` · ${sm} v. liukuva ka.` : ""}`;
  renderLineSvg($("fiSuic"), $("fiSuicLeg"), yrs, [
    {label: "Itsemurhat", color: "var(--c4)", bold: true, vals: yrs.map((_, i) => aggVal("N07","FI",i,sm,"abs"))},
    {label: "Luvattomat radalla", color: "var(--c2)", bold: true, vals: yrs.map((_, i) => aggVal("UK00","FI",i,sm,"abs"))}
  ], {height: 225});

  // Victims over selected window (default 5y if 1y? No, obey fiWin directly so 1y/3y/5y/10y works consistently!)
  $("fiVictimSub").textContent = win === 1 ? `Vuosi ${st.fiYear}` : `${wInfo.y0}–${wInfo.y1} yhteensä (${wInfo.idxs.length} v.)`;
  const vBox = $("fiVictims"); vBox.textContent = "";
  const vRows = [
    ["Tasoristeyskäyttäjät (kuolleet)", aggSum("LK00","FI",yi,win), "var(--c2)"],
    ["Tasoristeyskäyttäjät (loukk.)", aggSum("LS00","FI",yi,win), "var(--c4)"],
    ["Luvattomat radalla (kuolleet)", aggSum("UK00","FI",yi,win), "var(--c2)"],
    ["Luvattomat radalla (loukk.)", aggSum("US00","FI",yi,win), "var(--c4)"],
    ["Matkustajat (kuolleet)", aggSum("PK00","FI",yi,win), "var(--c1)"],
    ["Matkustajat (loukk.)", aggSum("PS00","FI",yi,win), "var(--c3)"],
    ["Henkilöstö (kuolleet)", aggSum("SK00","FI",yi,win), "var(--c5)"],
    ["Henkilöstö (loukk.)", aggSum("SS00","FI",yi,win), "var(--c6)"]
  ];
  const maxV = Math.max(1, ...vRows.map(r => r[1] || 0));
  vRows.forEach(([lbl, val, col]) => {
    vBox.append(el("div", {class: "attr-row"},
      el("span", {}, lbl),
      el("div", {class: "bar"}, el("i", {style: `width:${((val || 0) / maxV) * 100}%;background:${col}`})),
      el("span", {class: "mono"}, fmtNum(val, 0))
    ));
  });

  $("fiTechSub").textContent = wInfo.label;
  const tBox = $("fiTech"); tBox.textContent = "";
  const precRows = [
    ["Kiskonmurtumat", aggVal("I01","FI",yi,win,"abs"), "var(--c1)"],
    ["Raiteen nurjahdukset", aggVal("I02","FI",yi,win,"abs"), "var(--c4)"],
    ["Opastinviat", aggVal("I03","FI",yi,win,"abs"), "var(--c5)"],
    ["Opastimen ohitukset (SPAD)", aggVal("I04","FI",yi,win,"abs"), "var(--c2)"],
    ["Pyörä- ja akselimurtumat", (aggVal("I05","FI",yi,win,"abs")||0) + (aggVal("I06","FI",yi,win,"abs")||0), "var(--c3)"]
  ];
  const lcRows = [
    ["Tasoristeykset yhteensä", aggVal("T03","FI",yi,win,"abs"), "var(--off)"],
    ["Aktiiviset tasoristeykset", aggVal("T06","FI",yi,win,"abs"), "var(--ok)"]
  ];
  const maxT = Math.max(1, ...precRows.map(r => r[1] || 0));
  const t03Val = Math.max(1, aggVal("T03","FI",yi,win,"abs") || 1);
  tBox.append(el("div", {class: "eyebrow", style: "margin:2px 0 4px"}, "Ennakkotapaukset (kpl / v.)"));
  precRows.forEach(([lbl, val, col]) => {
    tBox.append(el("div", {class: "attr-row"},
      el("span", {}, lbl),
      el("div", {class: "bar"}, el("i", {style: `width:${Math.min(100, ((val || 0) / maxT) * 100)}%;background:${col}`})),
      el("span", {class: "mono"}, fmtNum(val, dec0))
    ));
  });
  tBox.append(el("div", {class: "eyebrow", style: "margin:10px 0 4px;padding-top:8px;border-top:1px solid var(--edge)"}, "Tasoristeykset (kpl)"));
  lcRows.forEach(([lbl, val, col]) => {
    tBox.append(el("div", {class: "attr-row"},
      el("span", {}, lbl),
      el("div", {class: "bar"}, el("i", {style: `width:${Math.min(100, ((val || 0) / t03Val) * 100)}%;background:${col}`})),
      el("span", {class: "mono"}, fmtNum(val, dec0))
    ));
  });
}

/* 5. KORRELAATIOT (HAJONTAKAAVIO) */
const SC_PRESETS = [
  ["Passiiviset tasoristeykset vs. onnettomuudet", "T14", "N031", "abs", 3, "std"],
  ["Itsemurhat + luvattomat (/junakm vs. /ratakm)", "N07", "UK00", "r08", 3, "a22"],
  ["ATP-kattavuus vs. onnettomuusriski", "T01", "N00", "r01", 3, "std"],
  ["Liikennesuorite vs. kuolleet", "R01", "TK00", "abs", 1, "std"],
  ["Ennakkotapaukset vs. onnettomuudet", "I00", "N00", "r01", 5, "std"]
];

async function renderScatter() {
  await ensureTablesForCodes([st.scX, st.scY, "N031", "T14", "N07", "UK00", "R01", "R08"]);
  const pr = $("scPresets"); pr.textContent = "";
  SC_PRESETS.forEach(([lbl, xC, yC, nY, defWin, mode]) => {
    const active = mode === "a22" ? st.scMode === "a22" : (st.scMode === "std" && st.scX === xC && st.scY === yC && st.scNormY === nY);
    pr.append(el("button", {
      class: "chip", type: "button",
      "aria-pressed": String(active),
      onclick: () => {
        st.scMode = mode; st.scX = xC; st.scY = yC; st.scNormY = nY; st.scWin = defWin;
        $("scX").value = xC; $("scY").value = yC; $("scNormY").value = nY;
        renderScatter();
      }
    }, lbl));
  });
  const isComposite = st.scMode === "a22";
  $("scX").disabled = isComposite;
  $("scY").disabled = isComposite;
  $("scNormY").disabled = isComposite;
  if (isComposite) {
    pr.append(el("button", {
      class: "chip", type: "button",
      onclick: () => {
        st.scMode = "std"; st.scX = "T01"; st.scY = "N00"; st.scNormY = "r01";
        $("scX").value = st.scX; $("scY").value = st.scY; $("scNormY").value = st.scNormY;
        renderScatter();
      }
    }, "Muokkaa akseleita"));
  }
  renderWinChips($("scWin"), st.scWin, w => { st.scWin = w; renderScatter(); });

  const yi = yearIdx(st.scYear);
  const win = st.scWin;
  const wInfo = windowIndices(yi, win);

  let pts = [], xAxisLbl = "", yAxisLbl = "", titleTxt = "";
  if (st.scMode === "a22") {
    const {idxs} = wInfo;
    pts = IDX.countries.map(c => {
      let nSum = 0, r1Sum = 0, r8Sum = 0;
      for (const i of idxs) {
        const n7 = rawVal("N07", c.code, i), uk = rawVal("UK00", c.code, i);
        const r1 = rawVal("R01", c.code, i), r8 = rawVal("R08", c.code, i);
        if ((n7 != null || uk != null) && r1 > 0 && r8 > 0) {
          nSum += (n7 || 0) + (uk || 0);
          r1Sum += r1;
          r8Sum += r8;
        }
      }
      return {cc: c.code, name: c.name, x: r1Sum > 0 ? nSum / r1Sum : null, y: r8Sum > 0 ? nSum / r8Sum : null};
    }).filter(p => p.x != null && p.y != null);
    xAxisLbl = "Itsemurhat + luvattomat / milj. junakm";
    yAxisLbl = "Itsemurhat + luvattomat / ratakm";
    titleTxt = `Itsemurhat ja luvattomien kuolemat (${wInfo.label})`;
  } else {
    pts = IDX.countries.map(c => ({
      cc: c.code, name: c.name,
      x: aggVal(st.scX, c.code, yi, win, "abs"),
      y: aggVal(st.scY, c.code, yi, win, st.scNormY)
    })).filter(p => p.x != null && p.y != null);
    const shortLbl = m => m ? (m.label.length > 52 ? m.label.slice(0, 50).replace(/\s+\S*$/, "") + "…" : m.label) : "";
    const mx = indMeta(st.scX), my = indMeta(st.scY);
    xAxisLbl = `${st.scX}: ${shortLbl(mx)}`;
    yAxisLbl = `${st.scY}: ${shortLbl(my)}${normLabel(st.scNormY)}`;
    titleTxt = `${st.scX} vs. ${st.scY}${normLabel(st.scNormY)} (${wInfo.label})`;
  }

  const box = $("scPlot"); box.textContent = "";
  $("scTitle").textContent = titleTxt;

  // Pearson r, R^2 ja lineaarinen regressio
  let rTxt = `${pts.length} maata`;
  let slope = null, intercept = null;
  if (pts.length >= 3) {
    const meanX = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const meanY = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    let num = 0, dx2 = 0, dy2 = 0;
    pts.forEach(p => { const dx = p.x - meanX, dy = p.y - meanY; num += dx * dy; dx2 += dx * dx; dy2 += dy * dy; });
    if (dx2 > 0 && dy2 > 0) {
      const r = num / Math.sqrt(dx2 * dy2);
      slope = num / dx2;
      intercept = meanY - slope * meanX;
      rTxt += ` · Pearson r = ${fmtNum(r, 2)} · R² = ${fmtNum(r * r, 2)}`;
    }
  }
  $("scStats").textContent = rTxt;

  if (pts.length < 2) {
    box.append(el("div", {class: "empty-state"}, "Liian vähän maita, joilla on arvo molemmille muuttujille valitulla jaksolla."));
    return;
  }

  const W = 760, H = 360, pl = 56, prM = 24, ptM = 20, pb = 42;
  const iw = W - pl - prM, ih = H - ptM - pb;
  const minX = Math.min(0, ...pts.map(p => p.x)), maxX = Math.max(...pts.map(p => p.x), 1e-6);
  const minY = Math.min(0, ...pts.map(p => p.y)), maxY = Math.max(...pts.map(p => p.y), 1e-6);
  const sx = v => pl + ((v - minX) / ((maxX - minX) || 1)) * iw;
  const sy = v => ptM + ih - ((v - minY) / ((maxY - minY) || 1)) * ih;

  const svg = svgEl("svg", {viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Maiden välinen hajontakaavio"});
  for (let i = 0; i <= 4; i++) {
    const vx = minX + ((maxX - minX) * i) / 4;
    const vy = minY + ((maxY - minY) * i) / 4;
    svg.append(
      svgEl("line", {x1: pl, x2: W - prM, y1: sy(vy), y2: sy(vy), stroke: "var(--line)", "stroke-width": 1}),
      svgEl("text", {x: pl - 8, y: sy(vy) + 3, "text-anchor": "end"}, fmtCompact(vy)),
      svgEl("line", {x1: sx(vx), x2: sx(vx), y1: ptM, y2: H - pb, stroke: "var(--edge)", "stroke-width": 1}),
      svgEl("text", {x: sx(vx), y: H - pb + 14, "text-anchor": "middle"}, fmtCompact(vx))
    );
  }
  svg.append(
    svgEl("text", {x: pl + iw / 2, y: H - 6, "text-anchor": "middle", style: "fill:var(--ink)"}, xAxisLbl),
    svgEl("text", {x: 14, y: ptM + ih / 2, "text-anchor": "middle", transform: `rotate(-90 14 ${ptM + ih / 2})`, style: "fill:var(--ink)"}, yAxisLbl)
  );

  // Trendisuora (rajattuna kaavioalueelle)
  if (slope != null && intercept != null) {
    const y0 = Math.max(minY, Math.min(maxY, slope * minX + intercept));
    const y1 = Math.max(minY, Math.min(maxY, slope * maxX + intercept));
    svg.append(svgEl("line", {
      x1: sx(minX).toFixed(1), y1: sy(y0).toFixed(1),
      x2: sx(maxX).toFixed(1), y2: sy(y1).toFixed(1),
      stroke: "var(--muted)", "stroke-width": 1.4, "stroke-dasharray": "5 4"
    }));
  }

  pts.forEach(p => {
    const isFi = p.cc === "FI";
    const cx = sx(p.x), cy = sy(p.y);
    const tip = `${p.name} (${wInfo.label})\nX: ${fmtNum(p.x)}\nY: ${fmtNum(p.y)}`;
    svg.append(
      svgEl("circle", {
        cx: cx.toFixed(1), cy: cy.toFixed(1), r: isFi ? 6.5 : 4.5,
        fill: isFi ? "var(--fi)" : "var(--accent)", opacity: isFi ? 1 : 0.82,
        stroke: "var(--panel)", "stroke-width": 1.2
      }, svgEl("title", {}, tip)),
      svgEl("text", {
        x: (cx + 7).toFixed(1), y: (cy + 3).toFixed(1),
        style: isFi ? "fill:var(--fi);font-weight:700" : "fill:var(--ink)"
      }, p.cc)
    );
  });
  box.append(svg);
}

/* 6. LÄHTEET */
function renderSources() {
  const ul = $("srcLinks"); ul.textContent = "";
  const links = [
    ["ERA Common Safety Indicators -verkkosivu", STATUS && STATUS.sourcePage],
    ["Ajantasainen ERA CSI -Excel-tiedosto (.xlsx)", STATUS && STATUS.sourceUrl]
  ];
  links.forEach(([lbl, href]) => {
    if (href) ul.append(el("li", {}, el("a", {href, target: "_blank", rel: "noopener noreferrer"}, lbl)));
  });
  $("note2006").textContent = "Huom. Vuoden 2006 tilastot voivat osassa indikaattoreista ja maista sisältää alkuvaiheen raportointieroja (esim. Saksan vuoden 2006 luvut sisältävät kaikki onnettomuudet, eivät vain merkittäviä onnettomuuksia). Iso-Britannia (UK) ei ole raportoinut ERA CSI -tietoja vuoden 2020 jälkeen.";

  const sf = $("srcFlags"); sf.textContent = "";
  Object.entries(IDX.flags).forEach(([k, info]) => {
    const sk = safeFlagKey(k);
    if (sk) sf.append(el("span", {}, el("i", {class: "swatch", style: `background:var(--f-${sk})`}), `${info.label} (${info.en})`));
  });

  $("srcScope").textContent = STATUS && STATUS.eraLastUpdate ? `ERA-julkaisu ${fmtDateFi(STATUS.eraLastUpdate)}` : "";
  const stTbl = $("srcTable"); stTbl.textContent = "";
  if (STATUS) {
    stTbl.append(el("thead", {}, el("tr", {},
      ...["Lähde", "Vuosiväli", "ERA-päivitys", "Maat / alueet", "Indikaattoreita"].map(h => el("th", {scope: "col"}, h))
    )));
    const yrs = STATUS.years || [];
    const span = yrs.length ? `${yrs[0]}–${yrs[yrs.length - 1]}` : "–";
    const labelNode = STATUS.sourcePage
      ? el("a", {href: STATUS.sourcePage, target: "_blank", rel: "noopener noreferrer"}, "ERA Common Safety Indicators (.xlsx)")
      : "ERA Common Safety Indicators (.xlsx)";
    stTbl.append(el("tbody", {}, el("tr", {},
      el("th", {scope: "row"}, labelNode),
      el("td", {class: "mono"}, span),
      el("td", {class: "mono"}, fmtDateFi(STATUS.eraLastUpdate)),
      el("td", {class: "num"}, fmtNum(STATUS.countryCount, 0)),
      el("td", {class: "num"}, fmtNum(STATUS.indicatorCount, 0))
    )));
  } else {
    stTbl.append(el("tbody", {}, el("tr", {}, el("td", {class: "muted"}, "Ei tietoja saatavilla."))));
  }

  // Onnettomuus- ja tutkintaraporttiseurannan lähteet
  const incScope = $("incSrcScope");
  if (incScope) {
    incScope.textContent = "Viikoittainen seuranta";
  }
  const incTbl = $("incSrcTable");
  if (incTbl) {
    incTbl.textContent = "";
    const srcs = (INCIDENTS && INCIDENTS.sources) || [];
    if (!srcs.length) {
      incTbl.append(el("tbody", {}, el("tr", {}, el("td", {class: "muted"}, "Lähteitä ei vielä alustettu."))));
    } else {
      incTbl.append(el("thead", {}, el("tr", {},
        ...["Viranomainen / lähde", "Maa", "Tapa", "Tarkistettu", "Uusin havainto"].map(h => el("th", {scope: "col"}, h))
      )));
      const tb = el("tbody");
      srcs.forEach(s => {
        const nameNode = s.url
          ? el("a", {href: s.url, target: "_blank", rel: "noopener noreferrer"}, s.name)
          : s.name;
        const ccLabel = s.country === "EU" ? "EU" : (s.country ? `${countryName(s.country)} (${s.country})` : "–");
        const mLabel = s.method === "feed" ? "Syöte" : s.method === "page" ? "Sivu" : "Haku";
        tb.append(el("tr", {},
          el("th", {scope: "row"}, nameNode),
          el("td", {}, ccLabel),
          el("td", {}, mLabel),
          el("td", {class: "mono"}, fmtDateFi(s.lastChecked)),
          el("td", {class: "mono"}, fmtDateFi(s.newestSeen))
        ));
      });
      incTbl.append(tb);
    }
  }
}

/* 7. ONNETTOMUUDET */
function filteredIncidents() {
  const items = (INCIDENTS && INCIDENTS.items) || [];
  const q = st.incSearch.trim().toLowerCase();
  const out = items.filter(it => {
    if (st.incYear !== "ALL" && !String(it.date || "").startsWith(st.incYear)) return false;
    if (st.incCountry === "FI_ONLY" && !it.finland && it.country !== "FI") return false;
    else if (st.incCountry !== "ALL" && st.incCountry !== "FI_ONLY" && it.country !== st.incCountry) return false;
    if (st.incCategory !== "ALL" && it.category !== st.incCategory) return false;
    const inv = it.investigation || {};
    const hasReport = inv.status === "report";
    if (st.incInvStatus === "report" && !hasReport) return false;
    if (st.incInvStatus === "open" && hasReport) return false;
    if (q) {
      const hay = [
        it.title, it.summary, it.location, it.country, countryName(it.country),
        it.casualtyNote, inv.body, inv.reportTitle,
        ...(it.causes || [])
      ].filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const dir = st.incSortDir;
  out.sort((a, b) => {
    if (st.incSortCol === "country") {
      return dir * countryName(a.country).localeCompare(countryName(b.country), "fi");
    }
    if (st.incSortCol === "fatalities") {
      return dir * ((a.fatalities ?? -1) - (b.fatalities ?? -1));
    }
    if (st.incSortCol === "injuries") {
      return dir * ((a.injuries ?? -1) - (b.injuries ?? -1));
    }
    return dir * String(a.date || "").localeCompare(String(b.date || ""));
  });
  return out;
}

function fmtCountCell(val, fallback) {
  if (val != null && Number.isFinite(val)) return fmtNum(val, 0);
  return fallback || "–";
}

function exportIncidentsCsv() {
  const rows = filteredIncidents();
  const cats = (INCIDENTS && INCIDENTS.categories) || {};
  const invSt = (INCIDENTS && INCIDENTS.investigationStatuses) || {};
  const esc = v => {
    let s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = ["Päivä","Maa","Paikka","Tyyppi","Vakavuus","Otsikko","Kuvaus","Kuolleet","Loukkaantuneet","Uhrihuomio","Keskeiset syyt","Tutkintaviranomainen","Tutkinnan tila","Raportti-URL","Lähteet"];
  const lines = [header.map(esc).join(";")];
  rows.forEach(it => {
    const inv = it.investigation || {};
    lines.push([
      it.date,
      it.country === "EU" ? "EU" : `${countryName(it.country)} (${it.country})`,
      it.location,
      (cats[it.category] && cats[it.category].label) || it.category,
      (INCIDENTS && INCIDENTS.severities && INCIDENTS.severities[it.severity]) || it.severity,
      it.title,
      it.summary,
      it.fatalities == null ? "" : it.fatalities,
      it.injuries == null ? "" : it.injuries,
      it.casualtyNote || "",
      (it.causes || []).join(" | "),
      inv.body || "",
      invSt[inv.status] || inv.status || "",
      safeHttpUrl(inv.reportUrl || inv.eraUrl || ""),
      (it.sources || []).map(s => safeHttpUrl(s.u)).filter(Boolean).join(" ")
    ].map(esc).join(";"));
  });
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {type: "text/csv;charset=utf-8"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `safetypulse-onnettomuudet-${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function renderIncidents() {
  const allItems = (INCIDENTS && INCIDENTS.items) || [];
  const cats = (INCIDENTS && INCIDENTS.categories) || {};
  const causeSt = (INCIDENTS && INCIDENTS.causeStatuses) || {};
  const invSt = (INCIDENTS && INCIDENTS.investigationStatuses) || {};

  // KPI-kortit
  const kpis = $("incKpis");
  kpis.textContent = "";
  const repCount = allItems.filter(it => it.investigation && it.investigation.status === "report").length;
  const fiCount = allItems.filter(it => it.finland || it.country === "FI").length;
  const fatalCount = allItems.filter(it => it.severity === "fatal" || (it.fatalities || 0) > 0).length;
  const totalFatalities = allItems.reduce((sum, it) => sum + (Number.isFinite(it.fatalities) ? it.fatalities : 0), 0);
  [
    [String(allItems.length), "Merkittävää onnettomuutta", "Kirjatut tapaukset Euroopassa"],
    [String(repCount), "Tutkintaraporttia", "ERA / NIB -loppuraportti linkitetty"],
    [fmtNum(totalFatalities, 0), "Kuolonuhria yhteensä", `${fatalCount} ${fatalCount === 1 ? "kuolemaan johtanut tapaus" : "kuolemaan johtanutta tapausta"}`],
    [String(fiCount), "Suomi-kytkös", "Suomessa tai suomalainen toimija"]
  ].forEach(([val, lbl, sub]) => {
    kpis.append(el("div", {class: "kpi"}, el("b", {}, val), el("span", {}, lbl), el("div", {class: "delta"}, sub)));
  });

  // Vuosivalitsin (päivitetään säilyttäen valinta)
  const selY = $("incYear");
  selY.textContent = "";
  selY.append(el("option", {value: "ALL"}, "Kaikki vuodet"));
  const presentY = [...new Set(allItems.map(it => String(it.date || "").slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
  presentY.forEach(y => selY.append(el("option", {value: y}, y)));
  selY.value = [...selY.options].some(o => o.value === st.incYear) ? st.incYear : "ALL";

  // Maavalitsin (päivitetään säilyttäen valinta)
  const selC = $("incCountry");
  selC.textContent = "";
  selC.append(el("option", {value: "ALL"}, "Kaikki maat"));
  selC.append(el("option", {value: "FI_ONLY"}, "Suomi / Suomi-kytkös"));
  const presentCC = [...new Set(allItems.map(it => it.country).filter(Boolean))].sort((a, b) =>
    countryName(a).localeCompare(countryName(b), "fi")
  );
  presentCC.forEach(cc => {
    selC.append(el("option", {value: cc}, cc === "EU" ? "EU (yleinen)" : `${countryName(cc)} (${cc})`));
  });
  selC.value = [...selC.options].some(o => o.value === st.incCountry) ? st.incCountry : "ALL";

  // Luokkachipit
  const chipBox = $("incCatChips");
  chipBox.textContent = "";
  const addChip = (key, label) => {
    chipBox.append(el("button", {
      type: "button",
      class: "chip",
      "aria-pressed": String(st.incCategory === key),
      onclick: () => { st.incCategory = key; renderIncidents(); }
    }, label));
  };
  addChip("ALL", "Kaikki tyypit");
  Object.entries(cats).forEach(([k, info]) => addChip(k, info.label || k));

  const rows = filteredIncidents();
  $("incTableSub").textContent = `Näytetään ${rows.length} / ${allItems.length} kirjatusta onnettomuudesta. Lähde: ERA Accident Investigation, kansalliset tutkintaviranomaiset (NIB) ja luotettavat uutislähteet.`;

  const tbl = $("incTable");
  tbl.textContent = "";
  const emptyEl = $("incEmpty");
  if (!rows.length) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  const sortArrow = col => st.incSortCol === col ? (st.incSortDir < 0 ? " ↓" : " ↑") : "";
  const toggleSort = col => {
    if (st.incSortCol === col) st.incSortDir *= -1;
    else { st.incSortCol = col; st.incSortDir = col === "country" ? 1 : -1; }
    renderIncidents();
  };

  tbl.append(el("thead", {}, el("tr", {},
    el("th", {scope: "col", class: "sort", onclick: () => toggleSort("date")}, "Päivä" + sortArrow("date")),
    el("th", {scope: "col", class: "sort", onclick: () => toggleSort("country")}, "Maa & paikka" + sortArrow("country")),
    el("th", {scope: "col"}, "Tyyppi"),
    el("th", {scope: "col", class: "sort", style: "text-align:right", onclick: () => toggleSort("fatalities")}, "Kuolleet" + sortArrow("fatalities")),
    el("th", {scope: "col", class: "sort", style: "text-align:right", onclick: () => toggleSort("injuries")}, "Loukkaantuneet" + sortArrow("injuries")),
    el("th", {scope: "col"}, "Onnettomuus & kuvaus"),
    el("th", {scope: "col"}, "Keskeiset syyt"),
    el("th", {scope: "col"}, "Tutkinta, raportti & lähteet")
  )));

  const tb = el("tbody");
  rows.forEach(it => {
    const inv = it.investigation || {};
    const catLbl = (cats[it.category] && cats[it.category].label) || it.category;
    const sevCls = it.severity === "fatal" ? "sev-fatal" : "sev-major";
    const sevLbl = (INCIDENTS && INCIDENTS.severities && INCIDENTS.severities[it.severity]) || it.severity;

    // Maa & paikka + linkki Maavertailuun jos ERA-maa
    const ccCell = el("td", {},
      el("div", {},
        el("span", {class: "pill mono"}, it.country),
        " ",
        el("strong", {}, it.country === "EU" ? "EU" : countryName(it.country))
      ),
      el("div", {class: "muted", style: "font-size:12px;margin-top:2px;white-space:normal"}, it.location || "")
    );

    // Tyyppi + vakavuus
    const typeCell = el("td", {},
      el("div", {}, el("span", {class: "pill"}, catLbl)),
      el("div", {class: "inc-meta"}, el("span", {class: `pill ${sevCls}`}, sevLbl))
    );

    // Otsikko + kuvaus
    const descCell = el("td", {},
      el("div", {class: "inc-title"}, it.title),
      el("div", {class: "inc-desc"}, it.summary)
    );

    // Kuolleet & loukkaantuneet erikseen
    const fatCell = el("td", {
      class: `num${(it.fatalities || 0) > 0 ? " bad" : ""}`,
      title: it.casualtyNote || ""
    }, fmtCountCell(it.fatalities));
    const injCell = el("td", {
      class: "num",
      title: it.casualtyNote || ""
    }, fmtCountCell(it.injuries));

    // Keskeiset syyt
    const csCls = it.causeStatus === "confirmed" ? "st-report" : it.causeStatus === "preliminary" ? "st-prelim" : "st-open";
    const csLbl = causeSt[it.causeStatus] || it.causeStatus || "Tutkinta kesken";
    const causesNode = (it.causes && it.causes.length)
      ? el("ul", {class: "inc-causes"}, ...it.causes.map(c => el("li", {}, c)))
      : el("div", {class: "muted", style: "font-size:12px;margin-top:4px"}, "Syyt tarkentuvat tutkinnassa.");
    const causesCell = el("td", {},
      el("span", {class: `pill ${csCls}`}, csLbl),
      causesNode
    );

    // Tutkinta, raportti ja lähteet
    const linksBox = el("div", {class: "inc-links"});
    const invStatusLbl = invSt[inv.status] || inv.status || "";
    const invCls = inv.status === "report" ? "st-report" : inv.status === "preliminary" ? "st-prelim" : "st-open";
    if (inv.body || invStatusLbl) {
      linksBox.append(el("div", {},
        inv.body ? el("strong", {}, inv.body + " · ") : null,
        el("span", {class: invCls}, invStatusLbl)
      ));
    }
    if (inv.reportUrl) {
      const linkPrefix = inv.status === "report"
        ? "Tutkintaraportti"
        : inv.status === "preliminary"
          ? "Alustava raportti / tutkintasivu"
          : "Tutkintasivu";
      linksBox.append(el("a", {href: inv.reportUrl, target: "_blank", rel: "noopener noreferrer", style: "font-weight:600"},
        `${linkPrefix}${inv.reportTitle ? ": " + inv.reportTitle : ""}`
      ));
    }
    if (inv.eraUrl) {
      linksBox.append(el("a", {href: inv.eraUrl, target: "_blank", rel: "noopener noreferrer"}, "ERA Accident Investigation"));
    }
    (it.sources || []).forEach(s => {
      linksBox.append(el("a", {href: s.u, target: "_blank", rel: "noopener noreferrer"}, s.t));
    });
    if (Array.isArray(it.updates) && it.updates.length) {
      const lastU = it.updates[it.updates.length - 1];
      if (lastU && lastU.note) {
        linksBox.append(el("div", {class: "muted", style: "font-size:11px;margin-top:2px"},
          `Päivitetty ${fmtDateFi(lastU.d)}: ${lastU.note}`
        ));
      }
    }
    if (IDX && IDX.countryMap && IDX.countryMap[it.country]) {
      linksBox.append(el("div", {style: "margin-top:2px"},
        el("button", {
          type: "button",
          class: "reset",
          onclick: () => {
            if (!st.cmpCountries.includes(it.country)) st.cmpCountries = [it.country, ...st.cmpCountries.slice(0, 4)];
            goTab("vertailu");
          }
        }, `Avaa ${countryName(it.country)} ERA-tilastoissa →`)
      ));
    }

    tb.append(el("tr", {class: (it.finland || it.country === "FI") ? "fi" : ""},
      el("th", {scope: "row", class: "mono"}, fmtDateFi(it.date)),
      ccCell,
      typeCell,
      fatCell,
      injCell,
      descCell,
      causesCell,
      el("td", {}, linksBox)
    ));
  });
  tbl.append(tb);
}

async function renderActiveTab() {
  if (!IDX) return;
  if (st.tab === "yleiskuva") await renderOverview();
  else if (st.tab === "onnettomuudet") renderIncidents();
  else if (st.tab === "selain") await renderExplorer();
  else if (st.tab === "vertailu") await renderCompare();
  else if (st.tab === "suomi") await renderFinland();
  else if (st.tab === "korrelaatio") await renderScatter();
  else if (st.tab === "lahteet") renderSources();
}

function initControls() {
  const years = IDX.years;
  const lastY = years[years.length - 1];
  st.ovYear = lastY;
  st.exY0 = years[0];
  st.exY1 = lastY;
  st.cmpYear = lastY;
  st.fiYear = lastY;
  st.scYear = lastY;

  const fillYears = (sel, val, rev = true) => {
    sel.textContent = "";
    (rev ? years.slice().reverse() : years).forEach(y => sel.append(el("option", {value: y}, String(y))));
    sel.value = String(val);
  };
  fillYears($("ovYear"), lastY, true);
  fillYears($("exY0"), years[0], false);
  fillYears($("exY1"), lastY, true);
  fillYears($("cmpYear"), lastY, true);
  fillYears($("fiYear"), lastY, true);
  fillYears($("scYear"), lastY, true);

  // Kartan pikaindikaattorit
  const mapOpts = [
    ["N00","Merkittävät onnettomuudet"],
    ["TK00","Kuolleet"],
    ["FWSI","FWSI / milj. junakm"],
    ["PK00","Matkustajakuolemat"],
    ["SK00","Henkilöstökuolemat"],
    ["TS00","Vakavasti loukkaantuneet"],
    ["N03","Tasoristeysonnettomuudet"],
    ["I00","Ennakkotapaukset"],
    ["T01","ATP-kattavuus (%)"]
  ];
  const mi = $("mapInd"); mi.textContent = "";
  mapOpts.forEach(([c, l]) => mi.append(el("option", {value: c}, l)));
  mi.value = st.mapInd;

  // Hajontakaavion valitsimet
  const scOpts = IDX.indicators.filter(ind =>
    ["N00","N01","N02","N03","N031","N04","N07","TK00","PK00","SK00","UK00","TS00","I00","I01","I04","C10","T01","T02","T03","T06","T14","R01","R02","R03","R07","R08"].includes(ind.code)
  );
  [$("scX"), $("scY")].forEach(sel => {
    sel.textContent = "";
    scOpts.forEach(ind => sel.append(el("option", {value: ind.code}, `${ind.code} — ${ind.label}`)));
  });
  $("scX").value = st.scX;
  $("scY").value = st.scY;
  $("scNormY").value = st.scNormY;

  $("n-selain").textContent = String(IDX.indicators.length);
  $("n-onnettomuudet").textContent = INCIDENTS && INCIDENTS.incidentCount ? String(INCIDENTS.incidentCount) : "";

  $("incYear").addEventListener("change", e => { st.incYear = e.target.value; renderIncidents(); });
  $("incCountry").addEventListener("change", e => { st.incCountry = e.target.value; renderIncidents(); });
  $("incInvStatus").addEventListener("change", e => { st.incInvStatus = e.target.value; renderIncidents(); });
  $("incSearch").addEventListener("input", e => { st.incSearch = e.target.value; renderIncidents(); });
  $("incCsvBtn").addEventListener("click", exportIncidentsCsv);
  $("incReset").addEventListener("click", () => {
    st.incYear = "ALL"; $("incYear").value = "ALL";
    st.incCountry = "ALL"; $("incCountry").value = "ALL";
    st.incCategory = "ALL";
    st.incInvStatus = "all"; $("incInvStatus").value = "all";
    st.incSearch = ""; $("incSearch").value = "";
    st.incSortCol = "date"; st.incSortDir = -1;
    renderIncidents();
  });

  // Event listeners
  $("ovYear").addEventListener("change", e => { st.ovYear = +e.target.value; renderOverview(); });
  $("ovSmooth").addEventListener("change", e => { st.ovSmooth = +e.target.value; renderOverview(); });
  $("mapInd").addEventListener("change", e => {
    st.mapInd = e.target.value;
    if (st.mapInd === "T01") { st.mapNorm = "abs"; $("mapNorm").value = "abs"; }
    else if (st.mapInd === "PK00") { st.mapNorm = "r02"; $("mapNorm").value = "r02"; }
    else if (st.mapInd === "FWSI") { st.mapNorm = "r01"; $("mapNorm").value = "r01"; }
    renderOverview();
  });
  $("mapNorm").addEventListener("change", e => { st.mapNorm = e.target.value; renderOverview(); });

  $("exSearch").addEventListener("input", e => { st.exSearch = e.target.value; renderExplorer(); });
  $("exInd").addEventListener("change", e => { st.exInd = e.target.value; renderExplorer(); });
  $("exNorm").addEventListener("change", e => { st.exNorm = e.target.value; renderExplorer(); });
  $("exY0").addEventListener("change", e => { st.exY0 = +e.target.value; renderExplorer(); });
  $("exY1").addEventListener("change", e => { st.exY1 = +e.target.value; renderExplorer(); });
  $("exFlags").addEventListener("change", e => { st.exFlags = e.target.checked; renderExplorer(); });
  $("exRankMode").addEventListener("change", e => { st.exRankMode = e.target.value; renderExplorer(); });
  $("exSmooth").addEventListener("change", e => { st.exSmooth = +e.target.value; renderExplorer(); });
  $("exReset").addEventListener("click", () => {
    st.exTable = "t0"; st.exSearch = ""; $("exSearch").value = "";
    st.exInd = "N00"; st.exNorm = "abs"; $("exNorm").value = "abs";
    st.exY0 = years[0]; st.exY1 = lastY; $("exY0").value = String(years[0]); $("exY1").value = String(lastY);
    st.exFlags = true; $("exFlags").checked = true;
    st.exRankMode = "last"; $("exRankMode").value = "last";
    st.exSmooth = 1; $("exSmooth").value = "1";
    st.exCountries = ["FI","SE","NO","DK","DE"];
    renderExplorer();
  });

  $("cmpYear").addEventListener("change", e => { st.cmpYear = +e.target.value; renderCompare(); });
  $("cmpSmooth").addEventListener("change", e => { st.cmpSmooth = +e.target.value; renderCompare(); });
  $("cmpRankMetric").addEventListener("change", e => {
    st.cmpRankMetric = e.target.value;
    // Ehdotetaan ERA:n raportin mukaista keskiarvojaksoa, jos käyttäjä on 1 v. tilassa
    if (st.cmpWin === 1) {
      if (st.cmpRankMetric === "pass_fat" || st.cmpRankMetric === "pass_inj") st.cmpWin = 10;
      else if (st.cmpRankMetric === "lc_rate" || st.cmpRankMetric === "prec_ratio") st.cmpWin = 5;
      else if (st.cmpRankMetric === "fat_rate" || st.cmpRankMetric === "staff_fat") st.cmpWin = 3;
    }
    renderCompare();
  });

  $("fiYear").addEventListener("change", e => { st.fiYear = +e.target.value; renderFinland(); });
  $("fiSmooth").addEventListener("change", e => { st.fiSmooth = +e.target.value; renderFinland(); });

  $("scX").addEventListener("change", e => { st.scMode = "std"; st.scX = e.target.value; renderScatter(); });
  $("scY").addEventListener("change", e => { st.scMode = "std"; st.scY = e.target.value; renderScatter(); });
  $("scNormY").addEventListener("change", e => { st.scMode = "std"; st.scNormY = e.target.value; renderScatter(); });
  $("scYear").addEventListener("change", e => { st.scYear = +e.target.value; renderScatter(); });
  $("scPrev").addEventListener("click", () => {
    const i = yearIdx(st.scYear);
    if (i > 0) { st.scYear = years[i - 1]; $("scYear").value = String(st.scYear); renderScatter(); }
  });
  $("scNext").addEventListener("click", () => {
    const i = yearIdx(st.scYear);
    if (i < years.length - 1) { st.scYear = years[i + 1]; $("scYear").value = String(st.scYear); renderScatter(); }
  });
}

const REFRESH_MS = 10 * 60 * 1000;
let loadedOnce = false;
async function loadData() {
  try {
    const [idxRes, statusRes, incRes] = await Promise.allSettled([
      fetchJson("data/index.json"),
      fetchJson("data/status.json"),
      fetchJson("data/incidents.json")
    ]);
    if (idxRes.status === "fulfilled") {
      const idx = idxRes.value;
      idx.countryMap = Object.fromEntries(idx.countries.map(c => [c.code, c.name]));
      idx.indMap = Object.fromEntries(idx.indicators.map(i => [i.code, i]));
      IDX = idx;
    }
    if (statusRes.status === "fulfilled") STATUS = statusRes.value;
    if (incRes.status === "fulfilled") INCIDENTS = incRes.value;
    if ((idxRes.status === "rejected" || statusRes.status === "rejected") && !loadedOnce) {
      throw (idxRes.reason || statusRes.reason || new Error("Datan lataus epäonnistui"));
    }
    const first = !loadedOnce;
    loadedOnce = true;
    renderStatus();
    if (first) {
      initControls();
      let t = location.hash.slice(1);
      if (!TABS.includes(t)) {
        t = "yleiskuva";
        try { const v = localStorage.getItem("sp-tab"); if (TABS.includes(v)) t = v; } catch (e) {}
      }
      showTab(t);
    } else {
      if (INCIDENTS && INCIDENTS.incidentCount) {
        $("n-onnettomuudet").textContent = String(INCIDENTS.incidentCount);
      }
      await renderActiveTab();
    }
    if ([idxRes, statusRes, incRes].some(x => x.status === "rejected")) {
      setStatus("warn", "Osa tiedoista ei latautunut. Näytetyt tiedot voivat olla vanhoja.");
    }
  } catch (err) {
    setStatus("warn", "Tietoja ei voitu ladata. Lataa sivu myöhemmin uudelleen.");
    $("picTitle").textContent = "Tietoja ei voitu ladata";
    $("picText").textContent = String(err);
    showTab("yleiskuva");
  }
}
async function boot() {
  initTheme();
  initTabs();
  await loadData();
  setInterval(loadData, REFRESH_MS);
}

boot();
})();
