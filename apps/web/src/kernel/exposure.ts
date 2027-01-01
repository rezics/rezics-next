import { LIBRARY_OPERATION_MARKERS } from '@rezics/operations/protocol';
import { queryOptions, useQuery, QueryClient, QueryClientContext } from '@tanstack/react-query';
import { createIsomorphicFn, createServerFn } from '@tanstack/react-start';
import { Fragment, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { useSession } from '../session/query';
import { viewerExposureQuery, type ViewerExposure } from './viewer-exposure';
import { browserObservation } from '../reader/lifetime/index';
import { readAdmittedResult, type ExposureResult } from './exposure-read';

export { readAdmitted, readAdmittedResult, type ExposureResult } from './exposure-read';

const libraryMarkers = Object.fromEntries(LIBRARY_OPERATION_MARKERS.map((id) => [id, id])) as {
  [Id in (typeof LIBRARY_OPERATION_MARKERS)[number]]: Id;
};

/** Controls require either their gate group or an exact operation marker. */
export const operationGroups = {
  'opening.read': 'openings',
  'opening.change': 'openings',
  'search.profile_contributions': 'profile_search',
  'drive.read': 'drive_read',
  'drive.write': 'drive_write',
  'drive.upload': 'drive_upload',
  'drive.share': 'drive_share',
  'drive.publish': 'drive_publish',
  'drive.transfer': 'drive_transfer',
  'drive.review': 'drive_review',
  'drive.admin': 'drive_admin',
  'drive.download': 'drive_download',
  'drive.anonymous': 'drive_anonymous',
  'music.view': 'music_view',
  'music.upload': 'music_upload',
  'music.review': 'music_review',
  'subject.search': 'search',
  'subject.search_about': 'search',
  'subject.facets': 'search_advanced',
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
  'knowledge_memo.views': 'knowledge_memo.views',
  'knowledge_memo.replace_views': 'knowledge_memo.replace_views',
  'knowledge_memo.list': 'knowledge_memo.list',
  'knowledge_memo.search': 'knowledge_memo.search',
  'knowledge_memo.read': 'knowledge_memo.read',
  'knowledge_memo.create': 'knowledge_memo.create',
  'knowledge_memo.revise': 'knowledge_memo.revise',
  'knowledge_memo.history': 'knowledge_memo.history',
  'knowledge_memo.trash': 'knowledge_memo.trash',
  'knowledge_memo.restore': 'knowledge_memo.restore',
  'knowledge_table.list': 'knowledge_table.list',
  'knowledge_table.read': 'knowledge_table.read',
  'knowledge_table.create': 'knowledge_table.create',
  'knowledge_table.revise': 'knowledge_table.revise',
  'knowledge_table.rename': 'knowledge_table.rename',
  'knowledge_table.delete': 'knowledge_table.delete',
  'knowledge_notebook.owned_list': 'knowledge_notebook.owned_list',
  'knowledge_notebook.search': 'knowledge_notebook.search',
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
  'realm.discussion_search': 'realm.discussion_search',
  'realm.public_discussion_search': 'realm_discussion_directory',
  'realm.discussion_links': 'realm.discussion_links',
  'realm.discussion_links_set': 'realm.discussion_links_set',
  'realm.public_discussion_links': 'realm_discussion_directory',
  'realm.discussion_classifications': 'realm.discussion_classifications',
  'realm.discussion_classifications_set': 'realm.discussion_classifications_set',
  'realm.discussion_fields_set': 'realm.discussion_fields_set',
  'realm.discussion_subjects': 'realm.discussion_subjects',
  'realm.public_discussion_classifications': 'realm_discussion_directory',
  'realm.public_discussion_subjects': 'realm_discussion_directory',
  'realm.public_discussion_labels': 'realm_discussion_directory',
  'realm.book_labels': 'realm.book_labels',
  'realm.decide_book_label': 'realm.decide_book_label',
  'thread.list_polls': 'community_poll_directory',
  'interactive_post.admission': 'interactive_post.admission',
  'interactive_post.begin': 'interactive_post.begin',
  'interactive_post.append': 'interactive_post.append',
  'interactive_post.seal': 'interactive_post.seal',
  'interactive_post.cancel': 'interactive_post.cancel',
  'interactive_post.status': 'interactive_post.status',
  'interactive_post.uploads': 'interactive_post.uploads',
  'interactive_post.submit': 'interactive_post.submit',
  'interactive_post.list': 'interactive_post.list',
  'interactive_post.inspect': 'interactive_post.inspect',
  'interactive_post.source': 'interactive_post.source',
  'interactive_post.decide': 'interactive_post.decide',
  'interactive_post.withdraw': 'interactive_post.withdraw',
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
  'collection.plan_preview': 'collections',
  'collection.delete': 'collections',
  'collection.get': 'collections',
  'collection.metadata_history_list': 'collections',
  'collection.metadata_history_change': 'collections',
  'collection.update': 'collections',
  'collection_designation.get': 'collections',
  'collection_designation.put': 'collections',
  'collection_member.list': 'collections',
  'collection_member.create': 'collections',
  'collection_member.delete': 'collections',
  'collection_member.update': 'collections',
  'collection_member.move': 'collections',
  ...libraryMarkers,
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
  'library_entry.get': 'personal_library',
  'library_entry.states': 'personal_library',
  'library_entry.put': 'personal_library',
  'library_pin.list': 'personal_library',
  'library_pin.put': 'personal_library',
  'library_pin.delete': 'personal_library',
  'library_shelf.summary': 'personal_library',
  'library_shelf.types': 'personal_library',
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
  'reading_feedback.get': 'reading_progress',
  'reading_feedback.put': 'reading_progress',
  'reading_feedback.delete': 'reading_progress',
  'fic.list': 'reading_progress',
  'fic.get': 'reading_progress',
  'fic.create': 'reading_progress',
  'fic.update': 'reading_progress',
  'fic.delete': 'reading_progress',
  'library_reading_day.list': 'reading_progress',
  'library_reading_day.update': 'reading_progress',
  'passage_bookmarks.remove': 'reading_progress',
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

/** A destination may offer independent operations. Its controls still check each operation separately. */
type OperationChoice = GatedOperation | { anyOf: readonly GatedOperation[] };
function choiceIsAdmitted(operation: OperationChoice, admitted: readonly string[] | undefined) {
  return typeof operation === 'string'
    ? operationIsAdmitted(operation, admitted)
    : operation.anyOf.some((id) => operationIsAdmitted(id, admitted));
}

export function operationIsAdmitted(operation: GatedOperation, admitted: readonly string[] | undefined): boolean {
  return admitted?.includes(operationGroups[operation]) ?? false;
}

const minute = 60_000;
export type OperationAdmission = 'unknown' | 'available' | 'denied' | 'unavailable';

/** Both in-flight and failed anonymous reads share the same one-minute isolate entry. */
let anonymous: { expires: number; pending: Promise<ExposureResult> } | undefined;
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
const discussionDirectory = 'realm.public_discussion_classifications';
export const publicDiscussionExposureKey = anonymousQuery.queryKey;

/** A staff gate grant cannot stand in for a current public opening. */
export function publicDiscussionOpen(client: QueryClient): boolean {
  const reader = browserObservation(client).getSnapshot();
  if (reader.state === 'signed-in') {
    const personal = client.getQueryState<ViewerExposure>(viewerExposureQuery(reader.observation).queryKey);
    if (
      !personal ||
      personal.isInvalidated ||
      personal.status !== 'success' ||
      personal.fetchStatus !== 'idle' ||
      personal.data?.subject !== reader.observation.subject ||
      personal.data.state === 'denied' ||
      personal.data.state === 'unavailable' ||
      !operationIsAdmitted(discussionDirectory, personal.data.admitted)
    )
      return false;
  } else if (reader.state !== 'signed-out') return false;
  const current = client.getQueryState<ExposureResult>(publicDiscussionExposureKey);
  return (
    current?.status === 'success' &&
    current.fetchStatus === 'idle' &&
    !current.isInvalidated &&
    current.data?.state === 'ready' &&
    operationIsAdmitted(discussionDirectory, current.data.admitted)
  );
}

export function usePublicDiscussionAdmission(enabled: boolean): OperationAdmission {
  const client = useContext(QueryClientContext) ?? previewClient;
  const lifetime = browserObservation(client);
  const reader = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const active = enabled && (reader.state === 'signed-in' || reader.state === 'signed-out');
  const viewer = reader.state === 'signed-in' ? reader.observation : undefined;
  const refresh = { refetchOnWindowFocus: 'always', refetchOnReconnect: 'always' } as const;
  const opening = useQuery({ ...anonymousQuery, ...refresh, enabled: active }, client);
  const account = useQuery({ ...viewerExposureQuery(viewer), ...refresh, enabled: active && !!viewer }, client);
  if (!active || opening.isPending || opening.isFetching || (viewer && (account.isPending || account.isFetching)))
    return 'unknown';
  if (
    opening.isError ||
    opening.data?.state === 'unavailable' ||
    (viewer && (account.isError || account.data?.state === 'unavailable'))
  )
    return 'unavailable';
  return publicDiscussionOpen(client) ? 'available' : 'denied';
}

export function useOperationAdmission(
  operation: OperationChoice,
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
  const lifetime = browserObservation(client);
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
    return choiceIsAdmitted(operation, documentAdmitted) ? 'available' : 'denied';
  }
  if (admission.state === 'unknown' || admission.state === 'inactive') return 'unknown';
  if (admission.state === 'signed-out') {
    if (publicQuery.isError) return 'unavailable';
    const result = publicQuery.data;
    if (!result) return 'unknown';
    if (result.state === 'unavailable') return 'unavailable';
    return choiceIsAdmitted(operation, result.admitted) ? 'available' : 'denied';
  }
  if (!observation) return 'unknown';
  if (viewerQuery.isError) return 'unavailable';
  const result = viewerQuery.data;
  if (!result || result.subject !== observation.subject) return 'unknown';
  if (result.state === 'unavailable') return 'unavailable';
  if (result.state === 'denied') return 'denied';
  return choiceIsAdmitted(operation, result.admitted) ? 'available' : 'denied';
}

export function useOperation(operation: OperationChoice): boolean {
  return useOperationAdmission(operation) === 'available';
}

export function Exposure({
  operation,
  children,
  documentAdmitted,
}: {
  operation: GatedOperation;
  children: ReactNode;
  documentAdmitted?: readonly string[] | undefined;
}) {
  return useOperationAdmission(operation, documentAdmitted) === 'available'
    ? createElement(Fragment, null, children)
    : null;
}
