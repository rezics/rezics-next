import { workbenchCaseHref, workbenchQueueHref, workbenchSearch } from '../moderation/workbench-queue/scope';
import type { Days } from './activity';

export function queueSearch(realmId: string, resolved = false, oldest = false) {
  return workbenchSearch({
    realm: realmId,
    place: realmId,
    queue: resolved ? 'resolved' : 'reports',
    order: oldest ? 'oldest' : 'newest',
  });
}

export function queueHref(realmId: string, resolved: boolean) {
  return workbenchQueueHref(queueSearch(realmId, resolved, !resolved));
}

export function caseHref(realmId: string, id: string, resolved: boolean, oldest = false) {
  return workbenchCaseHref({ kind: 'report', id }, queueSearch(realmId, resolved, oldest));
}

export function bookInsightsHref(days: Days, catalogueId?: string, revisionId?: string) {
  const params = new URLSearchParams({ days });
  if (catalogueId) params.set('catalogueId', catalogueId);
  if (catalogueId && revisionId) params.set('revisionId', revisionId);
  return '/insights/studio?' + params;
}
