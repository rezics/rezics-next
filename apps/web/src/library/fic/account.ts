import type { CollectionAdmission } from '../collections/reader/collection-current-admission';
import { ficCommit, ficGet, ficList } from './commands';
import { current, FicError, type FicFailure, type FicShelf } from './shelf';

export function accountShelf(viewer: string, admission: CollectionAdmission): FicShelf {
  const isCurrent = () => admission.current('fic.list');
  async function send<T>(
    operation: 'fic.get' | 'fic.list' | 'fic.create' | 'fic.update' | 'fic.delete',
    dispatch: (headers: {
      'x-csrf-token': string;
    }) => Promise<{ ok: true; value: T } | { ok: false; code: FicFailure }>,
  ) {
    current(isCurrent);
    const token = admission.csrf(operation);
    if (!token) throw new FicError('blocked');
    try {
      const answer = await dispatch({ 'x-csrf-token': token });
      current(() => admission.current(operation));
      if (!answer.ok) throw new FicError(answer.code);
      return answer.value;
    } catch (error) {
      if (error instanceof FicError) throw error;
      throw new FicError(operation === 'fic.get' || operation === 'fic.list' ? 'unavailable' : 'unknown');
    }
  }
  return {
    kind: 'account',
    isCurrent,
    list: (selection) => send('fic.list', (headers) => ficList({ headers, data: { viewer, selection } })),
    get: (id) => send('fic.get', (headers) => ficGet({ headers, data: { viewer, id } })),
    commit: (edit) =>
      send(edit.kind === 'create' ? 'fic.create' : edit.kind === 'update' ? 'fic.update' : 'fic.delete', (headers) =>
        ficCommit({ headers, data: { viewer, edit } }),
      ),
  };
}
