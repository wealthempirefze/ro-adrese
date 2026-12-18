// Lookups on the real built data (data/ro-adrese.json.gz). Addresses are public places; no personal data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/index.js';

const loc = (county, locality) => {
  const r = A.findLocality({ county, locality });
  assert.equal(r.status, 'ok', `${county} / ${locality}: ${r.status}`);
  return r.locality;
};

test('counties: 42, written in many ways', () => {
  assert.equal(A.counties().length, 42);
  for (const t of ['Bacău', 'bacau', 'BC', 'bc', 'Județul Bacău', 'jud. Bacau', 'JUDETUL BACAU']) assert.equal(A.countyCode(t), 'BC', t);
  for (const t of ['București', 'Bucuresti', 'B', 'Municipiul București', 'Sectorul 3', 'sector 3']) assert.equal(A.countyCode(t), 'B', t);
  assert.equal(A.countyCode('Satu Mare'), 'SM');
  assert.equal(A.countyCode('Bistrita Nasaud'), 'BN');
  assert.equal(A.countyCode('Atlantis'), null);
  assert.equal(A.countyCode(''), null);
});

test('localities: prefix search, diacritics and old orthography', () => {
  const r = A.findLocalities({ county: 'Bacău', name: 'ones' });
  assert.ok(r.items.some((l) => l.name === 'Onești'));
  const a = A.findLocalities({ county: 'Vâlcea', name: 'Râmnicu Vâlcea' }).items[0];
  const b = A.findLocalities({ county: 'Valcea', name: 'Rimnicu Vilcea' }).items[0];
  assert.equal(a.siruta, b.siruta);
  assert.equal(A.findLocality({ county: 'Cluj', locality: 'Cluj Napoca' }).locality.name, 'Cluj-Napoca');
});

test('localities: exact names first, the limit never drops one', () => {
  const r = A.findLocalities({ county: 'Argeș', name: 'Valea', limit: 1 });
  assert.equal(r.truncated, true);
  assert.ok(r.total > 1);
  const exact = A.findLocalities({ county: 'Argeș', name: 'Valea Mare', limit: 1 });
  assert.equal(exact.items[0].name, 'Valea Mare');
});

test('localities: same name in one county is ambiguous until the commune is written', () => {
  const r = A.findLocality({ county: 'Argeș', locality: 'Ștefănești' });
  assert.equal(r.status, 'ambiguous');
  assert.ok(r.candidates.length >= 2);
  for (const c of r.candidates) assert.ok(c.commune, 'every candidate carries its commune');
  const pick = r.candidates[0];
  const viaLabel = A.findLocality({ county: 'Argeș', locality: pick.label });
  assert.equal(viaLabel.status, 'ok');
  assert.equal(viaLabel.locality.siruta, pick.siruta);
  const viaOption = A.findLocality({ county: 'Argeș', locality: 'Stefanesti', commune: pick.commune });
  assert.equal(viaOption.locality.siruta, pick.siruta);
});

test('localities: unknown county or name', () => {
  assert.equal(A.findLocality({ county: 'Atlantis', locality: 'X' }).status, 'county-not-found');
  assert.equal(A.findLocality({ county: 'Cluj', locality: 'Nicăieri de Sus' }).status, 'locality-not-found');
  assert.equal(A.findLocality({ county: 'Cluj', locality: '' }).status, 'locality-not-found');
});

test('Bucharest: six sectors', () => {
  assert.equal(A.findLocalities({ county: 'București', name: 'București' }).total, 6);
  for (const s of [1, 2, 3, 4, 5, 6]) {
    const r = A.findLocality({ county: 'București', locality: `Sectorul ${s}` });
    assert.equal(r.status, 'ok');
    assert.equal(r.locality.sector, s);
    assert.equal(A.findLocality({ county: `Sectorul ${s}`, locality: 'București' }).locality.sector, s);
  }
  assert.equal(A.findLocality({ county: 'București', locality: 'București' }).status, 'ambiguous');
  assert.equal(A.findLocality({ county: 'Sectorul 1', locality: 'Sectorul 2' }).status, 'locality-not-found');
});

test('postal code: villages and towns without street lists have one code for the whole locality', () => {
  const r = A.postalCode({ county: 'Prahova', locality: 'Breaza', street: 'Republicii', number: '5' });
  assert.equal(r.status, 'ok');
  assert.equal(r.code, '105400');
  assert.equal(r.precision, 'locality');
  assert.equal(A.findStreets({ locality: r.locality, name: 'Republicii' }).status, 'no-street-data');
});

test('postal code: chosen by house number and side of the street', () => {
  const r = A.postalCode({ county: 'Neamț', locality: 'Roman', street: 'Smirodava', number: '21' });
  assert.deepEqual([r.status, r.code, r.precision], ['ok', '611094', 'number']);
  const s = A.postalCode({ county: 'Neamt', locality: 'Roman', street: 'str. Smirodava', number: '21A' });
  assert.equal(s.code, '611094');
});

test('postal code: a street with several codes needs the number', () => {
  const r = A.postalCode({ county: 'Neamț', locality: 'Roman', street: 'Smirodava' });
  assert.equal(r.status, 'number-needed');
  assert.equal(r.code, null);
  assert.ok(r.candidates.length > 1);
  assert.ok(r.candidates.some((c) => c.code === '611094' && /impare/.test(c.info)));
});

test('postal code: a city with street lists needs the street', () => {
  const r = A.postalCode({ county: 'Cluj', locality: 'Cluj-Napoca' });
  assert.equal(r.status, 'street-needed');
  assert.equal(r.code, null);
});

