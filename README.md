# ro-adrese

Județe, localități, străzi și coduri poștale din România, fără internet și fără dependențe.
Găsește codul poștal al unei adrese și verifică dacă un cod poștal scris de client e corect.

*English below.*

## Ce face

```js
import { postalCode, validatePostalCode, lookupPostalCode, findLocalities } from 'ro-adrese';

postalCode({ county: 'Neamț', locality: 'Roman', street: 'str. Smirodava', number: '21' });
// { status: 'ok', code: '611094', precision: 'number', locality: {...}, street: 'Smirodava' }

postalCode({ county: 'Prahova', locality: 'Breaza' });
// { status: 'ok', code: '105400', precision: 'locality', ... }

validatePostalCode({ postalCode: '600001', county: 'Neamt', locality: 'Roman', street: 'Smirodava', number: '21' });
// { valid: false, reason: 'other-address', expected: '611094' }

lookupPostalCode('611094');
// { code: '611094', localities: [{ name: 'Roman', county: 'Neamț', ... }], streets: ['Smirodava'] }

findLocalities({ county: 'BC', name: 'ones' });
// { items: [{ name: 'Onești', ... }], total: 1, truncated: false }
```

- Numele se potrivesc fără diacritice, cu ortografia veche sau nouă (â/î), cu sau fără cratimă.
- Județul se poate scrie oricum: `Bacău`, `bacau`, `BC`, `jud. Bacau`, `Sectorul 3`.
- Bucureștiul are șase sectoare. Fără sector, sectorul se ia din stradă dacă strada apare într-un singur sector.
- Nu ghicește niciodată. Dacă două localități sau două străzi se potrivesc la fel, răspunsul e `ambiguous` și primești variantele.

## Ce date conține și ce lipsește

| | |
|---|---|
| Județe | 42 |
| Localități | 13.841 (SIRUTA 2026) |
| Străzi cu coduri pe numere | 24.948, doar în București și în cele 47 de orașe mari |
| Coduri poștale | 37.890 distincte |

- În orașele mici și în sate există un singur cod pentru toată localitatea, deci nu e nevoie de stradă.
- Listele de străzi sunt ale Poștei Române din 2016. O stradă găsită există sigur. O stradă negăsită poate exista totuși, dacă e nouă: răspunsul este `not-found`, adică „nu apare în date”, nu „nu există”.

## Funcții

| Funcție | Ce întoarce |
|---|---|
| `counties()` | cele 42 de județe `{code, name}` |
| `countyCode(text)` | codul județului (`BC`, `B`) sau `null` |
| `findLocalities({county, name, limit})` | localitățile care încep cu `name` |
| `findLocality({county, locality, commune})` | localitatea cu exact acest nume, sau variantele |
| `findStreets({locality, name, limit})` | străzile care se potrivesc |
| `postalCodes({locality, street})` | codurile străzii, cu intervalele de numere |
| `postalCode({county, locality, commune, street, number})` | codul adresei, într-un singur apel |
| `validatePostalCode({postalCode, county, locality, street, number})` | `valid: true / false / null` și motivul |
| `lookupPostalCode(code)` | localitatea și străzile unui cod |
| `attribution(lang)` | textul de atribuire cerut de licențele datelor |

Valorile `status` posibile la `postalCode`: `ok`, `county-not-found`, `locality-not-found`, `locality-ambiguous`,
`street-needed`, `street-not-found`, `street-ambiguous`, `number-needed`, `number-not-in-ranges`, `number-ambiguous`.

## Licențe

- Codul: MIT (`LICENSE`).
- Datele: INS SIRUTA (CC BY 4.0) și Poșta Română Infocod 2016 (OGL-ROU-1.0). Dacă folosești datele, trebuie să afișezi
  atribuirea: `attribution()` îți dă textul gata făcut. Detalii în `DATA-LICENSE.md`.

## Pentru cine lucrează la pachet

```
npm test            # teste, fără internet
npm run build       # reface data/ro-adrese.json.gz din sources/
npm run check-data  # verifică dacă fișierul de date e la zi
```

Construirea verifică numărătorile cunoscute ale surselor și se oprește dacă un fișier e stricat.

---

## English

Romanian counties, localities, streets and postal codes, offline, no dependencies. Finds the postal code of an
address and checks a code a customer typed. See the examples above; function names and answers are in English.

- 13,841 localities (INS SIRUTA 2026), street-level codes with house-number ranges for Bucharest and the 47 largest
  cities (Poșta Română Infocod 2016), one code per locality elsewhere.
- Diacritics-insensitive, old and new orthography, county by name or code.
- Never guesses: equal candidates give `ambiguous` with the options. A street not found means "not in the 2016 data".
- Code: MIT. Data: CC BY 4.0 (INS) and OGL-ROU-1.0 (Poșta Română); show `attribution()` where you use the data.
