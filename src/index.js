// @ts-check
// Romanian localities, streets and postal codes, offline. Data: INS SIRUTA 2026 (CC BY 4.0) and Poșta Română
// Infocod 2016 (OGL-ROU-1.0), built by tools/build.mjs into data/ro-adrese.json.gz. No network, no dependencies.
//
// Rules the answers follow:
//  - Names are matched without diacritics, old and new orthography (â/î) are equal, hyphen = space.
//  - Street lists exist only for Bucharest (six sectors) and the 47 largest cities. Elsewhere one code covers the
//    whole locality and street lookups answer `no-street-data`.
//  - The street lists are from 2016: a street found is proven, a street NOT found may still exist (`not-found` means
//    "not in the data", never "does not exist").
//  - Nothing is guessed: two localities or two streets that fit equally give `ambiguous` with the candidates.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { norm, nameForms, prefixRange, needleWords, commaDiacritics, TYPE_WORDS } from './keys.js';
import { displayStreet } from './types.js';

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 500;

/**
 * @typedef {{siruta: number, name: string, label: string, county: string, countyCode: string, commune: string|null,
 *   sector: number|null, isSeat: boolean, hasStreets: boolean}} Locality
 * @typedef {{code: string, street: string|null, ranges: {from: number, to: number|null, parity: 'odd'|'even'|'all'}[]|null,
 *   info: string|null, blocks: string|null}} PostalCodeEntry
 * @typedef {{siruta: number, uat: number, uatName: string, county: string, name: string, display: string, isSeat: number,
 *   sector: number|null, code: string|null, hasStreets: number}} LocRow
 * @typedef {{id: number, locality: number, typeCode: string, name: string, searchKey: string, display: string}} StreetRow
 */

// ---------------------------------------------------------------- data

/** @type {ReturnType<typeof index>|null} */
let DB = null;

/** Loads the data once (about 150 ms, 40 MB of memory). Called by every function; call it early to warm up. */
export function load() {
  if (!DB) DB = index(JSON.parse(gunzipSync(readFileSync(new URL('../data/ro-adrese.json.gz', import.meta.url))).toString('utf8')));
  return DB;
}

/** @param {any} raw */
function index(raw) {
  if (raw.format !== 1) throw new Error('ro-adrese: unknown data format ' + raw.format);
  /** @type {Map<string, string>} */ const countyName = new Map(raw.counties.map((/** @type {any} */ c) => [c[0], c[1]]));
  /** @type {Map<number, LocRow>} */ const loc = new Map();
  /** @type {Map<number, LocRow[]>} */ const byUat = new Map();
  for (const r of raw.localities) {
    const l = { siruta: r[0], uat: r[1], uatName: r[2], county: r[3], name: r[4], display: r[5], isSeat: r[6], sector: r[7], code: r[8], hasStreets: r[9] };
    loc.set(l.siruta, l);
    const g = byUat.get(l.uat) || [];
    g.push(l);
    byUat.set(l.uat, g);
  }
  /** Alias keys per county, sorted, for prefix search. @type {Map<string, [string, number][]>} */
  const aliases = new Map();
  for (const [key, s] of raw.localityAliases) {
    const l = loc.get(s);
    if (!l) continue;
    const list = aliases.get(l.county) || [];
    list.push([key, s]);
    aliases.set(l.county, list);
  }
  for (const list of aliases.values()) list.sort((a, b) => cmp(a[0], b[0]) || a[1] - b[1]);
  /** @type {Map<number, StreetRow>} */ const streets = new Map();
  /** @type {Map<number, StreetRow[]>} */ const streetsOf = new Map();
  for (const r of raw.streets) {
    const s = { id: r[0], locality: r[1], typeCode: r[2], name: r[3], searchKey: r[4], display: displayStreet(r[2], r[3]) };
    streets.set(s.id, s);
    const g = streetsOf.get(s.locality) || [];
    g.push(s);
    streetsOf.set(s.locality, g);
  }
  /** @type {Map<string, number[]>} */ const streetAlias = new Map();
  for (const [key, id] of raw.streetAliases) { const g = streetAlias.get(key) || []; g.push(id); streetAlias.set(key, g); }
  /** @type {Map<number, any[]>} */ const segs = new Map();
  for (const [id, code, from, to, parity, blocks] of raw.segments) {
    const g = segs.get(id) || [];
    g.push({ code, from, to, parity, blocks });
    segs.set(id, g);
  }
  /** @type {Map<string, {locality: number, street: number|null}[]>} */ const byCode = new Map();
  /** @type {Map<number, Set<string>>} */ const codesOfLocality = new Map();
  for (const [code, l, s] of raw.postalCodes) {
    const g = byCode.get(code) || [];
    g.push({ locality: l, street: s });
    byCode.set(code, g);
    const c = codesOfLocality.get(l) || new Set();
    c.add(code);
    codesOfLocality.set(l, c);
  }
  const sectors = [...loc.values()].filter((l) => l.sector != null).sort((a, b) => Number(a.sector) - Number(b.sector));
  return { release: String(raw.release), sources: raw.sources, counties: raw.counties.map((/** @type {any} */ c) => ({ code: c[0], name: c[1] })),
    countyName, loc, byUat, aliases, streets, streetsOf, streetAlias, segs, byCode, codesOfLocality, sectors };
}

