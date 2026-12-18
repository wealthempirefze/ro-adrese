#!/usr/bin/env node
// Builds data/ro-adrese.json.gz from the files of sources/. Offline and deterministic: the same sources give the same
// bytes. Exits 1, writing nothing, when the sources fail validation.
//   node tools/build.mjs            build and write
//   node tools/build.mjs --check    build and compare with the committed file (exit 1 if different)
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { readSources, REPO } from './sources.mjs';
import { buildRelease } from './build-lib.mjs';

export const DATA_FILE = join(REPO, 'data', 'ro-adrese.json.gz');
export const FORMAT = 1;

/** Compact, column-ordered form of the release tables (see src/data.js for the reader). @param {ReturnType<typeof buildRelease>} rel */
export function pack(rel) {
  const t = rel.tables;
  const uatName = new Map(t.uat.map((u) => [u.siruta, u.name]));
  return {
    format: FORMAT,
    release: rel.name,
    sources: rel.report.sources.map((s) => ({ file: s.file, publisher: s.publisher, licence: s.licence, date: s.date, edition: s.edition, sha256: s.sha256 })),
    counties: t.county.map((c) => [c.code, c.name]),
    // [siruta, uat siruta, uat name, county, name, display, is seat, sector, locality-wide code, has streets]
    localities: t.locality.map((l) => [l.siruta, l.uat_siruta, uatName.get(l.uat_siruta) ?? '', l.county_code, l.name, l.display, l.is_seat, l.sector, l.postal_code, l.has_streets]),
    // [alias key, siruta]
    localityAliases: t.locality_alias.map((a) => [a.alias_key, a.siruta]),
    // [id, locality siruta, type code, name, search key]
    streets: t.street.map((s) => [s.id, s.locality_siruta, s.type_code, s.name, s.search_key]),
    // [alias key, street id]
    streetAliases: t.street_alias.map((a) => [a.alias_key, a.street_id]),
    // [street id, code, from, to, parity, blocks]
    segments: t.postal_segment.map((g) => [g.street_id, g.code, g.from_no, g.to_no, g.parity, g.blocks]),
    // [code, locality siruta, street id]
    postalCodes: t.postal_code.map((p) => [p.code, p.locality_siruta, p.street_id]),
  };
}

/** @returns {{bytes: Buffer, report: any}} */
export function buildData() {
  const rel = buildRelease(readSources());
  if (rel.errors.length) {
    const e = new Error('sources failed validation:\n' + rel.errors.slice(0, 50).join('\n'));
    /** @type {any} */ (e).report = rel.report;
    throw e;
  }
  return { bytes: gzipSync(Buffer.from(JSON.stringify(pack(rel)), 'utf8'), { level: 9 }), report: rel.report };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let built;
  try { built = buildData(); } catch (e) { process.stderr.write(String(/** @type {any} */ (e).message) + '\n'); process.exit(1); }
  if (process.argv.includes('--check')) {
    let old = null;
    try { old = readFileSync(DATA_FILE); } catch { old = null; }
    const same = old !== null && gunzipSync(old).equals(gunzipSync(built.bytes));
    process.stdout.write(same ? 'data/ro-adrese.json.gz is up to date\n' : 'data/ro-adrese.json.gz differs from a fresh build\n');
    process.exit(same ? 0 : 1);
  }
  mkdirSync(join(REPO, 'data'), { recursive: true });
  writeFileSync(DATA_FILE, built.bytes);
  writeFileSync(join(REPO, 'data', 'report.json'), JSON.stringify(built.report, null, 2) + '\n');
  const c = built.report.counts;
  process.stdout.write(`${built.report.release}: ${c.locality} localities, ${c.street} streets, ${c.postal_segment} segments, ${c.postal_code} code rows, ${built.bytes.length} bytes\n`);
}
