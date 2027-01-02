import * as v from 'valibot';
import { hostedId, hostedRoute, type HostedOwnedBook } from './hosted-contract';

const deviceScope = ({ item, viewer }: HostedOwnedBook) =>
  JSON.stringify([viewer.accountId, viewer.authnEpoch, item.catalogueId]);
const comparisonKey = (owner: HostedOwnedBook) => `rezics.studio.comparison.v1:${deviceScope(owner)}`;

/** One private navigation hint per admitted viewer and Book. Only native progress can establish readiness. */
export function sealedStageLocator(owner: HostedOwnedBook) {
  const { item } = owner;
  const key = `rezics.studio.sealed-stage.v1:${deviceScope(owner)}`;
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
        const comparison = comparisonKey(owner);
        const saved: unknown = JSON.parse(window.localStorage.getItem(comparison) ?? 'null');
        if (Array.isArray(saved) && saved[0] === stageId) window.localStorage.removeItem(comparison);
      } catch {
        // Storage failures cannot affect a native acknowledgment.
      }
    },
  };
}

type ComparisonPosition = Readonly<{ cursor: string | null; exact: boolean }>;

/** Remember the selection, opaque seek and whether to stop on this page. Read once
 * per visit so another tab cannot move an open review past a changed row. */
export function comparisonLocator(
  owner: HostedOwnedBook,
  review: Pick<
    import('./hosted-release-activation').ActivationReview,
    'stageId' | 'candidateGenerationId' | 'sourceRevisionId' | 'expectedPublicationId'
  >,
) {
  const key = comparisonKey(owner);
  const binding = [review.stageId, review.candidateGenerationId, review.sourceRevisionId, review.expectedPublicationId];
  let observed: string | null = null;
  let matches = false;
  return {
    read(): ComparisonPosition | null {
      try {
        observed = window.localStorage.getItem(key);
        if (!observed) return null;
        const value: unknown = JSON.parse(observed);
        if (!Array.isArray(value) || value.length !== binding.length + 2 || !binding.every((id, i) => value[i] === id))
          return null;
        matches = true;
        const cursor: unknown = value[binding.length];
        const exact: unknown = value[binding.length + 1];
        if (typeof exact !== 'boolean') return null;
        if (cursor === null && exact) return { cursor, exact };
        return typeof cursor === 'string' && cursor.length && cursor.length <= 2048 ? { cursor, exact } : null;
      } catch {
        return null;
      }
    },
    remember(position: ComparisonPosition | null) {
      try {
        // Leave an observed update from another tab alone.
        if (window.localStorage.getItem(key) !== observed) return;
        if (position) {
          const stored = JSON.stringify([...binding, position.cursor, position.exact]);
          window.localStorage.setItem(key, stored);
          observed = stored;
          matches = true;
        } else if (matches) {
          window.localStorage.removeItem(key);
          observed = null;
          matches = false;
        }
      } catch {
        // The in-memory visit can continue even if device storage is unavailable.
      }
    },
  };
}