/** Name of the data release (sources and their checksums). */
export const release = () => load().release;

/** Attribution the data licences require; show it where the data is used. @param {'ro'|'en'} [lang] */
export function attribution(lang = 'ro') {
  const d = load();
  const lines = lang === 'en'
    ? ['Localities: INS, SIRUTA register (CC BY 4.0).',
      'Postal codes and streets: Poșta Română, Infocod September 2016, published under the Open Government Licence (OGL-ROU-1.0).',
      'Not provided or endorsed by the publishers; may be incomplete or out of date.']
    : ['Localități: INS, registrul SIRUTA (CC BY 4.0).',
      'Coduri poștale și străzi: Poșta Română, Infocod septembrie 2016, publicate sub Licența pentru guvernare deschisă (OGL-ROU-1.0).',
      'Datele nu sunt oferite sau garantate de autorii lor și pot fi incomplete sau vechi.'];
  return { release: d.release, lines, sources: d.sources };
}

// ---------------------------------------------------------------- counties and localities

/** The 42 counties (Bucharest = "B"). @returns {{code: string, name: string}[]} */
export const counties = () => load().counties.map((/** @type {any} */ c) => ({ ...c }));

/**
 * "Bacău", "bacau", "BC", "Județul Bacău", "jud. Bacau", "Sectorul 3", "Municipiul București" -> "BC" / "B", else null.
 * @param {any} text @returns {string|null}
 */
export function countyCode(text) {
  const n = norm(text).replace(/^(judetul|judet|jud)\s+/, '');
  if (!n) return null;
  if (/^(municipiul\s+)?bucuresti(\s+sector(ul)?\s*[1-6])?$/.test(n) || /^sector(ul)?\s*[1-6]$/.test(n)) return 'B';
  const list = load().counties;
  const byCode = list.find((/** @type {any} */ c) => c.code.toLowerCase() === n && n.length <= 2);
  if (byCode) return byCode.code;
  return list.find((/** @type {any} */ c) => nameForms(c.name).includes(n))?.code ?? null;
}

/** @param {LocRow} r @returns {Locality} */
function toLocality(r) {
  const d = load();
  if (r.sector != null) {
    return { siruta: r.siruta, name: 'București', label: `București, Sectorul ${r.sector}`, county: 'București', countyCode: 'B', commune: null,
      sector: Number(r.sector), isSeat: false, hasStreets: r.hasStreets === 1 };
  }
  const m = /\(([^)]*)\)\s*$/.exec(r.display);
  return { siruta: r.siruta, name: r.name, label: r.display, county: d.countyName.get(r.county) ?? r.county, countyCode: r.county,
    commune: m ? m[1] : null, sector: null, isSeat: r.isSeat === 1, hasStreets: r.hasStreets === 1 };
}

