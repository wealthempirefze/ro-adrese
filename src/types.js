// @ts-check
// Artery types of the Poșta Română postal-code file (Infocod 2016, column "Tip artera") -> the short code stored in
// street.type_code (Ministry of Finance codes of nomtipartere.xml where one exists) and the article form a buyer and a
// courier write in front of the name ("Bulevardul X", "Calea X"). Streets of type "Stradă" are shown without the type,
// as couriers show them ("Nuferilor"); every other type is shown with its article ("Calea Dorobanți", "Aleea I Rovine").
import { commaDiacritics, norm } from './keys.js';

/** norm(Infocod type) -> [type_code, article]. @type {Record<string, [string, string]>} */
const TYPES = {
  strada: ['Str', ''], bulevard: ['Bld', 'Bulevardul'], alee: ['Ale', 'Aleea'], intrare: ['Int', 'Intrarea'],
  cale: ['Cal', 'Calea'], sosea: ['Șos', 'Șoseaua'], piata: ['Pța', 'Piața'], drum: ['Drm', 'Drumul'],
  fundatura: ['Fdt', 'Fundătura'], splai: ['Spl', 'Splaiul'], stradela: ['Std', 'Stradela'], fundac: ['Fdc', 'Fundacul'],
  prelungire: ['Prl', 'Prelungirea'], pasaj: ['Psj', 'Pasajul'], ulita: ['Ulț', 'Ulița'], trecatoare: ['Trc', 'Trecătoarea'],
  parc: ['Prc', 'Parcul'], colonie: ['Col', 'Colonia'], sir: ['Șir', 'Șirul'], vad: ['Vad', 'Vadul'], scuar: ['Scu', 'Scuarul'],
  pod: ['Pod', 'Podul'], pietonal: ['Ptn', 'Pietonal'], piateta: ['Pță', 'Piațeta'], hotar: ['Hot', 'Hotarul'],
  varianta: ['Var', 'Varianta'], statia: ['Stația', 'Stația'], esplanada: ['Esplanadă', 'Esplanada'], suis: ['Suiș', 'Suișul'],
  rampa: ['Rampa', 'Rampa'], poteca: ['Potecă', 'Poteca'], poligon: ['Poligon', 'Poligonul'], platou: ['Platou', 'Platoul'],
  camp: ['Câmp', 'Câmpul'], curte: ['Cte', 'Curtea'], cartier: ['Car', 'Cartierul'], canton: ['Can', 'Cantonul'],
  canal: ['Canal', 'Canalul'],
};

/**
 * Infocod type text ("Stradă", "Stradă ", "Sosea", "Alee III") -> {code, article} or null when the type is unknown
 * (the build reports it; an unknown type is never guessed).
 * @param {any} raw @returns {{code: string, article: string}|null}
 */
export function streetType(raw) {
  const t = commaDiacritics(String(raw ?? '')).trim().replace(/\s+/g, ' ');
  const m = /^(.*?)(?:\s+([IVX]+))?$/.exec(t);
  const base = norm(m ? m[1] : t);
  const roman = m && m[2] ? m[2] : '';
  const hit = TYPES[base];
  if (!hit) return null;
  return { code: hit[0] + (roman ? ' ' + roman : ''), article: hit[1] + (roman ? ' ' + roman : '') };
}

/** Article of a stored type_code ("Bld" -> "Bulevardul", "Ale II" -> "Aleea II"). @param {any} code */
export function articleOf(code) {
  const c = String(code ?? '');
  const m = /^(.*?)(?:\s+([IVX]+))?$/.exec(c);
  const base = m ? m[1] : c;
  const roman = m && m[2] ? ' ' + m[2] : '';
  for (const [, [k, article]] of Object.entries(TYPES)) if (k === base) return (article + roman).trim();
  return '';
}

/** Name as people write it: "<Article> <name>", or the bare name for "Stradă". @param {any} typeCode @param {any} name */
export function displayStreet(typeCode, name) {
  const a = articleOf(typeCode);
  return a ? `${a} ${name}` : String(name);
}
