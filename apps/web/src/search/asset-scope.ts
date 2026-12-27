import type { SearchLoaderDeps } from './search-params';

export function assetScope(state: SearchLoaderDeps) {
  const types = state.facets.type;
  if (
    state.type ||
    state.kinds?.length ||
    state.geo ||
    state.resourceScope ||
    !types?.length ||
    new Set(types).size !== types.length ||
    !types.every((type) => type === 'rezics:CreativeAsset' || type === 'rezics:AssetVersion')
  )
    return;
  return types;
}
