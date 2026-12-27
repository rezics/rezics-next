import { admitSavedQuerySelection, type SavedQueryInput } from '../../../../../search/saved-query-selection';

export type {
  SavedQueryHandoff,
  SavedQueryInput,
  SavedQueryIssue,
  SavedQuerySelection,
  SavedQuerySource,
} from '../../../../../search/saved-query-selection';
export {
  createSavedQueryHandoffStore,
  hasSavedQueryInput,
  savedQueryCreateHref,
  savedQuerySeed,
  savedQuerySourceSeed,
  takeSavedQueryHandoff,
  writeSavedQueryHandoff,
} from '../../../../../search/saved-query-selection';

export { admitSavedQuerySelection };

/** A collection's directory return is navigation, never a search operand. */
export function collectionQuerySelection({ search, ...selection }: SavedQueryInput) {
  const params = new URLSearchParams(search);
  params.delete('returnTo');
  return admitSavedQuerySelection({ ...selection, search: params });
}
