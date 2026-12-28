import {
  subjectGraphVisitReturn,
  subjectRouteSearchLimit,
  subjectVisitReturn,
} from '../../features/pages/subject-visit-navigation';
import { contextSubjectAddress } from '../../features/pages/context-subject';
import { validatePageBoard, validatePageNode, validatePageRealm } from '../../features/pages/view-cursor';
import { createFileRoute, notFound, redirect, useLocation } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { isView, literaryReaderType, PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { catalogueFileSourceId } from '../../features/catalogue/catalogue-file-reader/navigation';
import { subjectHead } from '../../features/pages/subject-head';
import { subjectTabs } from '../../features/pages/views';
import { subjectPageRealm } from '../../features/pages/subject-page-summary';
import { subjectBody } from '../../features/pages/subject-read';
import { postSubjectRatingForm, type SubjectRatingFormHint } from '../../features/pages/rating-actions';
import {
  subjectCanonicalQuery,
  subjectRequestReader,
  subjectKernelClient,
  canonicalRedirect,
  accountHref,
  keepSearch,
  subjectPageQuery,
  readPublicSubjectOverview,
  subjectVerification,
  subjectRatingQuery,
  subjectUrlForView,
  readSubjectDocumentLabels,
  subjectLabelUndoFromSearch,
} from '../../features/pages/subject-queries';
import { subjectAddressPaths } from '../../subject/load-subject';
import { labelUndoRevisionParam } from '../../library/label-undo-revision';
import { submitSubjectLabelForm } from '../../library/subject-slot-form-action';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { env } from 'cloudflare:workers';
import type { SessionEnv } from '../../session/client';
import { pageHeadContext } from '../../shell/head-context';
import { awaitSubjectRoute, readSubjectCanonicalQuery } from '../../features/pages/subject-canonical-lifetime';
import { PageReadError } from '../../features/pages/page-read-failure';
import { SubjectOverview } from './-overview';
import { RealmReadingMissing, SubjectReadingError } from '../../features/pages/realm-reading-unavailable';
import { subjectFrame } from '../../features/pages/subject-frame-model';
import { validSubjectId } from '../../library/save-link';
import { saveLinkFacts } from '../../library/save-link-facts';
import { MissingSaveReview, SubjectSaveReview } from '../../features/pages/subject-save-review';

// Only the original public ID can be reopened. Never carry a save request over a change of identity.
function changedSaveTarget(originalId: string) {
  return notFound({ data: { originalId } });
}

// Page documents type their props as unknown. The kernel already returned JSON.
const readSubject = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('id' in input) ||
      typeof input.id !== 'string' ||
      input.id.length > 128 ||
      !('slug' in input) ||
      typeof input.slug !== 'string' ||
      input.slug.length > 128 ||
      !('locale' in input) ||
      typeof input.locale !== 'string' ||
      !('search' in input) ||
      typeof input.search !== 'string' ||
      input.search.length > subjectRouteSearchLimit(input.search) ||
      !('loadCollections' in input) ||
      typeof input.loadCollections !== 'boolean' ||
      !('slotResult' in input) ||
      (input.slotResult !== undefined && typeof input.slotResult !== 'string') ||
      !('view' in input) ||
      (input.view !== undefined && !isView(input.view))
    )
      throw notFound();
    return {
      realm: validatePageRealm('realm' in input ? input.realm : undefined),
      reader: 'reader' in input && typeof input.reader === 'string' ? input.reader : null,
      id: input.id,
      slug: input.slug,
      locale: input.locale,
      search: input.search,
      loadCollections: input.loadCollections,
      slotResult: input.slotResult as string | undefined,
      view: input.view as string | undefined,
    };
  })
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    signal.throwIfAborted();
    let paths;
    let publicBook = false;
    if (!data.realm) {
      const { client } = await subjectKernelClient(data.locale, undefined, undefined, signal);
      signal.throwIfAborted();
      const { loadContextSubject } = await import('../../features/pages/context-subject');
      signal.throwIfAborted();
      const canonical = await loadContextSubject(client, data.id, data.locale, { signal });
      signal.throwIfAborted();
      if (canonical.kind === 'missing') throw notFound();
      // A short publisher link resolves before review. A named review already identifies the reader's choice.
      if (new URLSearchParams(data.search.split('#', 1)[0]).get('slot') === 'save') {
        if (canonical.value.href.includes('/@')) throw notFound();
        if (canonical.value.id !== data.id) throw changedSaveTarget(data.id);
      }
      const requestedView = canonical.value.slug === data.slug ? undefined : data.view;
      if (canonical.value.id !== data.id || canonical.value.slug !== data.slug || canonical.value.href.includes('/@'))
        throw redirect(canonicalRedirect(subjectUrlForView(canonical.value, requestedView), data.search));
      paths = canonical.value.paths;
      publicBook = 'subject' in canonical.value && canonical.value.subject.type === 'schema:Book';
    }

    const verification = await subjectVerification();
    return {
      verification,
      paths,
      publicBook,
    };
  });

