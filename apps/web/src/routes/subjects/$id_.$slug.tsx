import '#dev-route-styles/books/reader/display-settings.css';
import '#dev-route-styles/threads/post-reading.css';
import { CurrentSubjectPurchaseProvider } from '../-subject-purchase';
import {
  subjectGraphVisitReturn,
  subjectRouteSearchLimit,
  subjectVisitReturn,
} from '../../features/pages/subject-visit-navigation';
import { subjectBody } from '../../features/pages/subject-read';
import { contextSubjectAddress } from '../../features/pages/context-subject';
import { validatePageBoard, validatePageNode, validatePageRealm } from '../../features/pages/view-cursor';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { isView } from '@rezics/composition/display';
import { catalogueFileSourceId } from '../../features/catalogue/catalogue-file-reader/navigation';
import { subjectTabs } from '../../features/pages/views';
import type { SubjectRatingFormHint } from '../../features/pages/rating-actions';
import {
  subjectCanonicalQuery,
  subjectRequestReader,
  subjectPageQuery,
  readSubjectDocumentLabels,
} from '../../features/pages/subject-queries';
import { accountHref, canonicalRedirect, keepSearch, subjectUrlForView } from '../../subject/subject-href';
import { labelUndoRevisionParam, subjectLabelUndoFromSearch } from '../../library/labels-address';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { env } from 'cloudflare:workers';
import type { SessionEnv } from '../../session/client';
import { pageHeadContext } from '../../shell/head-context';
import { awaitSubjectRoute, readSubjectCanonicalQuery } from '../../features/pages/subject-canonical-lifetime';
import { SubjectOverview } from './-overview';

