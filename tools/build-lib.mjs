// Offline, deterministic build of one data release from the local source files (sources/). No network, no clock, no
// randomness: the same bytes in give the same rows, the same SQL and the same checksums out. Nothing is invented: a
// locality without street rows in the sources stays without them (street lookups then answer no-street-data), a row
// that cannot be placed with certainty is an error or a counted warning, never a guess.
import { createHash } from 'node:crypto';
import { parseCsv } from './sources.mjs';
import { EXPECTED, COUNTY_NAMES, MFP_DATASET_COUNTY } from './expected.mjs';
import { norm, nameForms, wordVariants, commaDiacritics, naturalCase } from '../src/keys.js';
import { streetType, displayStreet } from '../src/types.js';

export const BUILDER_VERSION = 'ro-adrese-build/1';

/** Limits on known dirty data of the 2016 file (12 rows without SIRUTA, 101 non-matching,
 *  6 swapped). More than this many unplaceable display-name rows means the source changed or was corrupted. */
const MAX_UNJOINED_DISPLAY_ROWS = 160;

const sameName = (/** @type {string} */ a, /** @type {string} */ b) => nameForms(a).some((x) => nameForms(b).includes(x));
const baseOf = (/** @type {string} */ s) => String(s).replace(/\s*\([^)]*\)\s*$/, '').trim();
const pad6 = (/** @type {string} */ s) => String(s).trim().padStart(6, '0');
const isInt = (/** @type {string} */ s) => /^\d+$/.test(String(s).trim());

/**
 * Number text of one Infocod row -> segments. '' = whole street; 'bl. ...' = block list; 'nr. ...' = ranges.
 * Parity of a range (an assumption, measured in the report): two ranges separated by ';' are the odd and
 * the even side; a range whose two ends have the same parity, or an open end 'T', is one side of the street; a
 * range whose ends differ in parity covers both sides; one number is that number only.
 * @param {string} raw
 * @returns {{kind: 'all'}|{kind: 'blocks', text: string}|{kind: 'ranges', ranges: {from: number, to: number|null, parity: 'even'|'odd'|'all'}[]}|{kind: 'unparsed', text: string}}
 */
export function parseNumberText(raw) {
  const t = commaDiacritics(String(raw ?? '')).trim().replace(/\s+/g, ' ');
  if (!t) return { kind: 'all' };
  if (/^bl\b/i.test(t)) return { kind: 'blocks', text: t };
  // "(case)" = houses, not blocks: a remark, the numbers before it are the range.
  const m = /^nr\.?\s*(.*?)\s*(?:\(case\))?$/i.exec(t);
  if (!m) return { kind: 'unparsed', text: t };
  const ranges = [];
  for (const part of m[1].split(/[;,]/).map((x) => x.trim()).filter(Boolean)) {
    const r = /^(\d+)\s*[a-z]{0,3}\s*(?:-\s*(\d+|t)\s*[a-z]{0,3})?$/i.exec(part);
    if (!r) return { kind: 'unparsed', text: t };
    const from = parseInt(r[1], 10);
    const to = r[2] === undefined ? from : /^t$/i.test(r[2]) ? null : parseInt(r[2], 10);
    if (to !== null && to < from) return { kind: 'unparsed', text: t };
    /** @type {'even'|'odd'|'all'} */
    let parity;
    if (to === from) parity = 'all';
    else if (to === null || from % 2 === to % 2) parity = from % 2 === 0 ? 'even' : 'odd';
    else parity = 'all';
    ranges.push({ from, to, parity });
  }
  return ranges.length ? { kind: 'ranges', ranges } : { kind: 'unparsed', text: t };
}

/**
 * @param {{texts: Record<string, string>, meta: any[]}} src from readSources()
 * @param {{expect?: boolean}} [opts] expect=false: a new edition without verifier counts
 */