/** A locality by its SIRUTA code. @param {number} siruta @returns {Locality|null} */
export function localityBySiruta(siruta) {
  const r = load().loc.get(Number(siruta));
  return r ? toLocality(r) : null;
}

/** @param {any} l @returns {LocRow|null} */
function rowOf(l) {
  const d = load();
  if (typeof l === 'number') return d.loc.get(l) ?? null;
  if (l && Number.isInteger(l.siruta)) return d.loc.get(l.siruta) ?? null;
  return null;
}

/** @param {any} limit */
const clampLimit = (limit) => Math.max(1, Math.min(MAX_LIMIT, Number(limit) > 0 ? Math.floor(Number(limit)) : DEFAULT_LIMIT));

/** Bucharest: the six sectors, or the one named in the county or the text. @param {any} county @param {any} text */
function bucharest(county, text) {
  const c = norm(county).replace(/^(judetul|judet|jud|municipiul)\s+/, '');
  const csec = /sector(?:ul)?\s*([1-6])$/.exec(c);
  const n = norm(text).replace(/^municipiul\s+/, '');
  const nsec = /^(?:bucuresti\s*)?(?:sector(?:ul)?|s)\s*([1-6])$/.exec(n);
  const all = n === '' || n === 'bucuresti';
  if (!all && !nsec) return [];
  if (csec && nsec && csec[1] !== nsec[1]) return [];
  const want = csec ? Number(csec[1]) : nsec ? Number(nsec[1]) : null;
  return load().sectors.filter((r) => want == null || Number(r.sector) === want);
}

/**
 * Localities of one county whose name starts with `name` (diacritics-insensitive). Exact names come first, so a
 * `limit` never drops one. "Name (Commune)" narrows to that commune. Bucharest: county "București" and name
 * "București" (the six sectors) or "Sectorul 3".
 * @param {{county: string, name?: string, limit?: number}} q
 * @returns {{items: Locality[], total: number, truncated: boolean}}
 */
export function findLocalities({ county, name = '', limit }) {
  const lim = clampLimit(limit);
  const code = countyCode(county);
  if (!code) return { items: [], total: 0, truncated: false };
  if (code === 'B') {
    const items = bucharest(county, name).map(toLocality);
    return { items: items.slice(0, lim), total: items.length, truncated: items.length > lim };
  }
  const d = load();
  const raw = commaDiacritics(String(name ?? '')).trim();
  const cm = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(raw);
  const base = cm ? cm[1] : raw;
  const commune = cm ? norm(cm[2]) : null;
  const keys = nameForms(base);
  const list = d.aliases.get(code) || [];
  /** @type {Set<number>} */
  const hits = new Set();
  if (!keys.length) for (const [, s] of list) hits.add(s);
  for (const k of keys) {
    const { lo, hi } = prefixRange(k);
    for (let i = lowerBound(list, lo); i < list.length && list[i][0] < hi; i++) hits.add(list[i][1]);
  }
  const out = [];
  for (const s of hits) {
    const r = /** @type {LocRow} */ (d.loc.get(s));
    const l = toLocality(r);
    if (commune !== null && !nameForms(l.commune ?? '').includes(commune)) continue;
    out.push({ l, exact: nameForms(l.name).some((f) => keys.includes(f)) });
  }
  out.sort((a, b) => Number(b.exact) - Number(a.exact) || cmp(norm(a.l.label), norm(b.l.label)) || cmp(a.l.label, b.l.label) || a.l.siruta - b.l.siruta);
  return { items: out.slice(0, lim).map((x) => x.l), total: out.length, truncated: out.length > lim };
}