test('postal code: a street missing from the 2016 lists is not-found, never a guess', () => {
  const r = A.postalCode({ county: 'Cluj', locality: 'Cluj-Napoca', street: 'Strada Inexistentă Nicăieri', number: '1' });
  assert.equal(r.status, 'street-not-found');
  assert.equal(r.code, null);
  assert.equal(A.findStreets({ locality: r.locality, name: 'Inexistenta Nicaieri' }).status, 'not-found');
});

test('postal code: a partial street name is never accepted alone', () => {
  const r = A.postalCode({ county: 'București', locality: 'Sectorul 1', street: 'Dorobanti', number: '10' });
  assert.equal(r.status, 'street-ambiguous');
  assert.deepEqual(r.candidates, ['Calea Dorobanți', 'Piața Dorobanți']);
  const ok = A.postalCode({ county: 'București', locality: 'Sectorul 1', street: 'Calea Dorobanti', number: '10' });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.code, '010572');
});

test('postal code: Bucharest without a sector takes it from the street when only one sector lists it', () => {
  const r = A.postalCode({ county: 'București', locality: 'București', street: 'Calea Dorobanți', number: '10' });
  assert.equal(r.status, 'ok');
  assert.equal(r.locality.sector, 1);
  assert.equal(r.code, '010572');
  const none = A.postalCode({ county: 'București', locality: 'București', street: 'Strada Inexistentă Nicăieri' });
  assert.equal(none.status, 'street-not-found');
  assert.equal(none.locality, null);
  assert.equal(A.postalCode({ county: 'București', locality: 'București' }).status, 'locality-ambiguous');
});

test('postal code: two streets that differ only by diacritics are both offered', () => {
  const r = A.postalCode({ county: 'Iași', locality: 'Iași', street: 'str. Romana' });
  assert.equal(r.status, 'street-ambiguous');
  assert.deepEqual(r.candidates, ['Romană', 'Română']);
  assert.equal(A.postalCode({ county: 'Iași', locality: 'Iași', street: 'Romană' }).code, '700257');
  assert.equal(A.postalCode({ county: 'Iași', locality: 'Iași', street: 'Română' }).code, '700312');
});

test('reverse lookup', () => {
  const r = A.lookupPostalCode('611094');
  assert.equal(r.localities.length, 1);
  assert.equal(r.localities[0].name, 'Roman');
  assert.deepEqual(r.streets, ['Smirodava']);
  assert.equal(A.lookupPostalCode('105400').localities[0].name, 'Breaza');
  assert.equal(A.lookupPostalCode('999999'), null);
  assert.equal(A.lookupPostalCode('12345'), null);
  assert.equal(A.lookupPostalCode('abcdef'), null);
});

test('validate: right, wrong, unknown', () => {
  const base = { county: 'Neamț', locality: 'Roman', street: 'Smirodava', number: '21' };
  assert.deepEqual(A.validatePostalCode({ ...base, postalCode: '611094' }), { valid: true, reason: 'match', expected: '611094' });
  assert.deepEqual(A.validatePostalCode({ ...base, postalCode: '600001' }), { valid: false, reason: 'other-address', expected: '611094' });
  assert.equal(A.validatePostalCode({ ...base, postalCode: '61109' }).reason, 'format');
  assert.equal(A.validatePostalCode({ ...base, postalCode: '611 094' }).valid, true);
  assert.equal(A.validatePostalCode({ county: 'Prahova', locality: 'Breaza', postalCode: '105400' }).valid, true);
  assert.equal(A.validatePostalCode({ county: 'Prahova', locality: 'Breaza', postalCode: '611094' }).valid, false);
  // Street not in the 2016 lists, code of the same city: cannot tell.
  const city = A.validatePostalCode({ county: 'Neamț', locality: 'Roman', street: 'Strada Nouă Inexistentă', postalCode: '611094' });
  assert.deepEqual([city.valid, city.reason], [null, 'street-not-in-data']);
  // A code of another county is wrong whatever the rest says.
  const other = A.validatePostalCode({ county: 'Cluj', locality: 'Cluj-Napoca', street: 'Strada Nouă Inexistentă', postalCode: '611094' });
  assert.deepEqual([other.valid, other.reason], [false, 'other-county']);
  // Any code of the street is accepted when no number is given.
  assert.equal(A.validatePostalCode({ county: 'Neamț', locality: 'Roman', street: 'Smirodava', postalCode: '611094' }).valid, true);
});

test('attribution names both publishers and licences', () => {
  for (const lang of ['ro', 'en']) {
    const a = A.attribution(lang);
    const text = a.lines.join(' ');
    assert.match(text, /INS/);
    assert.match(text, /CC BY 4\.0/);
    assert.match(text, /Poșta Română/);
    assert.match(text, /OGL-ROU-1\.0/);
    assert.equal(a.release, A.release());
  }
});

test('every locality has a county and, without street lists, a code', () => {
  let without = 0;
  for (const c of A.counties()) {
    for (const l of A.findLocalities({ county: c.code, name: '', limit: 500 }).items) {
      assert.equal(l.countyCode, c.code);
      if (!l.hasStreets) {
        const r = A.postalCodes({ locality: l });
        if (r.status !== 'ok' || !r.codes.length) without++;
        else for (const e of r.codes) assert.match(e.code, /^\d{6}$/);
      }
    }
  }
  assert.ok(without < 5, `${without} localities without any code`);
});
