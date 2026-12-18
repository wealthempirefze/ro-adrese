// Counts the build must reproduce on the files of sources/, measured independently on 8 Dec 2026. They apply to the named
// files only; a new edition of a source carries no expectations (the build says so in its report).
export const EXPECTED = Object.freeze({
  'siruta_s1_2026.csv': { rows: 16978, niv1: 42, niv2: 3181, niv3: 13755, comune: 2862, distinctLocalityCodes: 13754 },
  'infocod-2016-bucuresti.csv.gz': { rows: 12400 },
  'infocod-2016-peste-50k.csv.gz': { rows: 29204, cities: 47 },
  'infocod-2016-sub-50k.csv.gz': { rows: 13803, withParenthesis: 788 },
  infocodDistinctCodes: 37914,
  // "Inside one county, 407 name groups covering 910 localities share the same name" (diacritics stripped).
  sameCountyHomonymGroups: 407,
  sameCountyHomonymLocalities: 910,
});

/** The 42 county names (official spelling with comma diacritics) by INS mnemonic. */
export const COUNTY_NAMES = Object.freeze({
  AB: 'Alba', AR: 'Arad', AG: 'Argeș', BC: 'Bacău', BH: 'Bihor', BN: 'Bistrița-Năsăud', BT: 'Botoșani', BR: 'Brăila',
  BV: 'Brașov', B: 'București', BZ: 'Buzău', CL: 'Călărași', CS: 'Caraș-Severin', CJ: 'Cluj', CT: 'Constanța', CV: 'Covasna',
  DB: 'Dâmbovița', DJ: 'Dolj', GL: 'Galați', GR: 'Giurgiu', GJ: 'Gorj', HR: 'Harghita', HD: 'Hunedoara', IL: 'Ialomița',
  IS: 'Iași', IF: 'Ilfov', MM: 'Maramureș', MH: 'Mehedinți', MS: 'Mureș', NT: 'Neamț', OT: 'Olt', PH: 'Prahova',
  SJ: 'Sălaj', SM: 'Satu Mare', SB: 'Sibiu', SV: 'Suceava', TR: 'Teleorman', TM: 'Timiș', TL: 'Tulcea', VL: 'Vâlcea',
  VS: 'Vaslui', VN: 'Vrancea',
});

/** Verifier dataset slug (VERIFIER-mfp-national-counts.csv) -> county mnemonic. */
export const MFP_DATASET_COUNTY = Object.freeze({
  alba: 'AB', arad: 'AR', arges: 'AG', bacau: 'BC', bihor: 'BH', 'bistrita-nasaud': 'BN', bistrita: 'BN', botosani: 'BT', braila: 'BR',
  brasov: 'BV', bucuresti: 'B', buzau: 'BZ', calarasi: 'CL', 'caras-severin': 'CS', cluj: 'CJ', constanta: 'CT',
  covasna: 'CV', dambovita: 'DB', dolj: 'DJ', galati: 'GL', giurgiu: 'GR', gorj: 'GJ', harghita: 'HR', hunedoara: 'HD',
  ialomita: 'IL', iasi: 'IS', ilfov: 'IF', maramures: 'MM', mehedinti: 'MH', mures: 'MS', neamt: 'NT', olt: 'OT',
  prahova: 'PH', salaj: 'SJ', 'satu-mare': 'SM', sibiu: 'SB', suceava: 'SV', teleorman: 'TR', timis: 'TM', tulcea: 'TL',
  valcea: 'VL', vaslui: 'VS', vrancea: 'VN',
});