/** @param {[string, number][]} list @param {string} key */
function lowerBound(list, key) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid][0] < key) lo = mid + 1; else hi = mid; }
  return lo;
}

/**
 * The locality with exactly this name in the county. Several with the same name (villages of different communes)
 * -> `ambiguous` with the candidates; write "Name (Commune)" or pass `commune` to choose.
 * @param {{county: string, locality: string, commune?: string|null}} q
 * @returns {{status: 'ok', locality: Locality} | {status: 'county-not-found'|'locality-not-found'} | {status: 'ambiguous', candidates: Locality[]}}
 */
export function findLocality({ county, locality, commune = null }) {
  const code = countyCode(county);
  if (!code) return { status: 'county-not-found' };
  const name = commune ? `${String(locality ?? '').replace(/\s*\([^)]*\)\s*$/, '')} (${commune})` : String(locality ?? '');
  const base = name.replace(/\s*\([^)]*\)\s*$/, '');
  if (code === 'B') {
    const items = bucharest(county, base).map(toLocality);
    if (!items.length) return { status: 'locality-not-found' };
    return items.length === 1 ? { status: 'ok', locality: items[0] } : { status: 'ambiguous', candidates: items };
  }
  if (!norm(base)) return { status: 'locality-not-found' };
  const forms = nameForms(commaDiacritics(base));
  const exact = findLocalities({ county: code, name, limit: MAX_LIMIT }).items.filter((l) => nameForms(l.name).some((f) => forms.includes(f)));
  if (!exact.length) return { status: 'locality-not-found' };
  if (exact.length === 1) return { status: 'ok', locality: exact[0] };
  return { status: 'ambiguous', candidates: exact };
}

// ---------------------------------------------------------------- streets

/**
 * Streets of a locality matching `name`: every word must start a word of the street (type words such as "strada",
 * "bd", "calea" are ignored when other words are given).
 * @param {{locality: Locality|number, name: string, limit?: number}} q
 * @returns {{status: 'found'|'not-found'|'too-many'|'no-street-data', names: string[], total: number}}
 */
export function findStreets({ locality, name, limit }) {
  const lim = clampLimit(limit);
  const r = rowOf(locality);
  if (!r) throw new TypeError('ro-adrese: unknown locality');
  if (r.hasStreets !== 1) return { status: 'no-street-data', names: [], total: 0 };
  const words = needleWords(name).slice(0, 12);
  if (!words.length) return { status: 'too-many', names: [], total: (load().streetsOf.get(r.siruta) || []).length };
  const rows = matchStreets(r.siruta, words);
  const names = [...new Set(rows.map((s) => s.display))].sort((a, b) => cmp(norm(a), norm(b)) || cmp(a, b));
  if (!names.length) return { status: 'not-found', names: [], total: 0 };
  if (names.length > lim) return { status: 'too-many', names: [], total: names.length };
  return { status: 'found', names, total: names.length };
}

/** @param {number} siruta @param {string[]} words @returns {StreetRow[]} */
function matchStreets(siruta, words) {
  return (load().streetsOf.get(siruta) || []).filter((s) => words.every((w) => s.searchKey.includes(' ' + w)));
}

/** Words of a street name without the type words ("Strada", "Bd."), in every orthography form. @param {string} s */
const coreForms = (s) => nameForms(s).map((f) => f.split(' ').filter((w) => !TYPE_WORDS.has(w)).join(' ')).filter(Boolean);

/**
 * The one street of a locality that a written name means: the exact spelling, then without diacritics, then the same
 * words with or without the street type ("str. Nuferilor", "Nuferilor"). Never a partial name.
 * @param {number} siruta @param {string} street
 * @returns {{status: 'ok', street: StreetRow} | {status: 'not-found'} | {status: 'ambiguous', candidates: string[]}}
 */
