// @ts-check
// Text keys shared by the offline build (tools/) and the lookups (src/index.js), so a stored search key and a query key
// are always made by the same code. `norm`: lower case, no diacritics, every non [a-z0-9] run -> one space.

/** @param {any} s @returns {string} */
export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Cedilla s/t (old encodings, Infocod and SIRUTA) -> comma-below letters; NFC. @param {any} s */
export function commaDiacritics(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/ş/g, 'ș').replace(/Ş/g, 'Ș')
    .replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț');
}

/**
 * Old and new orthography are the same name : the a and i readings of the circumflex letters.
 * Applied to the text WITH diacritics. @param {any} s @returns {string[]}
 */
export function nameForms(s) {
  const t = String(s ?? '');
  return [...new Set([norm(t), norm(t.replace(/[âîÂÎ]/g, 'a')), norm(t.replace(/[âîÂÎ]/g, 'i'))])].filter(Boolean);
}

/** Every word of a name plus its a/i orthography variants (street search keys). @param {any} s @returns {string[]} */
export function wordVariants(s) {
  const out = new Set();
  for (const f of nameForms(s)) for (const w of f.split(' ')) if (w) out.add(w);
  return [...out];
}

// Lower-case Romanian function words inside place names ("Valea lui Mihai", "Sânmartin de Beiuș").
const SMALL = new Set(['de', 'din', 'lui', 'la', 'pe', 'cu', 'sub', 'peste', 'dintre', 'spre', 'si', 'și', 'în', 'in']);

/**
 * SIRUTA spelling (UPPER CASE, cedillas) -> natural case with comma diacritics. Used only when no Poșta spelling joins.
 * @param {any} upper @returns {string}
 */
export function naturalCase(upper) {
  const s = commaDiacritics(String(upper ?? '').trim().replace(/\s+/g, ' ')).toLowerCase();
  let first = true;
  return s.split(' ').map((word) => {
    const out = word.split('-').map((p, i) => {
      if (!p) return p;
      if (!first && i === 0 && SMALL.has(p)) return p;
      if (/^[ivx]+$/.test(p) && p.length <= 4 && !first) return p.toUpperCase();
      // "c.a.rosetti" -> "C.A.Rosetti"
      return p.replace(/(^|\.)([^.])/g, (m, dot, ch) => dot + ch.toUpperCase());
    }).join('-');
    first = false;
    return out;
  }).join(' ');
}

/** Lower bound / exclusive upper bound of a prefix range over keys made of [a-z0-9 ]. @param {string} key */
export function prefixRange(key) {
  return { lo: key, hi: key + '{' }; // '{' sorts after 'z' and after every other key character
}

// Words that name an artery type in a search needle; dropped when the needle has other words (type-insensitive search).
// Common abbreviations plus the article forms of every Poșta type.
export const TYPE_WORDS = new Set((
  'strada str bulevardul bulevard bdul bd blvd b dul calea cal aleea al soseaua sos ' +
  'intrarea int intr piata pta p ta splaiul splai spl drumul fundatura fnd fdt fund fundac fundacul ulita ulicioara ' +
  'prelungirea prel stradela pasajul pasaj cartierul cart bld blv bul ' +
  'alee cale sosea intrare drum prelungire ulita trecatoarea trecatoare parcul parc colonia colonie sirul sir ' +
  'scuarul scuar vadul vad podul pod pietonal hotarul hotar piateta varianta statia esplanada suisul rampa poteca ' +
  'poligonul platoul campul curtea cartier cantonul canalul'
).split(' '));

/** Words of a street needle that must all be word prefixes of the street key. @param {any} needle @returns {string[]} */
export function needleWords(needle) {
  const words = [...new Set(norm(needle).split(' ').filter(Boolean))];
  const named = words.filter((w) => !TYPE_WORDS.has(w));
  return named.length ? named : words;
}
