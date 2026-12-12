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
