import { isAssetShelf, type AssetShelfType } from '@rezics/client/distribution';

export { assetShelfTypes, isAssetShelf, type AssetShelfType } from '@rezics/client/distribution';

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

/** Scope the Library shortcut only to a direct asset Type selection, including an empty result. */
export function assetShelfFilter(filter: unknown): boolean {
  if (typeof filter !== 'string') return false;
  try {
    const selection: unknown = JSON.parse(filter)?.type?.in;
    return Array.isArray(selection) && selection.length > 0 && selection.every(isAssetShelf);
  } catch {
    return false;
  }
}