export function buildRelease(src, opts = {}) {
  const expect = opts.expect !== false;
  /** @type {string[]} */ const errors = [];
  /** @type {Record<string, {count: number, examples: string[]}>} */ const warnings = {};
  const warn = (/** @type {string} */ kind, /** @type {string} */ example) => {
    const w = (warnings[kind] ||= { count: 0, examples: [] });
    w.count++;
    if (w.examples.length < 5) w.examples.push(example);
  };
  const fileOf = (/** @type {string} */ key) => src.meta.find((m) => m.key === key)?.file || key;
  const exp = (/** @type {string} */ key) => (expect ? /** @type {any} */ (EXPECTED)[fileOf(key)] || null : null);

  // ---------------- SIRUTA ----------------
  const siruta = parseCsv(src.texts.siruta);
  const head = siruta.shift() || [];
  if (head.join(';') !== 'SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;NUTS;LAU') errors.push('siruta: unexpected header ' + head.join(';'));
  /** @type {Map<number, {siruta: number, name: string, codp: string, jud: number, sup: number, tip: number, niv: number}>} */
  const sir = new Map();
  siruta.forEach((r, i) => {
    const line = i + 2;
    if (r.length !== 12) { errors.push(`siruta line ${line}: ${r.length} columns instead of 12`); return; }
    const [id, den, codp, jud, sup, tip, niv] = r;
    if (![id, codp, jud, sup, tip, niv].every(isInt)) { errors.push(`siruta line ${line}: non-numeric id/code field`); return; }
    if (!den.trim()) { errors.push(`siruta line ${line}: empty name`); return; }
    const n = Number(niv);
    if (n < 1 || n > 3) { errors.push(`siruta line ${line}: NIV ${niv}`); return; }
    if (sir.has(Number(id))) { errors.push(`siruta line ${line}: duplicate SIRUTA ${id}`); return; }
    sir.set(Number(id), { siruta: Number(id), name: den.trim(), codp: codp.trim(), jud: Number(jud), sup: Number(sup), tip: Number(tip), niv: n });
  });
  const all = [...sir.values()];
  const niv1 = all.filter((x) => x.niv === 1);
  const niv2 = all.filter((x) => x.niv === 2);
  const niv3 = all.filter((x) => x.niv === 3);
  const e1 = exp('siruta');
  if (e1) {
    if (siruta.length !== e1.rows) errors.push(`siruta: ${siruta.length} data rows, verifier counted ${e1.rows}`);
    if (niv1.length !== e1.niv1) errors.push(`siruta: ${niv1.length} counties, verifier counted ${e1.niv1}`);
    if (niv2.length !== e1.niv2) errors.push(`siruta: ${niv2.length} UATs, verifier counted ${e1.niv2}`);
    if (niv3.length !== e1.niv3) errors.push(`siruta: ${niv3.length} localities, verifier counted ${e1.niv3}`);
    const comune = niv2.filter((x) => x.tip === 3).length;
    if (comune !== e1.comune) errors.push(`siruta: ${comune} communes, verifier counted ${e1.comune}`);
  }

  // ---------------- counties ----------------
  const judete = parseCsv(src.texts.judete);
  judete.shift();
  /** @type {Map<number, string>} */
  const mnemonic = new Map();
  for (const r of judete) if (isInt(r[0]) && r[3]) mnemonic.set(Number(r[0]), r[3].trim());
  /** @type {Map<number, {code: string, siruta: number, name: string, zip_prefix: string}>} */
  const countyByJud = new Map();
  for (const c of niv1) {
    if (c.tip !== 40) { errors.push(`siruta ${c.siruta}: county row with TIP ${c.tip}`); continue; }
    const code = mnemonic.get(c.jud);
    if (!code) { errors.push(`county JUD ${c.jud}: no mnemonic in ${fileOf('judete')}`); continue; }
    const name = naturalCase(c.name.replace(/^(JUDE[ŢȚ]UL|MUNICIPIUL)\s+/i, ''));
    if (/** @type {any} */ (COUNTY_NAMES)[code] !== name) { errors.push(`county ${code}: name "${name}" does not match the official "${/** @type {any} */ (COUNTY_NAMES)[code]}"`); continue; }
    if (countyByJud.has(c.jud)) { errors.push(`county JUD ${c.jud} twice`); continue; }
    countyByJud.set(c.jud, { code, siruta: c.siruta, name, zip_prefix: '' });
  }
  if (countyByJud.size !== 42) errors.push(`counties: ${countyByJud.size} instead of 42`);

  // ---------------- UATs and localities ----------------
  /** @type {Map<number, {siruta: number, county_code: string, type: string, name: string, jud: number}>} */
  const uats = new Map();
  const UAT_TYPE = { 1: 'municipiu', 4: 'municipiu', 2: 'oras', 5: 'oras', 3: 'comuna', 9: 'municipiu' };
  for (const u of niv2) {
    const county = countyByJud.get(u.jud);
    const parent = sir.get(u.sup);
    if (!county || !parent || parent.niv !== 1 || parent.jud !== u.jud) { errors.push(`siruta ${u.siruta}: UAT without its county`); continue; }
    const type = /** @type {any} */ (UAT_TYPE)[u.tip];
    if (!type) { errors.push(`siruta ${u.siruta}: UAT TIP ${u.tip} unknown`); continue; }
    uats.set(u.siruta, { siruta: u.siruta, county_code: county.code, type, name: naturalCase(u.name.replace(/^(MUNICIPIUL|ORA[ŞȘ])\s+/i, '')), jud: u.jud });
  }
  const LOC_TIPS = new Set([6, 9, 10, 11, 17, 18, 19, 22, 23]);
  const SEAT_TIPS = new Set([9, 17, 22]);
  /** @type {Map<number, any>} */
  const loc = new Map();
  for (const l of niv3) {
    const u = uats.get(l.sup);
    if (!u || u.jud !== l.jud) { errors.push(`siruta ${l.siruta}: locality without its UAT/county`); continue; }
    if (!LOC_TIPS.has(l.tip)) { errors.push(`siruta ${l.siruta}: locality TIP ${l.tip} unknown`); continue; }
    let sector = null;
    if (l.tip === 6) {
      const m = /SECTORUL\s+([1-6])$/.exec(l.name);
      if (!m || u.county_code !== 'B') { errors.push(`siruta ${l.siruta}: sector row without a sector number`); continue; }
      sector = Number(m[1]);
    }
    const codp = Number(l.codp) > 0 ? pad6(l.codp) : null;
    if (!codp) warn('locality without a postal code in SIRUTA', String(l.siruta));
    if (codp && codp.length !== 6) { errors.push(`siruta ${l.siruta}: postal code ${l.codp} has more than 6 digits`); continue; }
    loc.set(l.siruta, {
      siruta: l.siruta, uat_siruta: u.siruta, county_code: u.county_code, sirutaName: l.name,
      name: sector ? 'București' : naturalCase(l.name), nameSource: sector ? 'fixed' : 'siruta', display: '',
      is_seat: SEAT_TIPS.has(l.tip) ? 1 : 0, sector, postal_code: codp, has_streets: 0, tip: l.tip,
    });
  }
  const countyOfCode = new Map([...countyByJud.values()].map((c) => [c.code, c]));
  const countyByNorm = new Map([...countyByJud.values()].map((c) => [norm(c.name), c]));

  // Natural spelling from Poșta's sheets (joined by SIRUTA, verified by county + name; never trusted blindly).
  const sub = parseCsv(src.texts.infocodSub50k);
  sub.shift();
  const eSub = exp('infocodSub50k');
  if (eSub) {
    if (sub.length !== eSub.rows) errors.push(`infocod sub 50k: ${sub.length} rows, verifier counted ${eSub.rows}`);
    const paren = sub.filter((r) => /\(/.test(r[2] || '')).length;
    if (paren !== eSub.withParenthesis) errors.push(`infocod sub 50k: ${paren} names with a parenthesis, verifier counted ${eSub.withParenthesis}`);
  }
  let unjoined = 0;
  let uatLocalities = 0;
  let renamedAliases = 0;
  /** @type {Map<number, string>} */
  const postaCode2016 = new Map();
  /** @type {{siruta: number, name: string}[]} */
  const oldNames = [];
  const byUat = new Map();
  for (const l of loc.values()) { const list = byUat.get(l.uat_siruta) || []; list.push(l); byUat.set(l.uat_siruta, list); }
  sub.forEach((r, i) => {
    const line = i + 2;
    if (r.length !== 5) { errors.push(`infocod sub 50k line ${line}: ${r.length} columns instead of 5`); return; }
    const [, judet, localitate, code, sid] = r;
    if (!/^\d{6}$/.test(code.trim())) { errors.push(`infocod sub 50k line ${line}: postal code "${code}" is not 6 digits`); return; }
    if (sid.trim() && !isInt(sid)) { errors.push(`infocod sub 50k line ${line}: SIRUTA "${sid}" is not a number`); return; }
    const county = countyByNorm.get(norm(commaDiacritics(judet)));
    if (!county) { errors.push(`infocod sub 50k line ${line}: unknown county "${judet}"`); return; }
    const name = commaDiacritics(baseOf(localitate));
    const l = sid.trim() ? loc.get(Number(sid)) : null;
    if (l && l.tip === 'uat' && l.county_code === county.code && sameName(name, l.sirutaName)) {
      // The same town listed again (it was loaded as a town entry by an earlier row): smallest spelling and code kept.
      warn('Poșta town/commune listed more than once (smallest spelling and code kept)', `${judet} / ${localitate} / ${code}`);
      if (cmp(name, l.name) < 0) l.name = name;
      if (cmp(code.trim(), l.postal_code) < 0) l.postal_code = code.trim();
      return;
    }
    if (l && l.county_code === county.code && !l.sector && sameName(name, l.sirutaName)) {
      // Several Poșta rows for one locality: the smallest spelling wins (never "the first row": order-independent).
      if (l.nameSource !== 'posta' || cmp(name, l.name) < 0) { l.name = name; l.nameSource = 'posta'; }
      postaCode2016.set(l.siruta, code.trim());
      return;
    }
    // Renamed / re-spelled locality (2016 spelling vs SIRUTA 2026, e.g. "Dealu Viei" -> "Dealul Viei"): the old
    // spelling becomes a search alias, only when it is close to the new one AND names no other locality of the county
    // (SIRUTA ids swapped between neighbours in the 2016 file must never become aliases).
    if (l && l.county_code === county.code && !l.sector && closeNames(name, l.sirutaName)) {
      oldNames.push({ siruta: l.siruta, name });
      return;
    }
    // A town or commune listed by Poșta as one locality with the UAT's own SIRUTA (e.g. the town Breaza, whose
    // SIRUTA 2026 localities are "Breaza de Jos" / "Breaza de Sus"): buyers and couriers name it; it is loaded as a
    // locality keyed by the UAT id, with Poșta's code, when no locality of that UAT already has the name.
    const u = sid.trim() ? uats.get(Number(sid)) : null;
    if (u && u.county_code === county.code && sameName(name, u.name) && !(byUat.get(u.siruta) || []).some((x) => sameName(x.sirutaName, name))) {
      if (!loc.has(u.siruta)) { // a second row of the same town is handled above (smallest spelling and code)
        loc.set(u.siruta, { siruta: u.siruta, uat_siruta: u.siruta, county_code: u.county_code, sirutaName: u.name, name, nameSource: 'posta', display: '',
          is_seat: 1, sector: null, postal_code: code.trim(), has_streets: 0, tip: 'uat' });
        uatLocalities++;
        return;
      }
    }
    unjoined++;
    warn('Poșta village row not loaded (no SIRUTA 2026 locality it can be tied to with certainty)', `${judet} / ${localitate} / ${sid}`);
  });
  if (unjoined > MAX_UNJOINED_DISPLAY_ROWS) errors.push(`infocod sub 50k: ${unjoined} rows do not join SIRUTA 2026 (limit ${MAX_UNJOINED_DISPLAY_ROWS})`);
  for (const o of oldNames) {
    const l = loc.get(o.siruta);
    const clash = [...loc.values()].some((x) => x.county_code === l.county_code && x.siruta !== l.siruta && (sameName(x.name, o.name) || sameName(x.sirutaName, o.name)));
    if (clash) { warn('2016 spelling not used as an alias (it names another locality of the county: swapped ids)', `${o.siruta}: ${o.name}`); continue; }
    l.oldNames = [...(l.oldNames || []), o.name];
    renamedAliases++;
  }
  let codeChanged = 0;
  for (const [s, c] of postaCode2016) {
    const l = loc.get(s);
    if (l.postal_code !== c) { codeChanged++; warn('village postal code differs between Infocod 2016 and SIRUTA 2026 (SIRUTA 2026 kept)', `${s}: ${c} -> ${l.postal_code}`); }
  }

  // ---------------- streets ----------------
  /** @type {Map<string, {locality: number, typeCode: string, article: string, spellings: Set<string>, rows: {code: string, num: ReturnType<typeof parseNumberText>, raw: string}[]}>} */
  const streets = new Map();
  /** @param {number} siruta @param {string} type @param {string} name @param {string} numar @param {string} code @param {string} where */
  const addStreetRow = (siruta, type, name, numar, code, where) => {
    const st = streetType(type);
    if (!st) { errors.push(`${where}: unknown artery type "${type}"`); return; }
    const nm = commaDiacritics(name).trim().replace(/\s+/g, ' ');
    if (!nm || !norm(nm)) { errors.push(`${where}: empty street name`); return; }
    if (!/^\d{6}$/.test(code)) { errors.push(`${where}: postal code "${code}" is not 6 digits`); return; }
    const num = parseNumberText(numar);
    if (num.kind === 'unparsed') warn('number text not understood (the code stays valid for the street, never chosen by number)', `${where}: ${numar}`);
    // Keyed on the exact spelling: "Romană" and "Română" are two streets of Iași (diacritics-insensitive merging would
    // join them); a diacritics-insensitive query that hits both is answered with both names.
    const key = `${siruta}|${st.code}|${nm}`;
    let s = streets.get(key);
    if (!s) streets.set(key, (s = { locality: siruta, typeCode: st.code, article: st.article, spellings: new Set(), rows: [] }));
    s.spellings.add(nm);
    s.rows.push({ code, num, raw: commaDiacritics(numar).trim() });
  };

  const buc = parseCsv(src.texts.infocodBucuresti);
  const bucHead = buc.shift() || [];
  if (bucHead.length !== 9) errors.push('infocod Bucuresti: unexpected header');
  const eBuc = exp('infocodBucuresti');
  if (eBuc && buc.length !== eBuc.rows) errors.push(`infocod Bucuresti: ${buc.length} rows, verifier counted ${eBuc.rows}`);
  const sectorSiruta = new Map([...loc.values()].filter((l) => l.sector).map((l) => [l.sector, l.siruta]));
  buc.forEach((r, i) => {
    const where = `infocod Bucuresti line ${i + 2}`;
    if (r.length !== 9) { errors.push(`${where}: ${r.length} columns instead of 9`); return; }
    const [type, name, numar, code, sector, , sid] = r;
    if (!/^[1-6]$/.test(sector.trim())) { errors.push(`${where}: sector "${sector}"`); return; }
    const s = sectorSiruta.get(Number(sector));
    if (!isInt(sid) || Number(sid) !== s) { errors.push(`${where}: SIRUTA ${sid} is not sector ${sector}`); return; }
    if (code.trim().slice(0, 2) !== '0' + sector.trim()) warn('Bucharest code prefix does not name its sector', `${where}: ${code}`);
    addStreetRow(s, type, name, numar, code.trim(), where);
  });

  const big = parseCsv(src.texts.infocodPeste50k);
  big.shift();
  const eBig = exp('infocodPeste50k');
  if (eBig && big.length !== eBig.rows) errors.push(`infocod peste 50k: ${big.length} rows, verifier counted ${eBig.rows}`);
  const cityKeys = new Set();
  big.forEach((r, i) => {
    const where = `infocod peste 50k line ${i + 2}`;
    if (r.length !== 9) { errors.push(`${where}: ${r.length} columns instead of 9`); return; }
    const [judet, localitate, type, name, numar, code, sid] = r;
    const county = countyByNorm.get(norm(commaDiacritics(judet)));
    if (!county) { errors.push(`${where}: unknown county "${judet}"`); return; }
    const cityName = commaDiacritics(localitate).trim();
    if (localitate.trim() !== localitate) warn('city name with surrounding spaces (trimmed)', `${where}: "${localitate}"`);
    cityKeys.add(county.code + '|' + norm(cityName));
    let l = isInt(sid) ? loc.get(Number(sid)) : null;
    if (!(l && l.county_code === county.code && sameName(cityName, l.sirutaName))) {
      const cand = [...loc.values()].filter((x) => x.county_code === county.code && !x.sector && sameName(cityName, x.sirutaName));
      if (cand.length !== 1) { errors.push(`${where}: city "${localitate}" (SIRUTA ${sid}) cannot be placed`); return; }
      warn('city row placed by county + name (its SIRUTA did not match)', `${where}: ${sid}`);
      l = cand[0];
    }
    if (l.nameSource !== 'posta' || cmp(cityName, l.name) < 0) { l.name = cityName; l.nameSource = 'posta'; }
    addStreetRow(l.siruta, type, name, numar, code.trim(), where);
  });
  if (eBig && cityKeys.size !== eBig.cities) errors.push(`infocod peste 50k: ${cityKeys.size} cities, verifier counted ${eBig.cities}`);

  // Distinct codes of the three Poșta sheets (verifier: 37,914).
  if (expect && exp('infocodBucuresti') && exp('infocodPeste50k') && exp('infocodSub50k')) {
    const codes = new Set([...buc.map((r) => (r[3] || '').trim()), ...big.map((r) => (r[5] || '').trim()), ...sub.map((r) => (r[3] || '').trim())]);
    if (codes.size !== EXPECTED.infocodDistinctCodes) errors.push(`infocod: ${codes.size} distinct postal codes, verifier counted ${EXPECTED.infocodDistinctCodes}`);
  }

  // ---------------- display names, UAT names, homonyms ----------------
  for (const u of uats.values()) {
    const seat = [...loc.values()].find((l) => l.uat_siruta === u.siruta && l.is_seat && norm(l.name) === norm(u.name));
    if (seat) u.name = seat.name;
  }
  /** @type {Map<string, any[]>} */
  const groups = new Map();
  for (const l of loc.values()) {
    if (l.sector) continue;
    const k = l.county_code + '|' + norm(String(l.name).replace(/[âîÂÎ]/g, 'a'));
    const g = groups.get(k) || [];
    g.push(l);
    groups.set(k, g);
  }
  let homonymGroups = 0;
  let homonymLocalities = 0;
  for (const g of groups.values()) {
    const sirutaOnly = g.filter((l) => l.tip !== 'uat');
    if (sirutaOnly.length > 1) { homonymGroups++; homonymLocalities += sirutaOnly.length; }
    for (const l of g) l.display = g.length > 1 ? `${l.name} (${uats.get(l.uat_siruta)?.name})` : l.name;
  }
  for (const l of loc.values()) if (l.sector) l.display = `București (Sectorul ${l.sector})`;
  if (expect && exp('siruta')) {
    if (homonymGroups !== EXPECTED.sameCountyHomonymGroups) errors.push(`homonyms: ${homonymGroups} same-county groups, verifier counted ${EXPECTED.sameCountyHomonymGroups}`);
    if (homonymLocalities !== EXPECTED.sameCountyHomonymLocalities) errors.push(`homonyms: ${homonymLocalities} localities in them, verifier counted ${EXPECTED.sameCountyHomonymLocalities}`);
  }
  const displayKeys = new Map();
  for (const l of loc.values()) {
    const k = l.county_code + '|' + norm(l.display);
    if (displayKeys.has(k)) errors.push(`duplicate locality label "${l.display}" in ${l.county_code} (${displayKeys.get(k)}, ${l.siruta})`);
    displayKeys.set(k, l.siruta);
  }

  // ---------------- rows ----------------
  const county = [...countyByJud.values()].sort((a, b) => (a.code < b.code ? -1 : 1));
  for (const c of county) {
    if (c.code === 'B') { c.zip_prefix = '01-06'; continue; }
    /** @type {Map<string, number>} */
    const votes = new Map();
    for (const l of loc.values()) if (l.county_code === c.code && l.postal_code) votes.set(l.postal_code.slice(0, 2), (votes.get(l.postal_code.slice(0, 2)) || 0) + 1);
    c.zip_prefix = [...votes.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] || '';
    if (!c.zip_prefix) errors.push(`county ${c.code}: no postal prefix`);
  }
  const uat = [...uats.values()].map(({ siruta: s, county_code, type, name }) => ({ siruta: s, county_code, type, name })).sort((a, b) => a.siruta - b.siruta);

  // Total order (the exact spelling breaks ties between diacritics twins such as Romană / Română): ids never depend on
  // the order of the source rows.
  const streetList = [...streets.values()].sort((a, b) => a.locality - b.locality || cmp(a.typeCode, b.typeCode) ||
    cmp(norm([...a.spellings][0]), norm([...b.spellings][0])) || cmp([...a.spellings].sort(cmp)[0], [...b.spellings].sort(cmp)[0]));
  const street = [];
  const street_alias = [];
  const postal_segment = [];
  /** @type {Map<string, {code: string, locality_siruta: number, street_id: number|null}>} */
  const pcodes = new Map();
  const addCode = (/** @type {string} */ code, /** @type {number} */ l, /** @type {number|null} */ s) => { pcodes.set(`${code}|${l}|${s ?? ''}`, { code, locality_siruta: l, street_id: s }); };
  let segId = 0;
  let mergedSpellings = 0;
  streetList.forEach((s, i) => {
    const id = i + 1;
    const spellings = [...s.spellings].sort(cmp);
    if (spellings.length > 1) { mergedSpellings++; warn('one street written in several ways (first spelling kept)', spellings.join(' / ')); }
    const name = spellings[0];
    const display = displayStreet(s.typeCode, name);
    const keyText = (s.article || 'Strada') + ' ' + name;
    const search_key = ' ' + wordVariants(keyText).join(' ') + ' ';
    street.push({ id, locality_siruta: s.locality, type_code: s.typeCode, name, name_indexed: name, search_key, source: 'posta2016' });
    for (const a of new Set([norm(display), norm(name), norm(keyText)].filter(Boolean))) street_alias.push({ alias_key: a, street_id: id });
    /** @type {Map<string, {code: string, from_no: number|null, to_no: number|null, parity: string, blocks: string|null}>} */
    const segsOfStreet = new Map();
    for (const r of s.rows) {
      addCode(r.code, s.locality, id);
      /** @type {{from_no: number|null, to_no: number|null, parity: string, blocks: string|null}[]} */
      const segs = r.num.kind === 'ranges' ? r.num.ranges.map((x) => ({ from_no: x.from, to_no: x.to, parity: x.parity, blocks: null }))
        : r.num.kind === 'blocks' ? [{ from_no: null, to_no: null, parity: 'all', blocks: r.num.text }]
          : r.num.kind === 'unparsed' ? [{ from_no: null, to_no: null, parity: 'all', blocks: r.num.text }]
            : [{ from_no: null, to_no: null, parity: 'all', blocks: null }];
      for (const g of segs) segsOfStreet.set([r.code, g.from_no, g.to_no, g.parity, g.blocks].join('|'), { code: r.code, ...g });
    }
    // Segment ids in a total order of their content, not of the source rows.
    const num = (/** @type {number|null} */ v) => (v === null ? -1 : v);
    for (const g of [...segsOfStreet.values()].sort((x, y) => cmp(x.code, y.code) || num(x.from_no) - num(y.from_no) ||
      num(x.to_no) - num(y.to_no) || cmp(x.parity, y.parity) || cmp(x.blocks ?? '', y.blocks ?? ''))) {
      postal_segment.push({ id: ++segId, street_id: id, ...g });
    }
    const l = loc.get(s.locality);
    l.has_streets = 1;
  });
  for (const l of loc.values()) if (l.postal_code) addCode(l.postal_code, l.siruta, null);

  const locality = [...loc.values()].sort((a, b) => a.siruta - b.siruta).map((l) => ({
    siruta: l.siruta, uat_siruta: l.uat_siruta, county_code: l.county_code, name: l.name, display: l.display, is_seat: l.is_seat,
    sector: l.sector, postal_code: l.has_streets ? null : l.postal_code, has_streets: l.has_streets,
  }));
  /** @type {Map<string, {alias_key: string, siruta: number, kind: string}>} */
  const aliases = new Map();
  const addAlias = (/** @type {string} */ key, /** @type {number} */ s, /** @type {string} */ kind) => {
    if (!key) return;
    const k = key + '|' + s;
    if (!aliases.has(k)) aliases.set(k, { alias_key: key, siruta: s, kind });
  };
  for (const l of loc.values()) {
    for (const f of nameForms(l.name)) addAlias(f, l.siruta, 'name');
    for (const f of nameForms(commaDiacritics(l.sirutaName))) addAlias(f, l.siruta, 'siruta');
    for (const o of l.oldNames || []) for (const f of nameForms(o)) addAlias(f, l.siruta, 'posta2016');
    if (l.sector) addAlias(norm(`București Sectorul ${l.sector}`), l.siruta, 'sector');
  }
  const locality_alias = [...aliases.values()].sort((a, b) => cmp(a.alias_key, b.alias_key) || a.siruta - b.siruta);
  street_alias.sort((a, b) => cmp(a.alias_key, b.alias_key) || a.street_id - b.street_id);
  const postal_code = [...pcodes.values()].sort((a, b) => cmp(a.code, b.code) || a.locality_siruta - b.locality_siruta || (a.street_id ?? 0) - (b.street_id ?? 0));

  // ---------------- validation of the output ----------------
  const countyCodes = new Set(county.map((c) => c.code));
  const uatIds = new Set(uat.map((u) => u.siruta));
  const locIds = new Map(locality.map((l) => [l.siruta, l]));
  const streetIds = new Set(street.map((s) => s.id));
  for (const u of uat) if (!countyCodes.has(u.county_code)) errors.push(`uat ${u.siruta}: no county`);
  for (const l of locality) {
    if (!countyCodes.has(l.county_code)) errors.push(`locality ${l.siruta}: no county`);
    if (!uatIds.has(l.uat_siruta)) errors.push(`locality ${l.siruta}: no UAT`);
  }
  for (const s of street) if (locIds.get(s.locality_siruta)?.has_streets !== 1) errors.push(`street ${s.id}: orphan (locality ${s.locality_siruta})`);
  for (const g of postal_segment) if (!streetIds.has(g.street_id)) errors.push(`segment ${g.id}: orphan`);
  for (const p of postal_code) {
    if (!locIds.has(p.locality_siruta)) errors.push(`postal code ${p.code}: orphan locality`);
    if (p.street_id != null && !streetIds.has(p.street_id)) errors.push(`postal code ${p.code}: orphan street`);
    if (!/^\d{6}$/.test(p.code)) errors.push(`postal code ${p.code}: not 6 digits`);
  }
  for (const a of locality_alias) if (!locIds.has(a.siruta)) errors.push(`alias ${a.alias_key}: orphan`);
  for (const a of street_alias) if (!streetIds.has(a.street_id)) errors.push(`street alias ${a.alias_key}: orphan`);
  dupCheck(errors, 'county', county, (r) => r.code);
  dupCheck(errors, 'county siruta', county, (r) => String(r.siruta));
  dupCheck(errors, 'uat', uat, (r) => String(r.siruta));
  dupCheck(errors, 'locality', locality, (r) => String(r.siruta));
  dupCheck(errors, 'locality_alias', locality_alias, (r) => r.alias_key + '|' + r.siruta);
  dupCheck(errors, 'street', street, (r) => String(r.id));
  dupCheck(errors, 'street_alias', street_alias, (r) => r.alias_key + '|' + r.street_id);
  dupCheck(errors, 'postal_code', postal_code, (r) => `${r.code}|${r.locality_siruta}|${r.street_id ?? ''}`);
  if (expect && exp('siruta')) {
    const distinct = new Set([...loc.values()].filter((l) => l.tip !== 'uat').map((l) => l.postal_code).filter(Boolean)).size;
    if (distinct !== /** @type {any} */ (exp('siruta')).distinctLocalityCodes) errors.push(`siruta: ${distinct} distinct locality codes, verifier counted ${/** @type {any} */ (exp('siruta')).distinctLocalityCodes}`);
  }

  // Cross-checks against the derived files of sources/.
  const derived = parseCsv(src.texts.derived);
  derived.shift();
  for (const r of derived) {
    if (!isInt(r[0])) continue;
    const c = countyByJud.get(Number(r[0]));
    if (!c) { errors.push(`derived counties: JUD ${r[0]} unknown`); continue; }
    if (Number(r[1]) !== c.siruta || r[3] !== c.code || r[5] !== c.zip_prefix) warn('county differs from DERIVED-counties.csv', `${c.code}: ${r.join(';')} vs ${c.siruta};${c.zip_prefix}`);
  }
  const verifier = parseCsv(src.texts.verifier);
  verifier.shift();
  /** @type {Record<string, {mfpRows: number, mfpNamedActive: number, gazetteerStreets: number}>} */
  const perCounty = {};
  let verifierSum = 0;
  let verifierTotal = null;
  for (const r of verifier) {
    if (r[0] === 'TOTAL') { verifierTotal = Number(r[2]); continue; }
    const slug = String(r[0]).replace(/^.*?(?:judetul|municipiul)-/, '');
    const code = /** @type {any} */ (MFP_DATASET_COUNTY)[slug];
    if (!code || !countyCodes.has(code)) { errors.push(`verifier: dataset ${r[0]} does not name one of our counties`); continue; }
    if (perCounty[code]) { errors.push(`verifier: county ${code} twice`); continue; }
    if (!isInt(r[2]) || !isInt(r[10])) { errors.push(`verifier: dataset ${r[0]} has non-numeric counts`); continue; }
    verifierSum += Number(r[2]);
    perCounty[code] = { mfpRows: Number(r[2]), mfpNamedActive: Number(r[10]), gazetteerStreets: 0 };
  }
  if (Object.keys(perCounty).length !== 42) errors.push(`verifier: ${Object.keys(perCounty).length} counties instead of 42`);
  if (verifierTotal !== null && verifierTotal !== verifierSum) errors.push(`verifier: TOTAL ${verifierTotal} is not the sum ${verifierSum}`);
  for (const s of street) {
    const c = locIds.get(s.locality_siruta)?.county_code;
    if (c && perCounty[c]) perCounty[c].gazetteerStreets++;
  }

  // ---------------- report ----------------
  const multiLoc = new Map();
  for (const p of postal_code) {
    const set = multiLoc.get(p.code) || new Set();
    set.add(p.locality_siruta);
    multiLoc.set(p.code, set);
  }
  const reverseAmbiguous = [...multiLoc.entries()].filter(([, s]) => s.size > 1).map(([c]) => c).sort(cmp);
  for (const c of reverseAmbiguous) warn('postal code shared by several localities (reverse lookup answers "unknown")', c);
  const prefixMismatch = postal_code.filter((p) => {
    const l = locIds.get(p.locality_siruta);
    const pre = countyOfCode.get(l?.county_code || '')?.zip_prefix || '';
    return l && l.county_code !== 'B' && pre && p.code.slice(0, 2) !== pre;
  }).length;
  const sideOverlaps = countSideOverlaps(postal_segment);

  const tables = { county, uat, locality, locality_alias, street, street_alias, postal_code, postal_segment };
  const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
  const sources = src.meta.map((m) => ({ file: m.file, sha256: m.sha256, bytes: m.bytes, publisher: m.publisher, licence: m.licence, date: m.date, edition: m.edition, role: m.role }));
  const sourceHash = createHash('sha256').update(sources.map((s) => s.sha256).join('\n')).digest('hex');
  const sirutaEdition = /siruta_(s\d)_(\d{4})/.exec(fileOf('siruta'));
  const name = `siruta-${sirutaEdition ? sirutaEdition[2] + sirutaEdition[1] : 'x'}+infocod-2016.${sourceHash.slice(0, 10)}`;
  const report = {
    builder: BUILDER_VERSION, release: name, expectations: expect ? 'verifier counts enforced' : 'new edition: no verifier counts',
    sources, counts,
    localities: { total: locality.length, withStreets: locality.filter((l) => l.has_streets).length, withoutStreets: locality.filter((l) => !l.has_streets).length,
      displayFromPosta: [...loc.values()].filter((l) => l.nameSource === 'posta').length, homonymGroups, homonymLocalities,
      postaUatLocalities: uatLocalities, renamedAliases },
    streets: { total: street.length, mergedSpellings, segments: postal_segment.length,
      segmentsWholeStreet: postal_segment.filter((g) => g.from_no === null && g.blocks === null).length,
      segmentsBlocks: postal_segment.filter((g) => g.blocks !== null).length,
      sideRangesOverlappingTheOtherSide: sideOverlaps },
    postalCodes: { distinct: multiLoc.size, villageCodeChanged2016to2026: codeChanged, reverseAmbiguous, prefixMismatch },
    perCountyVerifier: perCounty,
    notLoaded: ['MFP 2016 street nomenclature (only a Bacău excerpt is among the local sources): streets of small towns and villages are absent, street lookups there answer no-street-data',
      'OpenStreetMap, courier nomenclatures'],
    warnings, errors,
  };
  return { name, tables, report, errors, warnings };
}

/** Two spellings of one name: at most two edits apart on every orthography form. @param {string} a @param {string} b */
function closeNames(a, b) {
  return nameForms(a).some((x) => nameForms(b).some((y) => Math.min(x.length, y.length) >= 5 && editDistance(x, y) <= 2));
}

/** @param {string} a @param {string} b */
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** @param {string} a @param {string} b */
function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

/** @template T @param {string[]} errors @param {string} what @param {T[]} rows @param {(r: T) => string} key */
function dupCheck(errors, what, rows, key) {
  const seen = new Set();
  for (const r of rows) {
    const k = key(r);
    if (seen.has(k)) { errors.push(`duplicate ${what} key ${k}`); return; }
    seen.add(k);
  }
}

/**
 * Evidence for the parity reading of single ranges. `crossSide`: an odd-side and an even-side range of the SAME street
 * with DIFFERENT codes that overlap numerically - each one is a contradiction if a same-parity range covered both
 * sides. `sameSide`: two same-side ranges with different codes that overlap - a contradiction of the one-side reading.
 * @param {any[]} segs
 */
function countSideOverlaps(segs) {
  /** @type {Map<number, any[]>} */
  const by = new Map();
  for (const g of segs) if (g.from_no !== null && g.parity !== 'all') { const l = by.get(g.street_id) || []; l.push(g); by.set(g.street_id, l); }
  let crossSide = 0;
  let sameSide = 0;
  const overlap = (/** @type {any} */ a, /** @type {any} */ b) => a.from_no <= (b.to_no ?? Infinity) && b.from_no <= (a.to_no ?? Infinity);
  for (const list of by.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.code === b.code || !overlap(a, b)) continue;
      if (a.parity === b.parity) sameSide++; else crossSide++;
    }
  }
  return { crossSide, sameSide };
}
