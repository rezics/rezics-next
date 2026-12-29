import {
  ASSET_LIST_BUCKET_LIMIT,
  assetResults,
  pickText,
  type AssetDiscovery,
  type AssetEvidence,
  type AssetSelection,
  type AssetVersionEvidence,
} from '@rezics/composition';
import { entryById, type CatalogueEntry } from '../fixtures/zone-catalogue';
import { searchHit } from '../fixtures/zone-catalogue-read';

export function exampleAssetDiscovery(
  entries: CatalogueEntry[],
  members: CatalogueEntry[],
  config: AssetDiscovery,
  selection: AssetSelection | undefined,
  locale: string,
  limit: number,
  cursor: string | null,
) {
  const ref = (entry: CatalogueEntry) => ({ id: entry.id, label: pickText(entry.labels, locale).text });
  const targets = (entry: CatalogueEntry, property: string) =>
    (entry.items?.[property] ?? []).flatMap((id) => {
      const target = entryById.get(id);
      return target ? [target] : [];
    });
  const versions = new Map<string, AssetVersionEvidence[]>();
  for (const entry of members) {
    if (entry.type !== 'rezics:AssetVersion') continue;
    const links = targets(entry, 'rezics:versionOfAsset');
    if (links.length !== 1) continue;
    const id = links[0]!.id;
    const format = entry.values?.['schema:encodingFormat'];
    const versionLabel = entry.values?.['rezics:versionLabel'];
    const license = entry.values?.['rezics:licenseName'];
    const formats: AssetVersionEvidence['formats'] = targets(entry, 'rezics:hasFile').flatMap((file) => {
      const code = file.values?.['schema:encodingFormat'];
      return file.type === 'schema:MediaObject' && code ? [{ format: code, file: ref(file) }] : [];
    });
    if (format && !formats.some((file) => file.format === format)) formats.push({ format });
    const rows = versions.get(id) ?? [];
    rows.push({
      version: { ...ref(entry), ...(versionLabel ? { versionLabel } : {}) },
      formats,
      licenses: license ? [license] : [],
      targets: targets(entry, 'rezics:compatibleWith').map(ref),
    });
    versions.set(id, rows);
  }
  const evidence = entries.map((entry): AssetEvidence => {
    const kind = entry.values?.['rezics:assetKind'];
    const subtype = entry.values?.['rezics:assetSubtype'];
    return {
      id: entry.id,
      title: ref(entry).label,
      description: pickText(entry.descriptions, locale).text,
      ...(kind ? { kind } : {}),
      subtypes: subtype ? [subtype] : [],
      authors: targets(entry, 'schema:author').map(ref),
      versions: versions.get(entry.id) ?? [],
    };
  });
  const { matches, facets } = assetResults(config, evidence, selection, locale, true, ASSET_LIST_BUCKET_LIMIT);
  const offset = cursor?.match(/^assets-at-([1-9]\d{0,3})$/)?.[1];
  const start = offset ? Number(offset) : 0;
  const subjects = entries
    .filter(({ id }) => matches.has(id))
    .slice(start, start + limit)
    .map((entry) => ({
      ...searchHit(entry, locale),
      asset: matches.get(entry.id)!,
    }));
  const next = matches.size > start + limit ? 'assets-at-' + (start + limit) : null;
  return { subjects, next, assetFacets: facets };
}
