# sources

Raw public files the data is built from (downloaded on 8 Dec 2026). Do not edit them: `npm run build` reads them and
checks their known row counts.

| File | What | Source | Licence |
|---|---|---|---|
| siruta_s1_2026.csv | SIRUTA register, semester 1 2026 (16,978 rows) | https://data.gov.ro/dataset/siruta_s1-2026 | CC BY 4.0 (INS) |
| infocod-2016-bucuresti.csv.gz | Poșta Română postal codes, sheet Bucharest, as `;`-CSV | https://data.gov.ro/dataset/coduri-postale-romania | OGL-ROU-1.0 |
| infocod-2016-peste-50k.csv.gz | same, sheet "localities over 50,000 inhabitants" | same | OGL-ROU-1.0 |
| infocod-2016-sub-50k.csv.gz | same, sheet "localities under 50,000 inhabitants" | same | OGL-ROU-1.0 |
| siruta-judete-2013.csv | County list with INS codes (AB ... B) | https://data.gov.ro/dataset/siruta | OGL-ROU-1.0 |
| OGL-ROU-1.0.txt | Licence text | https://data.gov.ro | - |
| DERIVED-counties.csv | County code, SIRUTA, name, INS code, NUTS3, 2-digit postal prefix, computed from the files above (cross-check only) | derived | - |
| VERIFIER-mfp-national-counts.csv | Street row counts per county of the Ministry of Finance street lists (cross-check only; the lists themselves are not included) | derived from data.gov.ro, OGL-ROU-1.0 | - |
