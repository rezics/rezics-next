export { libraryOffers } from '@rezics/client';

export const assetShelfTypes = [
  'rezics:CreativeAsset',
  'rezics:AssetVersion',
  'rezics:Package',
  'rezics:PackageRelease',
] as const;
export type AssetShelfType = (typeof assetShelfTypes)[number];

export function isAssetShelf(type: string | undefined): type is AssetShelfType {
  return assetShelfTypes.some((key) => type === key);
}

// A new Type starts a fresh native page without carrying another shelf's cursor, state or labels.
export function assetShelfHref(locale: string, type?: AssetShelfType) {
  return '/' + encodeURIComponent(locale) + '/library?assets=1' + (type ? '&type=' + encodeURIComponent(type) : '');
}

export function visibleAssetSubjects(
  rows: readonly { subjectId: string; subject: { type: string; id: string } | null }[],
) {
  return [
    ...new Set(
      rows.flatMap(({ subjectId, subject }) =>
        subject && isAssetShelf(subject.type) && subject.id === subjectId ? [subjectId] : [],
      ),
    ),
  ];
}
