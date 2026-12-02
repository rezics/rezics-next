# MLIT administrative boundaries

The Ministry of Land, Infrastructure, Transport and Tourism of Japan (MLIT) published
the [National Land Numerical Information Administrative Areas N03 release](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2026.html),
with boundaries as of 1 January 2026, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
See the [MLIT terms of use](https://nlftp.mlit.go.jp/ksj/other/agreement_01.html).

REZICS extracted each feature by its five-digit local government code (`N03_007`) and
applied [EPSG:9936](https://epsg.io/9936) to the source's EPSG:6668 GeoJSON. This
transformation keeps the supplied longitude/latitude values for CRS84. REZICS rewound
rings to the RFC 7946 orientation and retained every boundary position. Overall
positional accuracy remains unspecified. Each fixture records the exact archive URL
and the SHA-256 of the downloaded archive.

| Fixture | MLIT code | Wikidata mapping | Positions |
| --- | --- | --- | ---: |
| Bunkyo Ward, Tokyo | `13105` | [Q212713](https://www.wikidata.org/wiki/Q212713) | 893 |
| Nishi Ward, Yokohama | `14103` | [Q1203393](https://www.wikidata.org/wiki/Q1203393) | 737 |

To regenerate a fixture, download its cited archive under `.temp/` and run
`python3 extract-mlit-n03.py <MLIT code> <archive path>` from this directory
using Python 3.11 or later.
