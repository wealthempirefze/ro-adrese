// Source files of a gazetteer release: where they live, what they are, their licence and publication date
// (sources/README.md). Reading is offline and local only.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_SOURCES = join(REPO, 'sources');

/** Used sources. `role` says what the build takes from each. */
export const SOURCE_FILES = Object.freeze([
  { key: 'siruta', file: 'siruta_s1_2026.csv', gz: false, publisher: 'INS', licence: 'CC BY 4.0', date: '2026-08-11', edition: 'SIRUTA semester 1 2026',
    role: 'counties, UATs, localities, village postal codes' },
  { key: 'infocodBucuresti', file: 'infocod-2016-bucuresti.csv.gz', gz: true, publisher: 'Poșta Română', licence: 'OGL-ROU-1.0', date: '2016-09-06', edition: 'Infocod Sept. 2016 cu SIRUTA, sheet Bucuresti',
    role: 'Bucharest streets and postal-code segments' },
  { key: 'infocodPeste50k', file: 'infocod-2016-peste-50k.csv.gz', gz: true, publisher: 'Poșta Română', licence: 'OGL-ROU-1.0', date: '2016-09-06', edition: 'Infocod Sept. 2016 cu SIRUTA, sheet Localitati peste 50.000 loc',
    role: 'streets and postal-code segments of the 47 cities' },
  { key: 'infocodSub50k', file: 'infocod-2016-sub-50k.csv.gz', gz: true, publisher: 'Poșta Română', licence: 'OGL-ROU-1.0', date: '2016-09-06', edition: 'Infocod Sept. 2016 cu SIRUTA, sheet Localitati sub 50.000 loc',
    role: 'natural spelling of locality names (cross-check of the village codes)' },
  { key: 'judete', file: 'siruta-judete-2013.csv', gz: false, publisher: 'INS', licence: 'OGL-ROU-1.0', date: '2013', edition: 'SIRUTA county list 2013',
    role: 'county mnemonics (AB ... B)' },
  { key: 'derived', file: 'DERIVED-counties.csv', gz: false, publisher: 'research', licence: 'derived', date: '2026-12-08', edition: 'derived county table',
    role: 'cross-check only (county code, SIRUTA, postal prefix)' },
  { key: 'verifier', file: 'VERIFIER-mfp-national-counts.csv', gz: false, publisher: 'research verifier', licence: 'derived', date: '2026-12-08', edition: 'MFP street rows per county',
    role: 'cross-check only: per-county MFP counts (the MFP layer itself is not among the local sources)' },
]);

/**
 * @param {string} [dir]
 * @param {Record<string, Buffer>} [override] raw bytes per key (tests: corrupted copies)
 * @returns {{dir: string, texts: Record<string, string>, meta: {key: string, file: string, sha256: string, bytes: number, publisher: string, licence: string, date: string, edition: string, role: string}[]}}
 */
export function readSources(dir = DEFAULT_SOURCES, override = {}) {
  /** @type {Record<string, string>} */
  const texts = {};
  const meta = [];
  for (const s of SOURCE_FILES) {
    const raw = override[s.key] ?? readFileSync(join(dir, s.file));
    const sha256 = createHash('sha256').update(raw).digest('hex');
    const bytes = s.gz ? gunzipSync(raw) : raw;
    texts[s.key] = bytes.toString('utf8').replace(/^﻿/, '');
    meta.push({ key: s.key, file: s.file, sha256, bytes: raw.length, publisher: s.publisher, licence: s.licence, date: s.date, edition: s.edition, role: s.role });
  }
  return { dir, texts, meta };
}

/**
 * `;`-separated CSV with "..." quoting ("" = one quote), CRLF or LF, `#` comment lines skipped.
 * @param {string} text @returns {string[][]}
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  let i = 0;
  const n = text.length;
  let lineStart = true;
  while (i < n) {
    const c = text[i];
    if (lineStart && !q && c === '#') { while (i < n && text[i] !== '\n') i++; i++; continue; }
    lineStart = false;
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } q = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { q = true; i++; continue; }
    if (c === ';') { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; lineStart = true; continue; }
    field += c; i++;
  }
  if (q) throw new Error('CSV: unterminated quoted field');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}