export const Route = createFileRoute('/subjects/$id_/$slug')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  server: {
    handlers: {
      POST: async ({ request }) => {
        const contentType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
        const contentLength = request.headers.get('content-length');
        const canReadForm =
          contentType === 'application/x-www-form-urlencoded' &&
          (contentLength === null || (/^\d+$/.test(contentLength) && Number(contentLength) <= 4 * 1024));
        const fields = canReadForm
          ? await request
              .clone()
              .formData()
              .catch(() => null)
          : null;
        const intents = fields?.getAll('intent') ?? [];
        const intent =
          intents.length === 1 &&
          typeof intents[0] === 'string' &&
          ['assign-by-name', 'label-step', 'unassign', 'restore'].includes(intents[0])
            ? intents[0]
            : null;
        if (intent) {
          const { submitSubjectLabelForm } = await import('../../library/subject-slot-form-action');
          const result = await submitSubjectLabelForm(request);
          if (result instanceof Response) return result;
          const url = new URL(request.url);
          url.searchParams.delete('labelResult');
          url.searchParams.delete('undoLabelId');
          url.searchParams.delete('undoAssignmentId');
          url.searchParams.delete('undoRevision');
          url.searchParams.delete('undoKey');
          url.searchParams.delete('ratingFailure');
          url.searchParams.delete('ratingResult');
          if (result.ok && intent === 'unassign' && result.restoreRevision !== undefined) {
            url.searchParams.set('labelResult', 'label-removed');
            url.searchParams.set('undoLabelId', String(fields?.get('labelId') ?? ''));
            url.searchParams.set('undoAssignmentId', String(fields?.get('assignmentId') ?? ''));
            url.searchParams.set('undoRevision', String(result.restoreRevision));
            url.searchParams.set('undoKey', crypto.randomUUID());
          } else if (!result.ok) {
            if (intent === 'restore') {
              url.searchParams.set('undoLabelId', String(fields?.get('labelId') ?? ''));
              url.searchParams.set('undoAssignmentId', String(fields?.get('assignmentId') ?? ''));
              url.searchParams.set('undoRevision', String(fields?.get('revision') ?? ''));
              url.searchParams.set('undoKey', String(fields?.get('idempotencyKey') ?? ''));
            }
            const value =
              result.reason === 'capacity'
                ? 'label-capacity'
                : result.reason.startsWith('restore-')
                  ? `label-${result.reason}`
                  : result.reason === 'closed'
                    ? 'closed'
                    : 'unavailable';
            url.searchParams.set('labelResult', value);
          }
          return new Response(null, {
            status: 303,
            headers: { location: url.pathname + url.search, 'cache-control': 'private, no-store' },
          });
        }
        const [{ kernelClient }, { postSubjectRatingForm }] = await Promise.all([
          import('../../kernel/client'),
          import('../../features/pages/rating-actions'),
        ]);
        const result = await postSubjectRatingForm(kernelClient(), request, env as Partial<SessionEnv>);
        const url = new URL(request.url);
        if (result === 'signed-out')
          return new Response(null, {
            status: 303,
            headers: {
              location: `/auth/sign-in?return_to=${encodeURIComponent(url.pathname)}`,
              'cache-control': 'private, no-store',
            },
          });
        url.searchParams.delete('ratingFailure');
        url.searchParams.delete('ratingResult');
        url.searchParams.set('ratingResult', result);
        return new Response(null, {
          status: 303,
          headers: { location: url.pathname + url.search, 'cache-control': 'private, no-store' },
        });
      },
    },
  },
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    realm?: string | undefined;
    board?: string | undefined;
    via?: string | undefined;
    recipeReturn?: string | undefined;
    node?: string | undefined;
    streamProperty?: string | undefined;
    streamDirection?: 'forward' | 'inverse' | undefined;
    fileSource?: string | undefined;
    slot?: 'collections';
    slotResult?: string;
    ratingFailure?: true;
    ratingResult?: SubjectRatingFormHint;
    labelResult?: string;
    undoLabelId?: string;
    undoAssignmentId?: string;
    undoRevision?: string;
    undoKey?: string;
  } => {
    const node = validatePageNode(search.node);
    const streamProperty = search.streamProperty;
    const streamDirection = search.streamDirection;
    const undoRevision = labelUndoRevisionParam(search.undoRevision);
    if (
      (streamProperty !== undefined &&
        (typeof streamProperty !== 'string' ||
          !streamProperty.trim() ||
          streamProperty.length > 256 ||
          /[\u0000-\u001f\u007f]/u.test(streamProperty))) ||
      (streamDirection !== undefined && streamDirection !== 'forward' && streamDirection !== 'inverse') ||
      ((streamProperty !== undefined || streamDirection !== undefined) &&
        (node === undefined || streamProperty === undefined || streamDirection === undefined))
    )
      throw notFound();
    return {
      realm: validatePageRealm(search.realm),
      board: validatePageBoard(search.board),
      via: subjectVisitReturn(search.via ?? subjectGraphVisitReturn(search.returnTo, getLocale()), getLocale()),
      ...(typeof search.recipeReturn === 'string' && search.recipeReturn.length <= 8192
        ? { recipeReturn: search.recipeReturn }
        : {}),
      ...(node ? { node } : {}),
      ...(typeof streamProperty === 'string' ? { streamProperty } : {}),
      ...(streamDirection === 'forward' || streamDirection === 'inverse' ? { streamDirection } : {}),
      ...(catalogueFileSourceId(search.fileSource) ? { fileSource: catalogueFileSourceId(search.fileSource) } : {}),
      ...(search.slot === 'collections' ? { slot: 'collections' as const } : {}),
      ...(typeof search.slotResult === 'string' ? { slotResult: search.slotResult } : {}),
      ...(search.ratingFailure === '1' ? { ratingFailure: true as const } : {}),
      ...(search.ratingResult === 'successful' ||
      search.ratingResult === 'rejected' ||
      search.ratingResult === 'stale' ||
      search.ratingResult === 'uncertain'
        ? { ratingResult: search.ratingResult }
        : {}),
      ...(typeof search.labelResult === 'string' ? { labelResult: search.labelResult } : {}),
      ...(typeof search.undoLabelId === 'string' ? { undoLabelId: search.undoLabelId } : {}),
      ...(typeof search.undoAssignmentId === 'string' ? { undoAssignmentId: search.undoAssignmentId } : {}),
      ...(typeof search.undoKey === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(search.undoKey)
        ? { undoKey: search.undoKey }
        : {}),
      ...(undoRevision === undefined ? {} : { undoRevision }),
    };
  },
  loaderDeps: ({ search }) => ({
    realm: search.realm,
    board: search.board,
    via: search.via,
    recipeReturn: search.recipeReturn,
    node: search.node,
    streamProperty: search.streamProperty,
    streamDirection: search.streamDirection,
    slot: search.slot,
    slotResult: search.slotResult,
    labelResult: search.labelResult,
    labelUndo: subjectLabelUndoFromSearch(search),
    undoKey: search.undoKey,
  }),
  loader: async ({ params, deps, location, context, abortController }) => {
    const signal = abortController.signal;
    const reader = await awaitSubjectRoute(signal, () =>
      subjectRequestReader({ data: { realm: deps.realm, board: deps.board }, signal }),
    );
    const view = 'overview' as const;
    const requestedView = isView(params.slug) && params.slug !== view ? params.slug : undefined;
    const search = keepSearch('', location.searchStr, location.hash);
    if (params.id.length > 128 || params.slug.length > 128 || search.length > subjectRouteSearchLimit(search))
      throw notFound();
    // A board can admit a different reader from the public canonical address.
    let boardPaths;
    if (!deps.realm && deps.board) {
      const canonical = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(params.id, getLocale()),
        signal,
      );
      if (canonical.kind === 'missing') throw notFound();
      if (
        canonical.value.id !== params.id ||
        canonical.value.slug !== params.slug ||
        canonical.value.href.includes('/@')
      ) {
        const view = canonical.value.slug === params.slug ? undefined : requestedView;
        throw redirect(canonicalRedirect(subjectUrlForView(canonical.value, view), search));
      }
      boardPaths = canonical.value.paths;
    }
    // Fetch current native proof for both the reading and its permitted share-card projection.
    const pageQuery = subjectPageQuery(params.id, getLocale(), view, deps.realm, reader, deps.board);
    const page = await awaitSubjectRoute(signal, () => context.queryClient.fetchQuery(pageQuery));
    signal.throwIfAborted();
    if (page.kind === 'redirect') {
      if (page.target === 'account')
        throw redirect(
          canonicalRedirect(accountHref(getLocale(), page.id, requestedView), location.searchStr, location.hash),
        );
      const survivor = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(page.id, getLocale(), deps.realm, reader),
        signal,
      );
      if (survivor.kind === 'missing') throw notFound();
      throw redirect({
        href: keepSearch(subjectUrlForView(survivor.value, requestedView), location.searchStr, location.hash),
        statusCode: 301,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    if (page.kind !== 'page') throw notFound();
    let address;
    if (deps.realm || (!deps.board && subjectBody(page.page))) {
      address = contextSubjectAddress(page.page, getLocale());
    } else if (!deps.board) {
      // A custom template may omit the Subject descriptor used to derive the public slug.
      const canonical = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(params.id, getLocale(), deps.realm, reader),
        signal,
      );
      if (canonical.kind === 'missing') throw notFound();
      if (canonical.value.href.includes('/@'))
        throw redirect(
          canonicalRedirect(subjectUrlForView(canonical.value, requestedView), location.searchStr, location.hash),
        );
      address = canonical.value;
    }
    if (address && address.slug !== params.slug)
      throw redirect(canonicalRedirect(subjectUrlForView(address, requestedView), location.searchStr, location.hash));
    const documentLabels = await awaitSubjectRoute(signal, () =>
      readSubjectDocumentLabels(page.page.subject!, getLocale(), deps.labelResult, deps.labelUndo, deps.undoKey),
    );
    return {
      verification: page.verification,
      shareCard: page.shareCard,
      realm: deps.realm,
      paths: address?.paths ?? boardPaths,
      reader,
      page: page.page,
      communityQueryKey: pageQuery.queryKey,
      tabs: subjectTabs(page.page),
      type: page.frame ?? {},
      documentLabels,
    };
  },
  head: async ({ loaderData, match }) =>
    loaderData
      ? (await import('../../features/pages/subject-head')).subjectHead(loaderData.page, {
          ...pageHeadContext(match.pathname),
          ...(loaderData.paths ? { paths: loaderData.paths } : {}),
          shareCard: loaderData.shareCard,
          realm: loaderData.realm,
          ...(loaderData.type.label ? { typeLabel: loaderData.type.label } : {}),
          ...(loaderData.type.schemaOrgType ? { schemaOrgType: loaderData.type.schemaOrgType } : {}),
        })
      : { meta: [{ title: m.not_found_heading() }] },
  component: SubjectRoute,
});

function SubjectRoute() {
  return (
    <CurrentSubjectPurchaseProvider>
      <SubjectOverview data={Route.useLoaderData()} search={Route.useSearch()} />
    </CurrentSubjectPurchaseProvider>
  );
}
