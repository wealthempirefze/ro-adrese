# Licențele datelor / Data licences

The code of this package is under the MIT licence (`LICENSE`). The data in `sources/` and the file built from it,
`data/ro-adrese.json.gz`, come from public Romanian datasets under their own licences:

| Data | Publisher | Source | Licence |
|---|---|---|---|
| SIRUTA register, semester 1 2026 (counties, communes, towns, villages, village postal codes) | Institutul Național de Statistică (INS) | https://data.gov.ro/dataset/siruta_s1-2026 | CC BY 4.0 |
| County list with INS codes (AB ... B), 2013 | INS | https://data.gov.ro/dataset/siruta | OGL-ROU-1.0 |
| Postal codes "Infocod Sept. 2016 cu SIRUTA" (streets, house-number ranges, codes) | Poșta Română | https://data.gov.ro/dataset/coduri-postale-romania | OGL-ROU-1.0 |

- CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
- OGL-ROU-1.0 (Licența pentru guvernare deschisă v1.0): full text in `sources/OGL-ROU-1.0.txt`.

## Atribuire / Attribution

Where you show or use the data, show this text (also given by `attribution('ro')` / `attribution('en')`):

> Localități: INS, registrul SIRUTA (CC BY 4.0). Coduri poștale și străzi: Poșta Română, Infocod septembrie 2016,
> publicate sub Licența pentru guvernare deschisă (OGL-ROU-1.0). Datele nu sunt oferite sau garantate de autorii lor
> și pot fi incomplete sau vechi.

## Changes made to the data

The source files are kept unchanged in `sources/` (the Infocod sheets converted to `;`-separated CSV and gzipped).
`tools/build.mjs` joins them: SIRUTA names are rewritten in natural case with comma diacritics, Poșta's spelling is
used when it names the same locality, house-number texts are read into ranges, and rows that cannot be tied to a
locality with certainty are left out (listed in `data/report.json`). Nothing is added that is not in the sources.

The publishers do not endorse this package. The data may be incomplete or out of date: the street lists are from
2016.