export const Route = createFileRoute('/subjects/$id_/$slug')({
  staticData: { publicCache: false, readingWindowSearch: /^(screenCursor|screenSelection)$/ },
  pendingMinMs: 0,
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
        const { kernelClient } = await import('../../kernel/client');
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
    open?: 'read';
    realm?: string | undefined;
    board?: string | undefined;
    via?: string | undefined;
    recipeReturn?: string | undefined;
    node?: string | undefined;
    streamProperty?: string | undefined;
    streamDirection?: 'forward' | 'inverse' | undefined;
    fileSource?: string | undefined;
    slot?: 'collections' | 'save';
    slotResult?: string;
    ratingFailure?: true;
    ratingResult?: SubjectRatingFormHint;
    labelResult?: string;
    undoLabelId?: string;
    undoAssignmentId?: string;
    undoRevision?: string;
    undoKey?: string;
  } => {
    if (search.open === 'read' && Object.keys(search).length === 1) return { open: 'read' };
    // A publisher selects only a public Subject. No Context, command or return address comes with it.
    if (search.slot === 'save') {
      if (Object.keys(search).length !== 1) throw notFound();
      return { slot: 'save' };
    }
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
    open: search.open,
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
    const locale = getLocale();
    if (deps.open === 'read') {
      const { openBookFromWork } = await import('../../books/reader/reading-destination');
      signal.throwIfAborted();
      const href = await openBookFromWork(context.queryClient, params, locale, signal);
      throw redirect({ ...canonicalRedirect(href, '', '', 302), replace: true });
    }
    const reader =
      deps.realm || deps.board
        ? await awaitSubjectRoute(signal, () =>
            subjectRequestReader({ data: { realm: deps.realm, board: deps.board }, signal }),
          )
        : null;
    const search = keepSearch('', location.searchStr, location.hash);
    const canonical = () =>
      awaitSubjectRoute(signal, () =>
        readSubject({
          data: {
            realm: deps.realm,
            reader,
            id: params.id,
            slug: params.slug,
            locale,
            search,
            loadCollections: deps.slot === 'collections',
            slotResult: deps.slotResult,
            view: isView(params.slug) && params.slug !== 'overview' ? params.slug : undefined,
          },
          signal,
        }),
      );
    const view = 'overview' as const;
    const pageQuery = subjectPageQuery(params.id, locale, view, deps.realm, reader, deps.board);
    const renderRatingForm = typeof window === 'undefined' && deps.slot !== 'save';
    const combined =
      !deps.realm &&
      !deps.board &&
      search.length <= subjectRouteSearchLimit(search) &&
      params.slug.length <= 128 &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(params.id);
    const readQuestion = () => context.queryClient.prefetchQuery(subjectRatingQuery(params.id, locale, 'question'));
    // The script-free form's public question is shared by locale and has no Subject operand.
    let publicQuestion = renderRatingForm && combined ? readQuestion() : undefined;
    const cachedPage = combined ? context.queryClient.getQueryState(pageQuery.queryKey) : undefined;
    const attempt = combined
      ? await awaitSubjectRoute(signal, () => readPublicSubjectOverview(params.id, params.slug, locale, signal)).then(
          (result) => ({ result }),
          (error: unknown) => ({ error }),
        )
      : undefined;
    signal.throwIfAborted();
    const observed = attempt && 'result' in attempt ? attempt.result : undefined;
    const overviewAddress =
      observed?.kind === 'page' || observed?.kind === 'address' ? observed.overviewAddress : undefined;
    const current = overviewAddress ? subjectAddressPaths(overviewAddress, locale) : undefined;
    if (deps.slot === 'save' && current && current.id !== params.id) throw changedSaveTarget(params.id);
    if (current && (current.id !== params.id || current.slug !== params.slug)) {
      const requestedView = current.slug !== params.slug && isView(params.slug) ? params.slug : undefined;
      throw redirect(canonicalRedirect(subjectUrlForView(current, requestedView), search));
    }
    const data =
      observed?.kind === 'page' && current && observed.verification
        ? { verification: observed.verification, paths: current.paths, publicBook: false }
        : await canonical();
    if (attempt && 'error' in attempt) throw attempt.error;
    if (observed?.kind === 'address') throw new PageReadError('dependency_unavailable', 503);
    if (!publicQuestion && renderRatingForm && data.publicBook && !deps.board) publicQuestion = readQuestion();
    // Retain only a full reading under the shared page key. The address probe is specific to this route visit.
    const page = observed ?? (await awaitSubjectRoute(signal, () => context.queryClient.fetchQuery(pageQuery)));
    signal.throwIfAborted();
    if (observed?.kind === 'page') {
      const currentPage = context.queryClient.getQueryState(pageQuery.queryKey);
      if (currentPage === cachedPage && currentPage?.fetchStatus !== 'fetching')
        context.queryClient.setQueryData(pageQuery.queryKey, observed);
    }
    if (page.kind === 'redirect') {
      if (deps.slot === 'save') {
        if (page.target === 'account' || page.id === params.id) throw notFound();
        throw changedSaveTarget(params.id);
      }
      if (page.target === 'account')
        throw redirect(canonicalRedirect(accountHref(locale, page.id, view), location.searchStr, location.hash));
      const survivor = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(page.id, locale, deps.realm, reader),
        signal,
      );
      if (survivor.kind === 'missing') throw notFound();
      throw redirect({
        href: keepSearch(subjectUrlForView(survivor.value, view), location.searchStr, location.hash),
        statusCode: 301,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    if (page.kind !== 'page') throw notFound();
    const address = deps.realm ? contextSubjectAddress(page.page, locale) : undefined;
    if (address && address.slug !== params.slug)
      throw redirect(
        canonicalRedirect(
          subjectUrlForView(address, isView(params.slug) ? params.slug : undefined),
          location.searchStr,
          location.hash,
        ),
      );
    const subjectId = page.page.subject!;
    const [documentLabels] = await awaitSubjectRoute(signal, () =>
      Promise.all([
        deps.slot === 'save'
          ? undefined
          : readSubjectDocumentLabels(subjectId, locale, deps.labelResult, deps.labelUndo, deps.undoKey),
        // The script-free form needs the public question in the HTML. The browser still owns private answers.
        renderRatingForm && !page.page.account && !subjectPageRealm(page.page)
          ? (publicQuestion ?? context.queryClient.prefetchQuery(subjectRatingQuery(subjectId, locale, 'question')))
          : undefined,
      ]),
    );
    const reading = subjectBody(page.page);
    if (
      deps.slot === 'save' &&
      (!reading ||
        reading.subject.id !== params.id ||
        reading.subject.context !== PAGE_GLOBAL_CONTEXT ||
        reading.account)
    )
      throw notFound();
    const currentHref = location.publicHref;
    const tabs = subjectTabs(page.page);
    if (reading && !deps.realm && !page.page.account && !tabs.some((tab) => tab.view === 'discussion'))
      tabs.push({ view: 'discussion' });
    return {
      verification: data.verification,
      currentHref,
      publicBookReview:
        !deps.realm &&
        !deps.board &&
        reader === null &&
        !!reading &&
        literaryReaderType(reading.subject.type, reading.summary?.types),
      shareCard: page.shareCard,
      realm: deps.realm,
      paths: address?.paths ?? data.paths,
      reader,
      page: page.page,
      communityQueryKey: pageQuery.queryKey,
      tabs,
      type: page.frame ?? {},
      documentLabels,
    };
  },
  head: ({ loaderData, match }) =>
    loaderData
      ? subjectHead(loaderData.page, {
          ...pageHeadContext(match.pathname),
          ...(loaderData.paths ? { paths: loaderData.paths } : {}),
          shareCard: loaderData.shareCard,
          realm: loaderData.realm,
          ...(loaderData.type.label ? { typeLabel: loaderData.type.label } : {}),
          ...(loaderData.type.schemaOrgType ? { schemaOrgType: loaderData.type.schemaOrgType } : {}),
        })
      : { meta: [{ title: m.not_found_heading() }] },
  component: SubjectRoute,
  notFoundComponent: MissingSubject,
  errorComponent: SubjectReadingError,
});

function MissingSubject({ data }: { data?: unknown }) {
  const reviewing = useLocation({
    select: (location) => new URLSearchParams(location.searchStr).get('slot') === 'save',
  });
  if (!reviewing) return <RealmReadingMissing />;
  const originalId = data && typeof data === 'object' && 'originalId' in data ? data.originalId : undefined;
  return typeof originalId === 'string' && validSubjectId(originalId) ? (
    <MissingSaveReview originalId={originalId} />
  ) : (
    <MissingSaveReview />
  );
}

function SubjectRoute() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  if (search.slot === 'save') {
    const frame = subjectFrame(data.page, getLocale());
    if (!frame || frame.id !== data.page.subject || data.page.account || subjectPageRealm(data.page)) throw notFound();
    const read = subjectBody(data.page);
    return (
      <SubjectSaveReview
        key={frame.id}
        frame={frame}
        typeLabel={data.type.label}
        facts={read ? saveLinkFacts(read, getLocale()) : []}
      />
    );
  }
  return <SubjectOverview data={data} search={search} />;
}