function resolveStreet(siruta, street) {
  const d = load();
  const asked = commaDiacritics(String(street ?? '')).trim().replace(/\s+/g, ' ');
  const key = norm(asked);
  if (!key) return { status: 'not-found' };
  let cands = (d.streetAlias.get(key) || []).map((id) => /** @type {StreetRow} */ (d.streets.get(id))).filter((s) => s.locality === siruta);
  if (!cands.length) {
    const want = new Set(coreForms(asked));
    cands = (d.streetsOf.get(siruta) || []).filter((s) => coreForms(s.display).some((f) => want.has(f)));
  }
  const tiers = [cands.filter((c) => c.display === asked), cands.filter((c) => norm(c.display) === key), cands];
  const pick = tiers.find((t) => t.length > 0) || [];
  if (!pick.length) return { status: 'not-found' };
  if (pick.length > 1) return { status: 'ambiguous', candidates: [...new Set(pick.map((s) => s.display))].sort(cmp) };
  return { status: 'ok', street: pick[0] };
}

// ---------------------------------------------------------------- postal codes

/**
 * Postal codes of a street (with the house-number ranges each one covers), or of the whole locality when `street` is
 * empty or the locality has no street data.
 * @param {{locality: Locality|number, street?: string|null}} q
 * @returns {{status: 'ok', codes: PostalCodeEntry[]} | {status: 'street-needed'|'street-not-found'} | {status: 'street-ambiguous', candidates: string[]}}
 */
export function postalCodes({ locality, street = null }) {
  const d = load();
  const r = rowOf(locality);
  if (!r) throw new TypeError('ro-adrese: unknown locality');
  if (r.hasStreets !== 1) {
    // Localities without street lists have one code; a few towns that Poșta lists as one entry too.
    const codes = r.code ? [r.code] : [...(d.codesOfLocality.get(r.siruta) || [])].sort(cmp);
    return { status: 'ok', codes: codes.map((code) => ({ code, street: null, ranges: null, info: null, blocks: null })) };
  }
  // Cities with street lists have a code per street (or per part of a street): there is no city-wide code.
  if (street == null || !norm(street)) return { status: 'street-needed' };
  const s = resolveStreet(r.siruta, street);
  if (s.status === 'not-found') return { status: 'street-not-found' };
  if (s.status === 'ambiguous') return { status: 'street-ambiguous', candidates: s.candidates };
  return { status: 'ok', codes: entriesOf(d.segs.get(s.street.id) || [], s.street.display) };
}

/**
 * The postal code of an address, in one call.
 *  - `precision`: 'locality' (one code for the whole locality), 'street' (one code for the whole street) or 'number'
 *    (chosen by the house number).
 *  - No code is returned when the answer would be a guess; `status` says why and `candidates` lists the options.
 * @param {{county: string, locality: string, commune?: string|null, street?: string|null, number?: string|number|null}} q
 * @returns {{status: 'ok', code: string, precision: 'locality'|'street'|'number', locality: Locality, street: string|null}
 *   | {status: 'county-not-found'|'locality-not-found', code: null}
 *   | {status: 'locality-ambiguous', code: null, candidates: Locality[]}
 *   | {status: 'street-needed'|'street-not-found', code: null, locality: Locality|null}  (null: Bucharest, no sector, street in no sector's list)
 *   | {status: 'street-ambiguous', code: null, locality: Locality, candidates: string[]}
 *   | {status: 'number-needed'|'number-not-in-ranges'|'number-ambiguous', code: null, locality: Locality, street: string, candidates: PostalCodeEntry[]}}
 */
