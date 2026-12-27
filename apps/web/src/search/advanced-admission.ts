import { useOperation } from '../kernel/exposure';

/** Both Search gates precede resource or rating admission. Kernel still checks the exact request. */
export function useAdvancedSearch() {
  const search = useOperation('subject.search');
  const advanced = useOperation('subject.facets');
  return search && advanced;
}
