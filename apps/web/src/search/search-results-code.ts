export const loadSearchResultsView = () => import('./search').then(({ SearchPage }) => ({ default: SearchPage }));
