import * as v from 'valibot';
import { hostedId, hostedRoute, type HostedOwnerViewer } from './hosted-contract';

const address = v.strictObject({
  catalogueId: hostedId,
  documentId: hostedId,
  placement: v.nullable(v.strictObject({ occurrenceId: hostedId, revisionId: hostedId })),
});
export type ManuscriptReturn = v.InferOutput<typeof address>;

/** A device hint, never an observation of a title, permission, saved text or publication. */
export function manuscriptReturn(viewer: HostedOwnerViewer) {
  const key = 'rezics.studio.manuscript.v1:' + JSON.stringify([viewer.accountId, viewer.authnEpoch]);
  function valid(value: unknown): value is ManuscriptReturn {
    if (!v.is(address, value)) return false;
    const { catalogueId, documentId, placement } = value;
    const route = hostedRoute(viewer.accountId);
    return (
      hostedRoute(catalogueId) === route &&
      hostedRoute(documentId) === route &&
      (!placement ||
        (catalogueId !== documentId &&
          hostedRoute(placement.occurrenceId) === route &&
          hostedRoute(placement.revisionId) === route))
    );
  }
  return {
    read(): ManuscriptReturn | null {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw || raw.length > 512) return null;
        const value: unknown = JSON.parse(raw);
        return valid(value) ? value : null;
      } catch {
        return null;
      }
    },
    remember(value: ManuscriptReturn) {
      try {
        if (valid(value)) window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // The author can always reopen through Works when storage is unavailable.
      }
    },
  };
}
