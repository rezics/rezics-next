import { useOperationAdmission } from '../kernel/exposure';
import { useSession } from '../session/query';
import { searchSessionOwner } from './search-session-owner';

/** Give the caller the owner of the two grants. Kernel still checks every request. */
export function useAdvancedSearchAccess() {
  const reader = searchSessionOwner(useSession());
  const search = useOperationAdmission('subject.search', undefined, true);
  const advanced = useOperationAdmission('subject.facets', undefined, true);
  return {
    search,
    advanced,
    reader: search === 'available' && advanced === 'available' ? reader : null,
    pending: search === 'unknown' || advanced === 'unknown',
  };
}

export function useAdvancedSearch() {
  return useAdvancedSearchAccess().reader !== null;
}