export function postalCode({ county, locality, commune = null, street = null, number = null }) {
  const found = findLocality({ county, locality, commune });
  if (found.status === 'county-not-found' || found.status === 'locality-not-found') return { status: found.status, code: null };
  /** @type {Locality} */
  let loc;
  if (found.status === 'ambiguous') {
    // Bucharest without a sector: the street decides when it is listed in exactly one sector.
    const sectors = found.candidates.filter((l) => l.sector != null);
    if (sectors.length !== found.candidates.length || !street || !norm(street)) return { status: 'locality-ambiguous', code: null, candidates: found.candidates };
    const fits = sectors.filter((l) => resolveStreet(l.siruta, String(street)).status !== 'not-found');
    if (fits.length === 0) return { status: 'street-not-found', code: null, locality: null };
    if (fits.length > 1) return { status: 'locality-ambiguous', code: null, candidates: fits };
    loc = fits[0];
  } else {
    loc = found.locality;
  }
  const res = postalCodes({ locality: loc, street });
  if (res.status === 'street-needed' || res.status === 'street-not-found') return { status: res.status, code: null, locality: loc };
  if (res.status === 'street-ambiguous') return { status: 'street-ambiguous', code: null, locality: loc, candidates: res.candidates };
  const entries = res.codes;
  if (!entries.length) return { status: 'locality-not-found', code: null };
  if (entries[0].street == null) return { status: 'ok', code: entries[0].code, precision: 'locality', locality: loc, street: null };
  const streetName = /** @type {string} */ (entries[0].street);
  if (entries.length === 1) return { status: 'ok', code: entries[0].code, precision: 'street', locality: loc, street: streetName };
  const n = houseNumber(number);
  if (n == null) return { status: 'number-needed', code: null, locality: loc, street: streetName, candidates: entries };
  const hit = [...new Set(entries.filter((e) => e.ranges && e.ranges.some((x) => inRange(n, x))).map((e) => e.code))];
  if (hit.length === 1) return { status: 'ok', code: hit[0], precision: 'number', locality: loc, street: streetName };
  return { status: hit.length ? 'number-ambiguous' : 'number-not-in-ranges', code: null, locality: loc, street: streetName, candidates: entries };
}

/**
 * Where a postal code belongs: its localities (more than one for a few shared codes) and the streets it covers.
 * @param {string|number} code @returns {{code: string, localities: Locality[], streets: string[]}|null} null = not a known code
 */
export function lookupPostalCode(code) {
  const c = String(code ?? '').trim();
  if (!/^\d{6}$/.test(c)) return null;
  const d = load();
  const rows = d.byCode.get(c);
  if (!rows) return null;
  const locs = [...new Set(rows.map((r) => r.locality))].map((s) => toLocality(/** @type {LocRow} */ (d.loc.get(s))));
  const streets = [...new Set(rows.filter((r) => r.street != null).map((r) => /** @type {StreetRow} */ (d.streets.get(/** @type {number} */ (r.street))).display))]
    .sort((a, b) => cmp(norm(a), norm(b)) || cmp(a, b));
  return { code: c, localities: locs, streets };
}

/**
 * Is `postalCode` right for this address?
 *  - valid true: it is the code of the address (or one of the street's codes when the number does not decide).
 *  - valid false: it is wrong; `expected` holds the right code when the address alone gives one.
 *  - valid null: cannot tell (the locality is ambiguous, or the street is not in the 2016 lists).
 * @param {{postalCode: string|number, county: string, locality: string, commune?: string|null, street?: string|null, number?: string|number|null}} q
 * @returns {{valid: boolean|null, reason: string, expected: string|null}}
 */
