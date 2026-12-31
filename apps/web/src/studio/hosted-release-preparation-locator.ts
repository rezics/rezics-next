import * as v from 'valibot';
import { hostedId, hostedRoute, type HostedOwnedBook } from './hosted-contract';

/** One private navigation hint per admitted viewer and Book. Only native progress can establish readiness. */
export function sealedStageLocator({ item, viewer }: HostedOwnedBook) {
  const key = `rezics.studio.sealed-stage.v1:${JSON.stringify([viewer.accountId, viewer.authnEpoch, item.catalogueId])}`;
  const valid = (stageId: string | null): stageId is string =>
    v.is(hostedId, stageId) && hostedRoute(stageId) === hostedRoute(item.catalogueId);
  return {
    read() {
      try {
        const stageId = window.localStorage.getItem(key);
        return valid(stageId) ? stageId : null;
      } catch {
        return null;
      }
    },
    remember(stageId: string) {
      try {
        if (valid(stageId)) window.localStorage.setItem(key, stageId);
      } catch {
        // The private stage URL still works when device storage is unavailable.
      }
    },
    forget(stageId: string) {
      try {
        if (window.localStorage.getItem(key) === stageId) window.localStorage.removeItem(key);
      } catch {
        // Storage failures cannot affect a native acknowledgment.
      }
    },
  };
}

/** Keep only an opaque seek in this tab. The server owns selection, expiry and disclosure. */
export function comparisonLocator(
  { item, viewer }: HostedOwnedBook,
  review: Pick<
    import('./hosted-release-activation').ActivationReview,
    'stageId' | 'candidateGenerationId' | 'sourceRevisionId' | 'expectedPublicationId'
  >,
) {
  const key = `rezics.studio.comparison:${JSON.stringify([viewer.accountId, viewer.authnEpoch, item.catalogueId])}`;
  const binding = JSON.stringify([
    review.stageId,
    review.candidateGenerationId,
    review.sourceRevisionId,
    review.expectedPublicationId,
  ]);
  return {
    read(): string | null {
      try {
        const stored = window.sessionStorage.getItem(key);
        if (!stored) return null;
        const value: unknown = JSON.parse(stored);
        if (!Array.isArray(value) || value[0] !== binding) return null;
        const cursor: unknown = value[1];
        return typeof cursor === 'string' && cursor.length && cursor.length <= 2048 ? cursor : null;
      } catch {
        return null;
      }
    },
    remember(cursor: string | null) {
      try {
        if (cursor) window.sessionStorage.setItem(key, JSON.stringify([binding, cursor]));
        else if (this.read()) window.sessionStorage.removeItem(key);
      } catch {
        // The in-memory visit can continue even if tab storage is unavailable.
      }
    },
  };
}
