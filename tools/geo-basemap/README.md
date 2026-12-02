# Regional basemap delivery

REZICS geography uses MapLibre with PMTiles for geographic context. The public basemap release contains attributed source data, a MapLibre style and self-hosted glyphs. The authenticated Web map fetches REZICS locations and aggregates from Kernel with current disclosure and `private, no-store`. [Geo contract](../../docs/geo.md) · [PMTiles in MapLibre](https://docs.protomaps.com/pmtiles/maplibre)

## Build and inspect the development bundle

Install the pinned [PMTiles CLI v1.30.0](https://github.com/protomaps/go-pmtiles/releases/tag/v1.30.0) for the host. From the repository root, run:

```sh
bun tools/geo-basemap/build.ts --pmtiles /path/to/pmtiles
bun tools/geo-basemap/serve.ts --port 4127
```

The builder extracts Japan overview (zoom 0–7), Tokyo and Hachiōji (0–14), and Taipei (0–14) from the pinned Protomaps snapshot. It verifies each archive, records the bytes and SHA-256 of the released files, and stages the complete version before atomically swapping `.temp/geo-basemap/manifest.json`. The archive, matching style and glyphs share an immutable version. The regional style carries the OpenStreetMap contributors, Protomaps and Natural Earth credits. Noto glyph pages and the OFL notice are included with the release. [Sample configuration](regions/sample.json) · [Protomaps basemap sources and terms](https://github.com/protomaps/basemaps#licensing-and-attribution-guidelines) · [MapLibre demo font source](https://github.com/maplibre/demotiles/tree/601ae60796ceceda2cbd2ed3d2ea92d17a84be4b/font)

Set `REZICS_GEO_BASEMAP_PORT=4127` when starting Web through Vite. Web requests `/geo-basemap/manifest.json` on its own origin. The Vite proxy sends the request to the basemap listener without the session cookie or Authorization header. The loader resolves PMTiles and glyph paths within the pinned release. MapLibre's PMTiles protocol and attribution control use the resulting style.

Web can select an explicit region ID or pass its current viewport. Viewport selection looks for a region covering the center, prefers native zoom coverage, and then picks the region covering the most of the window. Longitude bounds can cross the antimeridian. The loader reports an unavailable basemap when the center is outside the published regions.

## Add a region or change the active version

Copy the sample configuration into `.temp/`. Add a unique region ID, title, Web Mercator longitude/latitude bounds and a zoom interval. For regions that cross 180°, use one archive for each side. A different snapshot requires a stable HTTPS URL, exact length and strong ETag. Stage and inspect the output, then activate the printed version.

```sh
bun tools/geo-basemap/build.ts --config .temp/regions.json --pmtiles /path/to/pmtiles --stage-only
bun tools/geo-basemap/build.ts --activate VERSION
```

Keep previous versions available while clients hold their styles. Activate their version IDs to roll back. Release version IDs incorporate the staged content, so changed assets produce new URLs. Publish changes at a new immutable version.

## Verify HTTP delivery and viewport cost

```sh
bun test tools/geo-basemap/serve.test.ts apps/web/tests/geo-basemap.test.ts apps/web/tests/geo-map-layers.test.ts apps/web/tests/geo-map-overlay.test.ts
bun -i tools/geo-basemap/measure.ts --url http://127.0.0.1:4127/
bun -i tools/geo-basemap/measure.ts --url http://127.0.0.1:4127/ --expected-version VERSION --previous-version PREVIOUS
```

The HTTP tool checks strong validators, manifest revalidation, single ranges, stale `If-Range`, and unsatisfiable ranges. It reports HTTP requests, transferred bytes, p50/p95 response time and tile hits for cold and warm archive-directory reads at several zooms. Warm archive-directory reads still request tile content. The tool models a flat 512-pixel Web Mercator tile grid and measures sequential HTTP fetches. A cutout may omit tiles outside its footprint or over open water.

For managed acceptance, place the complete versioned directory on the managed host before switching its active manifest. The Web ingress forwards `/geo-basemap/` to the asset origin and strips that prefix and viewer credentials. Preserve byte ranges, validators and the identity representation through ingress. Keep the mutable manifest revalidated and versioned assets publicly immutable. Run the HTTP measurement against the managed Web URL with `/geo-basemap/` appended. The report verifies each selected region's style and representative Latin and CJK glyph pages against the manifest, including their media types, cache directives, conditional reads and SHA-256. Pass `--previous-version` to verify the previous version's matching assets after a switch.

The [Vite ingress test](../../apps/web/tests/geo-basemap-ingress.test.ts) exercises development and bundled preview routing, including Range, ETag and credential isolation ahead of the Web handler. Submit it through the repository's managed check placement:

```sh
bun scripts/worker-check.ts -- bun test apps/web/tests/geo-basemap-ingress.test.ts
```

The dynamic layer check uses the Web client's current Kernel session. Change zoom in a dense city window, renew the request after grant invalidation, and confirm that the dynamic source has no points or aggregate counts after a denied read. Preserve the Kernel response's cluster counts and cursor through the renderer adapter. [Range semantics](https://www.rfc-editor.org/rfc/rfc9110.html#name-range) · [PMTiles storage and CORS](https://docs.protomaps.com/pmtiles/cloud-storage)