export function validatePostalCode({ postalCode: given, county, locality, commune = null, street = null, number = null }) {
  const code = String(given ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return { valid: false, reason: 'format', expected: null };
  const known = lookupPostalCode(code);
  const r = postalCode({ county, locality, commune, street, number });
  const cc = countyCode(county);
  if (r.status === 'ok') return r.code === code ? { valid: true, reason: 'match', expected: r.code } : { valid: false, reason: known ? 'other-address' : 'unknown-code', expected: r.code };
  if (r.status === 'number-needed' || r.status === 'number-not-in-ranges' || r.status === 'number-ambiguous') {
    return r.candidates.some((e) => e.code === code) ? { valid: true, reason: 'code-of-street', expected: null } : { valid: false, reason: known ? 'other-address' : 'unknown-code', expected: null };
  }
  if (!known) return { valid: false, reason: 'unknown-code', expected: null };
  if (cc && known.localities.every((l) => l.countyCode !== cc)) return { valid: false, reason: 'other-county', expected: null };
  if (r.status === 'street-needed' || r.status === 'street-not-found' || r.status === 'street-ambiguous') {
    const inPlace = r.locality ? [r.locality.siruta] : load().sectors.map((x) => x.siruta);
    return known.localities.some((l) => inPlace.includes(l.siruta)) ? { valid: null, reason: 'street-not-in-data', expected: null } : { valid: false, reason: 'other-locality', expected: null };
  }
  if (r.status === 'locality-ambiguous') {
    return known.localities.some((l) => r.candidates.some((c) => c.siruta === l.siruta)) ? { valid: null, reason: 'locality-ambiguous', expected: null } : { valid: false, reason: 'other-locality', expected: null };
  }
  return { valid: null, reason: r.status, expected: null };
}

// ---------------------------------------------------------------- helpers

/** "12", "12A", "nr. 12 bl. 3" -> 12; nothing usable -> null. @param {any} v */
function houseNumber(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? v : null;
  const m = /\d+/.exec(String(v ?? ''));
  return m ? Number(m[0]) : null;
}

/** @param {number} n @param {{from: number, to: number|null, parity: string}} r */
function inRange(n, r) {
  if (n < r.from || (r.to != null && n > r.to)) return false;
  return r.parity === 'all' || (r.parity === 'odd') === (n % 2 === 1);
}

/** "numere impare 1-49": one side named when every range is on it, otherwise the bare ranges. @param {{from: number, to: number|null, parity: string}[]} ranges */
function infoText(ranges) {
  const one = (/** @type {any} */ r) => (r.to === r.from ? String(r.from) : `${r.from}-${r.to == null ? 'T' : r.to}`);
  const sides = new Set(ranges.map((r) => r.parity));
  const list = ranges.map(one).join(', ');
  if (sides.size === 1 && sides.has('odd')) return 'numere impare ' + list;
  if (sides.size === 1 && sides.has('even')) return 'numere pare ' + list;
  return 'nr. ' + list;
}

/**
 * Segments of one street -> one entry per code. A code for the whole street carries no ranges; codes valid only for
 * some numbers carry them; codes given for blocks only carry the block text. Order: whole street, by first number, blocks.
 * @param {any[]} segs @param {string} display @returns {PostalCodeEntry[]}
 */
function entriesOf(segs, display) {
  /** @type {Map<string, any[]>} */
  const by = new Map();
  for (const g of segs) { const l = by.get(g.code) || []; l.push(g); by.set(g.code, l); }
  const out = [];
  for (const [code, list] of by) {
    const whole = list.some((g) => g.from == null && g.blocks == null);
    const numeric = list.filter((g) => g.from != null);
    const ranges = !whole && numeric.length ? numeric.map((g) => ({ from: g.from, to: g.to, parity: g.parity })) : null;
    const blocks = !whole && !ranges ? list.map((g) => g.blocks).filter(Boolean).join('; ') || null : null;
    const rank = whole ? 0 : ranges ? 1 : 2;
    out.push({ entry: { code, street: display, ranges, info: ranges ? infoText(ranges) : null, blocks }, rank, first: ranges ? Math.min(...ranges.map((r) => r.from)) : 0 });
  }
  out.sort((a, b) => a.rank - b.rank || a.first - b.first || cmp(a.entry.code, b.entry.code));
  return out.map((x) => /** @type {PostalCodeEntry} */ (x.entry));
}

/** @param {string} a @param {string} b */
function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
