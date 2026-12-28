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
