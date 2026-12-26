import { queryOptions, useQuery, QueryClient, QueryClientContext } from '@tanstack/react-query';
import { createIsomorphicFn, createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { Fragment, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { useSession } from '../session/query';
import { viewerExposureLifetime, viewerExposureQuery, type ExposureReadState } from './viewer-exposure';

/** The site's gated operations. Controls name an operation; OpenAPI owns its group. */
export const operationGroups = {
  'search.profile_contributions': 'profile_search',
  'knowledge_document.public_export': 'knowledge_document.public_export',
  'knowledge_document.own_export': 'knowledge_document.own_export',
  'knowledge_document.copy': 'knowledge_document.copy',
  'knowledge_document.restore_preview': 'knowledge_document.restore_preview',
  'knowledge_document.restore_from_export': 'knowledge_document.restore_from_export',
  'knowledge_notebook.backup': 'knowledge_notebook.backup',
  'knowledge_notebook.restore_preview': 'knowledge_notebook.restore_preview',
  'knowledge_notebook.restore_from_backup': 'knowledge_notebook.restore_from_backup',
  'knowledge_notebook.collaboration': 'knowledge_notebook.collaboration',
  'knowledge_document.collaboration_revise': 'knowledge_document.collaboration_revise',
  'knowledge_document.collaboration_compare': 'knowledge_document.collaboration_compare',
  'knowledge_notebook.owned_list': 'knowledge_notebook.owned_list',
  'knowledge_notebook.outline': 'knowledge_notebook.outline',
  'knowledge_notebook.metadata': 'knowledge_notebook.metadata',
  'knowledge_notebook.rename': 'knowledge_notebook.rename',
  'knowledge_notebook.trash_list': 'knowledge_notebook.trash_list',
  'knowledge_notebook.move_placement': 'knowledge_notebook.move_placement',
  'knowledge_notebook.structure_history': 'knowledge_notebook.structure_history',
  'knowledge_document.private_read': 'knowledge_document.private_read',
  'knowledge_document.history': 'knowledge_document.history',
  'knowledge_document.backlinks': 'knowledge_document.backlinks',
  'knowledge_document.compare': 'knowledge_document.compare',
  'knowledge_document.lifecycle': 'knowledge_document.lifecycle',
  'knowledge_document.trash': 'knowledge_document.trash',
  'knowledge_document.restore': 'knowledge_document.restore',
  'knowledge_notebook.create': 'knowledge_notebook.create',
  'knowledge_document.create': 'knowledge_document.create',
  'knowledge_document.revise': 'knowledge_document.revise',
  'knowledge_document.publication_preview': 'knowledge_document.publication_preview',
  'knowledge_document.select_publication': 'knowledge_document.select_publication',
  'subject.create': 'subject.create',
  'realm.create': 'realm.create',
  'realm.thread_tags': 'realm_thread_tags',
  'thread.list_polls': 'community_poll_directory',
  'provider_review.list': 'provider_review.list',
  'messaging.list': 'messaging',
  'agent_verification.request': 'agent_verification',
  'agent_verification.withdraw': 'agent_verification',
  'content_favorite.list': 'content_favorite.list',
  'content_favorite.states': 'content_favorite.states',
  'content_favorite.save': 'content_favorite.save',
  'content_favorite.update': 'content_favorite.update',
  'content_favorite.remove': 'content_favorite.remove',
  'account.collections': 'collections',
  'collection.list': 'collections',
  'collection.create': 'collections',
  'collection.delete': 'collections',
  'collection.get': 'collections',
  'collection.update': 'collections',
  'collection_member.list': 'collections',
  'collection_member.create': 'collections',
  'collection_member.delete': 'collections',
  'collection_member.update': 'collections',
  'collection_member.move': 'collections',
  // Provisional operation-specific exposure until the generated catalogue operations land.
  'library_label.list': 'library_label.list',
  'library_label.create': 'library_label.create',
  'library_label.rename': 'library_label.rename',
  'library_label.delete': 'library_label.delete',
  'copy.list': 'personal_library',
  'copy.create': 'personal_library',
  'copy.delete': 'personal_library',
  'copy.get': 'personal_library',
  'copy.update': 'personal_library',
  'follow.list': 'personal_library',
  'follow.delete': 'personal_library',
  'follow.get': 'personal_library',
  'follow.audience': 'personal_library',
  'follow.put': 'personal_library',
  'geo.query': 'geo_read',
  'geo.place_candidate': 'geo_manage',
  'rating.own_votes_page': 'personal_library',
  'rating.vote_get': 'personal_library',
  'classification_ballot.own_page': 'personal_library',
  'library_entry.list': 'personal_library',
  'library_continue.list': 'personal_library',
  'library_entry.delete': 'personal_library',
  'library_entry.get': 'personal_library',
  'library_entry.put': 'personal_library',
  'library_entry.restore': 'personal_library',
  'library_entry_annotation_correction.create': 'personal_library',
  'library_entry_annotation_correction.read': 'personal_library',
  'library_entry_annotation_correction.confirm_item': 'personal_library',
  'library_entry_annotation_correction.cancel': 'personal_library',
  'library_pin.list': 'personal_library',
  'library_pin.put': 'personal_library',
  'library_pin.delete': 'personal_library',
  'library_shelf.summary': 'personal_library',
  'library_shelf.types': 'personal_library',
  'library_export.create': 'library_portability',
  'library_import_anilist.preview': 'library_portability',
  'library_import_goodreads.preview': 'library_portability',
  'library_bangumi.preview': 'library_portability',
  'library_mal.preview': 'library_portability',
  'library_vndb.preview': 'library_portability',
  'offer.get': 'purchases',
  'subject_offers.list': 'purchases',
  'entitlement.list': 'purchases',
  'launcher.create_handoff': 'launcher_release_handoff',
  'game_save.read': 'game_save.read',
  'game_save.write': 'game_save.write',
  'gamebook_progress.list': 'reading_progress',
  'gamebook_progress.read': 'reading_progress',
  'gamebook_progress.hints': 'reading_progress',
  'gamebook_progress.write': 'reading_progress',
  'offer.list': 'selling',
  'commerce_sale.list': 'commerce_sale.list',
  'payout_statement.list': 'selling',
  'order.create': 'purchases',
  'order.get': 'purchases',
  'order.list': 'purchases',
  'payment_method.list': 'payment_method.list',
  'payment_method.begin': 'payment_method.begin',
  'entitlement.get': 'purchases',
  'progress_session.list': 'reading_progress',
  'progress_session.create': 'reading_progress',
  'progress_session.read': 'reading_progress',
  'progress_session.changes': 'reading_progress',
  'progress_session.units': 'reading_progress',
  'progress_session.abandon': 'reading_progress',
  'progress_session.complete': 'reading_progress',
  'progress_session.record': 'reading_progress',
  'progress_session_journal.read': 'reading_progress',
  'progress_session_journal.update': 'reading_progress',
  'progress_session.reopen': 'reading_progress',
  'progress_session.retire': 'reading_progress',
  'published_log.list': 'reading_progress',
  'published_log.create': 'reading_progress',
  'published_log.delete': 'reading_progress',
  'published_log.read': 'reading_progress',
  'subject_collection.list': 'collections',
  'definitions.publish': 'definition_publication',
  'definitions.activate': 'definition_publication',
  'definitions.import': 'definition_publication',
  'definitions.publish_extension': 'definition_publication',
  'definitions.activate_extension': 'definition_publication',
} as const;
export type GatedOperation = keyof typeof operationGroups;
export type LibraryLabelOperation =
  | 'library_label.create'
  | 'library_label.list'
  | 'library_label.assign'
  | 'library_label.unassign'
  | 'library_label.assignment_list';
type LibraryOperation =
  | 'library_entry_state_history.list'
  | 'library_entry_state_history.review'
  | 'library_entry_state_history.restore'
  | 'library_operation.preview'
  | 'library_operation.confirm'
  | 'library_operation.get'
  | 'library_operation.outcomes';
type ExposureOperation = GatedOperation | LibraryLabelOperation | LibraryOperation;

/** Resolve one operation against its admitted response, failing closed when it is absent. */
export function operationIsAdmitted(operation: ExposureOperation, admitted: readonly string[] | undefined): boolean {
  // Entry removal and optional Undo require independent native operation admission.
  if (operation === 'library_entry.delete' || operation === 'library_entry.restore')
    return admitted?.includes(operation) ?? false;
  const admittedKey = Object.hasOwn(operationGroups, operation)
    ? operationGroups[operation as GatedOperation]
    : operation;
  return admitted?.includes(admittedKey) ?? false;
}

const minute = 60_000;
const closed: string[] = [];
export type ExposureResult = { state: ExposureReadState; admitted: readonly string[] };
export type OperationAdmission = 'unknown' | 'available' | 'denied' | 'unavailable';
const closedResult: ExposureResult = { state: 'unavailable', admitted: closed };

/** Both in-flight and failed anonymous reads share the same one-minute isolate entry. */
let anonymous: { expires: number; pending: Promise<ExposureResult> } | undefined;
export const readAdmittedResult = createServerOnlyFn(
  async (authorization?: string, studioFeature?: string): Promise<ExposureResult> => {
    const { kernelClient } = await import('./client');
    try {
      const result = await kernelClient().platform.exposure.get({
        headers: {
          ...(authorization ? { authorization } : {}),
          ...(studioFeature ? { 'x-rezics-studio-feature': studioFeature } : {}),
        },
        fetch: { signal: AbortSignal.timeout(2_000) },
      });
      if (!result.error && result.status === 200 && Array.isArray(result.data?.admitted))
        return { state: 'ready', admitted: result.data.admitted };
      if (result.status === 401 || result.status === 403) return { state: 'denied', admitted: closed };
      return closedResult;
    } catch {
      return closedResult;
    }
  },
);
export const readAdmitted = createServerOnlyFn(
  async (authorization?: string): Promise<string[]> => (await readAdmittedResult(authorization)).admitted as string[],
);

async function anonymousAdmitted(): Promise<ExposureResult> {
  const now = Date.now();
  if (!anonymous || now >= anonymous.expires) {
    anonymous = { expires: now + minute, pending: readAdmittedResult() };
  }
  return anonymous.pending;
}

const readAnonymousExposure = createServerFn({ method: 'GET' }).handler(anonymousAdmitted);

const anonymousQuery = queryOptions({
  queryKey: ['exposure', 'anonymous'],
  queryFn: () => readAnonymousExposure(),
  staleTime: minute,
  retry: false,
});

/** Public HTML never resolves a session, even if the document request carries its cookie. */
export const prepareExposure = createIsomorphicFn()
  .server(async (client: QueryClient) => {
    await client.ensureQueryData(anonymousQuery);
  })
  .client(() => undefined);

const subscribe = () => () => {};
// Standalone server-rendered previews have no query provider and remain closed.
const previewClient = new QueryClient();
export function useOperationAdmission(
  operation: ExposureOperation,
  documentAdmitted?: readonly string[],
  refreshWhenActive = false,
): OperationAdmission {
  const client = useContext(QueryClientContext) ?? previewClient;
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  // Keep the established session observer and its imperative CSRF transport initialization.
  useSession();
  const lifetime = viewerExposureLifetime(client);
  const admission = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const publicQuery = useQuery({ ...anonymousQuery, enabled: hydrated && admission.state === 'signed-out' }, client);
  const observation = admission.state === 'signed-in' ? admission.observation : undefined;
  const viewerQuery = useQuery(
    {
      ...viewerExposureQuery(observation),
      enabled: hydrated && observation !== undefined,
      ...(refreshWhenActive ? ({ refetchOnWindowFocus: 'always', refetchOnReconnect: 'always' } as const) : {}),
    },
    client,
  );
  // A private document may supply its operation proof for the HTML and the matching hydration render.
  if (!hydrated) {
    if (!documentAdmitted) return 'unknown';
    return operationIsAdmitted(operation, documentAdmitted) ? 'available' : 'denied';
  }
  if (admission.state === 'unknown' || admission.state === 'inactive') return 'unknown';
  if (admission.state === 'signed-out') {
    if (publicQuery.isError) return 'unavailable';
    const result = publicQuery.data;
    if (!result) return 'unknown';
    if (result.state === 'unavailable') return 'unavailable';
    return operationIsAdmitted(operation, result.admitted) ? 'available' : 'denied';
  }
  if (!observation) return 'unknown';
  if (viewerQuery.isError) return 'unavailable';
  const result = viewerQuery.data;
  if (!result || result.subject !== observation.subject) return 'unknown';
  if (result.state === 'unavailable') return 'unavailable';
  if (result.state === 'denied') return 'denied';
  return operationIsAdmitted(operation, result.admitted) ? 'available' : 'denied';
}

export function useOperation(operation: ExposureOperation): boolean {
  return useOperationAdmission(operation) === 'available';
}

export function Exposure({
  operation,
  children,
  documentAdmitted,
}: {
  operation: ExposureOperation;
  children: ReactNode;
  documentAdmitted?: readonly string[] | undefined;
}) {
  return useOperationAdmission(operation, documentAdmitted) === 'available'
    ? createElement(Fragment, null, children)
    : null;
}
