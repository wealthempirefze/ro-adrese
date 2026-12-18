// The committed data file is exactly what the sources build into, and the build rejects damaged sources.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildData, DATA_FILE } from '../tools/build.mjs';
import { buildRelease, parseNumberText } from '../tools/build-lib.mjs';
import { readSources } from '../tools/sources.mjs';

test('data/ro-adrese.json.gz is a fresh build of sources/', () => {
  const fresh = gunzipSync(buildData().bytes);
  const committed = gunzipSync(readFileSync(DATA_FILE));
  assert.ok(fresh.equals(committed), 'run: npm run build');
});

test('known counts of the 2026 / 2016 sources', () => {
  const rel = buildRelease(readSources());
  assert.deepEqual(rel.errors, []);
  assert.equal(rel.report.counts.county, 42);
  assert.equal(rel.report.counts.locality, 13841);
  assert.equal(rel.report.counts.street, 24948);
  assert.equal(rel.report.localities.homonymGroups, 407);
});

test('a damaged source fails the build', () => {
  const src = readSources();
  const lines = src.texts.siruta.split('\n');
  lines.splice(5, 1);
  const rel = buildRelease({ ...src, texts: { ...src.texts, siruta: lines.join('\n') } });
  assert.ok(rel.errors.length > 0);
});

test('house-number text of the postal file', () => {
  assert.deepEqual(parseNumberText(''), { kind: 'all' });
  assert.deepEqual(parseNumberText('nr. 15-29'), { kind: 'ranges', ranges: [{ from: 15, to: 29, parity: 'odd' }] });
  assert.deepEqual(parseNumberText('nr. 2-T'), { kind: 'ranges', ranges: [{ from: 2, to: null, parity: 'even' }] });
  assert.deepEqual(parseNumberText('nr. 1-10'), { kind: 'ranges', ranges: [{ from: 1, to: 10, parity: 'all' }] });
  assert.equal(parseNumberText('bl. A1, A2').kind, 'blocks');
});
