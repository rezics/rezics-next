import type { KernelClient } from '@rezics/client';
import type { SubjectPageData } from './page-model';
import { capturePageRead, admitPageRead } from './page-read-failure';
import { queryOptions } from '@tanstack/react-query';
import {
  PAGE_GLOBAL_CONTEXT,
  isView,
  type SubjectReviewQuery,
  type SubjectThreadSort,
  type View,
} from '@rezics/composition';
import { notFound } from '@tanstack/react-router';
import { createIsomorphicFn, createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { personalRead, publicRead } from '../../kernel/query';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { relationItemRows } from './relation-item-identity';
import { readWithin } from '../../kernel/read-deadline';
import { labelUndoRevisionParam } from '../../library/label-undo-revision';
import { loadSubjectLabelDocument, loadSubjectLibrarySlot } from '../../library/subject-slot-read';
import type { SubjectLabelUndo } from '../../library/subject-slot-contract';
import { loadSettingsPage } from '../../settings/preferences';
import type { SessionEnv } from '../../session/client';
import { defaultReader, type Reader } from '../../subject/reader';
import type { typeFrame as TypeFrame } from '../../subject/definitions';
import {
  SUBJECT_VIEW_CURSOR_LIMIT,
  validatePageBoard,
  validatePageRealm,
  validatePageNode,
  validateSubjectReviewQuery,
  validateSubjectThreadSort,
  validateViewCursor,
} from './view-cursor';
import { loadSubjectPage, PageReadError } from './subject-page-load';
import { gameReleaseWindow } from './game-overview';
import { gameReaderEntry } from '../catalogue/game-reader/model';
import { composedSubjectRead, subjectBody, subjectRead } from './subject-read';
import { readSoftwareCurrentRelease, softwareApplicationType } from '../catalogue/software-releases/model';
import { isRecord } from './shared';
import { loadContextSubject } from './context-subject';
import {
  readRatings,
  failedRatingSources,
  readOwnRating,
  QUESTION,
  RATING_SOURCES,
  type RatingSource,
  type RatingSources,
  type SubjectOwnRating,
} from './subject-ratings';
import { readReactionCounts, readOwnReaction, type SubjectOwnReaction } from './subject-reactions';
import { communityOverview, withComposedCommunity } from './subject-community';
import { projectShareCardPage } from '../../media/share-card-page';
import { locales } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { assertSubjectPageReadActive } from './subject-page-read-lifetime';
import { includeReleasedWorkCatalogue } from './subject-page-composition';
import { enrichWorkCharacters } from './character-directory/read';
import { subjectViewPaths, subjectUrlForView } from '../../subject/subject-href';
import { subjectPageType } from './subject-page-summary';
import { subjectTabs } from './views';

export const subjectKernelClient = createServerOnlyFn(
  async (
    locale: string,
    realm?: string,
    expectedReader?: string | null,
    signal?: AbortSignal,
    board?: string,
    viewerScoped = false,
  ) => {
    signal?.throwIfAborted();
    const { kernelClient } = await import('../../kernel/client');
    signal?.throwIfAborted();
    // Eden's treaty client is thenable; wrap it so this async boundary does not make a request to /v1.
    if (realm === undefined && board === undefined && !viewerScoped)
      return { client: kernelClient(locale), authorization: undefined, reader: null };
    const { env } = await import('cloudflare:workers');
    const { prepareSession, viewerCredential, sessionSubject } = await import('../../session/request');
    signal?.throwIfAborted();
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    signal?.throwIfAborted();
    const authorization = viewerCredential(request) ?? undefined;
    // Explicit bearer callers have no BFF subject. A digest partitions their cache without exposing the credential.
    const digest =
      authorization && !sessionSubject(request)
        ? Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(authorization))),
            (byte) => byte.toString(16).padStart(2, '0'),
          ).join('')
        : null;
    signal?.throwIfAborted();
    const reader = authorization ? (sessionSubject(request) ?? `credential:${digest}`) : null;
    if (expectedReader !== undefined && reader !== expectedReader)
      throw new PageReadError('dependency_unavailable', 503);
    return { client: kernelClient(locale), authorization, reader };
  },
);

/** Resolve the current request's cache partition. This value never grants native read authority. */
export const subjectRequestReader = createServerFn({ method: 'GET', strict: false })
  .validator((input: { realm?: string | undefined; board?: string | undefined }) => ({
    realm: validatePageRealm(input.realm),
    board: validatePageBoard(input.board),
  }))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const signal = getRequest().signal;
    signal.throwIfAborted();
    return (await subjectKernelClient('en', data.realm, undefined, signal, data.board)).reader;
  });

function validateReader(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !value || value.length > 128) throw notFound();
  return value;
}

export const subjectVerification = createServerOnlyFn(async () => {
  const { env } = await import('cloudflare:workers');
  const config = env as { TURNSTILE_SITE_KEY?: string; TURNSTILE_SCRIPT_URL?: string };
  return {
    sitekey: config.TURNSTILE_SITE_KEY ?? '',
    scriptUrl:
      (import.meta.env.DEV && config.TURNSTILE_SCRIPT_URL) ||
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  };
});

async function softwareCurrentForPage(
  client: KernelClient,
  page: SubjectPageData,
  locale: string,
  authorization: string | undefined,
  signal: AbortSignal,
) {
  const catalogue = page.catalogue;
  if (
    page.account ||
    catalogue?.state !== 'released' ||
    catalogue.type !== softwareApplicationType ||
    !catalogue.definitions
  )
    return;
  const definitions = catalogue.definitions;
  const read = subjectBody(page);
  if (!read || read.subject.type !== softwareApplicationType) return;
  return readWithin(
    (currentSignal) =>
      readSoftwareCurrentRelease(client, composedSubjectRead(read), definitions, locale, {
        ...(authorization ? { headers: { authorization } } : {}),
        signal: currentSignal,
      }),
    signal,
    3_000,
  ).catch(() => {
    assertSubjectPageReadActive(signal);
    return { state: 'unavailable' as const };
  });
}

const readSubjectPage = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35 ||
      (value.subjectType !== undefined && (typeof value.subjectType !== 'string' || value.subjectType.length > 128)) ||
      (value.view !== undefined && !isView(value.view)) ||
      (value.overviewSlug !== undefined &&
        (typeof value.overviewSlug !== 'string' ||
          value.overviewSlug.length > 128 ||
          value.view !== undefined ||
          value.realm !== undefined ||
          value.board !== undefined))
    )
      throw notFound();
    return {
      id: value.id,
      locale: value.locale,
      view: value.view as View | undefined,
      realm: validatePageRealm(value.realm),
      board: validatePageBoard(value.board),
      reader: validateReader(value.reader),
      overviewSlug: typeof value.overviewSlug === 'string' ? value.overviewSlug : undefined,
    };
  })
  .handler(async ({ data }) =>
    capturePageRead(async () => {
      const signal = getRequest().signal;
      setResponseHeader('cache-control', 'private, no-store');
      const { client, authorization } = await subjectKernelClient(
        data.locale,
        data.realm,
        data.reader,
        signal,
        data.board,
      );
      assertSubjectPageReadActive(signal);
      const cardLocale = locales.find((locale) => locale === data.locale);
      const options = { realm: data.realm, board: data.board, authorization, signal };
      const overview =
        data.overviewSlug !== undefined && cardLocale !== undefined && authorization === undefined
          ? {
              slug: data.overviewSlug,
              locale: cardLocale,
              unlabelled: m.subject_value_unlabelled({}, { locale: cardLocale }),
            }
          : undefined;
      const loaded = overview
        ? await loadSubjectPage(client, data.id, undefined, data.locale, { ...options, overviewAddress: overview })
        : await loadSubjectPage(client, data.id, data.view, data.locale, options);
      assertSubjectPageReadActive(signal);
      if (loaded.kind === 'address') return loaded;
      const verification =
        overview && loaded.kind === 'page' && loaded.overviewAddress ? await subjectVerification() : undefined;
      // Both branches depend on the admitted Subject, but the current display descriptor does
      // not depend on the historical catalogue release or any subsequent community decoration.
      const subject = loaded.kind === 'page' ? subjectRead(loaded.page) : undefined;
      const type = data.view === undefined && isRecord(subject?.body.related) ? subject?.subject.type : undefined;
      const overviewTypeFrame = type === 'schema:Book' && loaded.kind === 'page' ? loaded.overviewTypeFrame : undefined;
      const compose = async () => {
        const enriched =
          loaded.kind === 'page'
            ? ({
                ...loaded,
                page: await includeReleasedWorkCatalogue(client, loaded.page, subject?.subject, authorization, signal),
              } as const)
            : loaded;
        assertSubjectPageReadActive(signal);
        if (enriched.kind === 'page') enriched.page.requestedReader = data.reader;
        const shareCard =
          data.realm === undefined && authorization === undefined && cardLocale !== undefined
            ? projectShareCardPage(enriched, { id: data.id, locale: cardLocale })
            : undefined;
        const [composed, softwareCurrent] = await Promise.all([
          withComposedCommunity(client, enriched, signal),
          enriched.kind === 'page' && (data.view === undefined || data.view === 'overview')
            ? softwareCurrentForPage(client, enriched.page, data.locale, authorization, signal)
            : undefined,
        ]);
        if (softwareCurrent && composed.kind === 'page') composed.page.softwareCurrent = softwareCurrent;
        return { ...composed, shareCard };
      };
      const [composed, frame] = await Promise.all([
        compose(),
        type
          ? import('../../subject/definitions').then(({ displayTypeFrame, typeFrame }) => {
              assertSubjectPageReadActive(signal);
              return overviewTypeFrame === undefined
                ? typeFrame(type, data.locale, signal)
                : displayTypeFrame(overviewTypeFrame, data.locale);
            })
          : undefined,
      ]);
      assertSubjectPageReadActive(signal);
      return { ...composed, frame, ...(verification ? { verification } : {}) };
    }),
  );

/** Read one public Subject document without refreshing the rest of its configured page. */
export const readPublicSubjectDocument = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.documentId !== 'string' ||
      !value.documentId ||
      value.documentId.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35
    )
      throw notFound();
    return {
      documentId: value.documentId,
      locale: value.locale,
      realm: validatePageRealm(value.realm),
      reader: validateReader(value.reader),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    request.signal.throwIfAborted();
    const { client, authorization } = await subjectKernelClient(data.locale, data.realm, data.reader);
    request.signal.throwIfAborted();
    const response = await client.documents({ id: data.documentId }).get({
      fetch: {
        cache: 'no-store',
        signal: request.signal,
        ...(authorization ? { headers: { authorization } } : {}),
      },
    });
    const document = response.data?.document;
    if (response.status !== 200 || response.error || document?.availability !== 'available')
      return { ok: false as const };
    return { ok: true as const, document };
  });

const readSubjectViewPages = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35 ||
      !isView(value.view) ||
      (value.reviewPlace !== undefined &&
        (value.view !== 'reviews' ||
          value.realm !== undefined ||
          value.board !== undefined ||
          value.reviewPlace === PAGE_GLOBAL_CONTEXT)) ||
      (value.cursor !== undefined && typeof value.cursor !== 'string') ||
      (value.visitSlug !== undefined &&
        (typeof value.visitSlug !== 'string' || value.visitSlug.length > 128 || value.realm || value.board))
    )
      throw notFound();
    return {
      id: value.id,
      locale: value.locale,
      subjectType: value.subjectType as string | undefined,
      view: value.view,
      cursor: validateViewCursor(value.cursor),
      realm: validatePageRealm(value.realm),
      reviewPlace: validatePageRealm(value.reviewPlace),
      board: validatePageBoard(value.board),
      reader: validateReader(value.reader),
      node: validatePageNode(value.node),
      sort: validateSubjectThreadSort(value.sort, value.view),
      reviewQuery: validateSubjectReviewQuery(value.reviewQuery, value.view),
      visitSlug: value.visitSlug as string | undefined,
    };
  })
  .handler(async ({ data }) =>
    capturePageRead(async () => {
      const signal = getRequest().signal;
      setResponseHeader('cache-control', 'private, no-store');
      const { loadViewPages } = await import('./subject-frame-model');
      assertSubjectPageReadActive(signal);
      const { client, authorization } = await subjectKernelClient(
        data.locale,
        data.realm,
        data.reader,
        signal,
        data.board,
        !!data.reviewPlace,
      );
      assertSubjectPageReadActive(signal);
      const cardLocale = locales.find((locale) => locale === data.locale);
      // A citation query belongs to the original Subject even when its title changes.
      const exactReviews = data.reviewPlace && data.reviewQuery?.ratingQuestionId;
      const visitSlug = data.visitSlug;
      const observed =
        visitSlug !== undefined && cardLocale !== undefined
          ? await loadSubjectPage(client, data.id, undefined, data.locale, {
              signal,
              overviewAddress: {
                slug: visitSlug,
                locale: cardLocale,
                unlabelled: m.subject_value_unlabelled({}, { locale: cardLocale }),
              },
            }).then(
              (read) => ({ read }),
              (error: unknown) => ({ error }),
            )
          : undefined;
      assertSubjectPageReadActive(signal);
      const preparedOverview =
        observed && 'read' in observed && observed.read.kind === 'page' && observed.read.overviewAddress
          ? observed.read
          : undefined;
      let visit: { href: string; paths: ReturnType<typeof subjectViewPaths> } | undefined;
      if (visitSlug !== undefined) {
        const address =
          observed && 'read' in observed && 'overviewAddress' in observed.read
            ? observed.read.overviewAddress
            : undefined;
        let canonical;
        if (cardLocale !== undefined && address) {
          const { subjectAddressPaths } = await import('../../subject/load-subject');
          canonical = subjectAddressPaths(address, cardLocale);
        } else {
          const fallback = await loadContextSubject(client, data.id, data.locale, { signal });
          if (fallback.kind === 'missing') throw notFound();
          canonical = fallback.value;
        }
        assertSubjectPageReadActive(signal);
        if (exactReviews && canonical.id !== data.id) throw notFound();
        if (canonical.id !== data.id || canonical.slug !== visitSlug || canonical.href.includes('/@'))
          return {
            kind: 'redirect' as const,
            id: canonical.id,
            visitRedirect: subjectUrlForView(canonical, data.view),
          };
        if (observed && 'error' in observed) throw observed.error;
        if (observed && 'read' in observed && observed.read.kind === 'address')
          throw new PageReadError('dependency_unavailable', 503);
        visit = { href: canonical.href, paths: subjectViewPaths(canonical.paths, data.view) };
      }
      // An independent review visit uses the public work frame. No private search or
      // continuation belongs to the Global composition that supplies that frame.
      const loaded = await loadViewPages(
        client,
        data.id,
        data.view,
        data.locale,
        data.reviewPlace ? undefined : data.cursor,
        {
          realm: data.realm,
          board: data.board,
          node: data.reviewPlace ? undefined : data.node,
          sort: data.reviewPlace ? undefined : data.sort,
          reviewQuery: data.reviewPlace ? undefined : data.reviewQuery,
          authorization: data.reviewPlace ? undefined : authorization,
          signal,
          overview: preparedOverview?.page,
        },
      );
      assertSubjectPageReadActive(signal);
      if (
        exactReviews &&
        (loaded.kind !== 'page' ||
          loaded.page.subject !== data.id ||
          loaded.overview.subject !== data.id ||
          !subjectTabs(loaded.overview).some((tab) => tab.view === 'reviews'))
      )
        throw notFound();
      if (loaded.kind !== 'page') return { ...loaded, visit };
      const cataloguePage = await includeReleasedWorkCatalogue(
        client,
        loaded.page,
        subjectRead(loaded.page)?.subject,
        authorization,
        signal,
      );
      const page = await enrichWorkCharacters(
        client,
        cataloguePage,
        data.locale,
        authorization,
        signal,
        loaded.overview,
      );
      const overview =
        page.subject === loaded.overview.subject && page.catalogue
          ? { ...loaded.overview, catalogue: page.catalogue }
          : await includeReleasedWorkCatalogue(
              client,
              loaded.overview,
              subjectRead(loaded.overview)?.subject,
              authorization,
              signal,
            );
      if (data.view === 'contents' && page.subject === overview.subject && page.context?.id === overview.context?.id) {
        const work = subjectBody(overview);
        if (work && !work.account && !overview.account && gameReaderEntry(work.subject.type, work.summary?.types)) {
          const releases = gameReleaseWindow(overview);
          if (releases) page.gameReleaseWindow = releases;
          if (!page.catalogue && overview.catalogue) page.catalogue = overview.catalogue;
        }
      }
      const enriched = { ...loaded, page, overview };
      const shareCard =
        !data.reviewPlace && data.realm === undefined && authorization === undefined && cardLocale !== undefined
          ? projectShareCardPage({ kind: 'page', page: overview }, { id: data.id, locale: cardLocale })
          : undefined;
      page.requestedReader = data.reader;
      overview.requestedReader = data.reader;
      page.requestedBoard = data.board;
      overview.requestedBoard = data.board;
      const community = withComposedCommunity(
        client,
        { kind: 'page', page },
        signal,
        data.reviewPlace
          ? {
              place: data.reviewPlace,
              ...(data.reader && subjectPageType(overview) === 'bf:Instance' ? { editionId: data.id } : {}),
              cursor: data.cursor,
              node: data.node,
              sort: data.sort,
              reviewQuery: data.reviewQuery,
              authorization,
            }
          : undefined,
        data.view === 'reviews' || data.view === 'discussion'
          ? { kind: data.view === 'reviews' ? 'review' : 'discussion', node: data.node, authorization }
          : undefined,
      );
      const [result, softwareCurrent] = await Promise.all([
        community,
        data.view === 'releases' ? softwareCurrentForPage(client, page, data.locale, authorization, signal) : undefined,
      ]);
      assertSubjectPageReadActive(signal);
      if (result.kind !== 'page') return result;
      if (softwareCurrent) result.page.softwareCurrent = softwareCurrent;
      const bookFrame =
        preparedOverview?.overviewTypeFrame !== undefined && subjectPageType(loaded.overview) === 'schema:Book'
          ? (await import('../../subject/definitions')).displayTypeFrame(
              preparedOverview.overviewTypeFrame,
              data.locale,
            )
          : undefined;
      const verification = data.realm || visit ? await subjectVerification() : undefined;
      assertSubjectPageReadActive(signal);
      return {
        ...enriched,
        shareCard,
        visit,
        bookFrame,
        ...(verification ? { verification } : {}),
        page: result.page,
        overview: communityOverview(loaded.overview),
      };
    }),
  );

const readSubjectCanonical = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35
    )
      throw notFound();
    return {
      id: value.id,
      locale: value.locale,
      realm: validatePageRealm(value.realm),
      reader: validateReader(value.reader),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const signal = getRequest().signal;
    signal.throwIfAborted();
    const { client, authorization } = await subjectKernelClient(data.locale, data.realm, data.reader, signal);
    signal.throwIfAborted();
    return loadContextSubject(client, data.id, data.locale, { realm: data.realm, authorization, signal });
  });

const readSubjectFrame = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.type !== 'string' ||
      value.type.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35
    )
      throw notFound();
    return { type: value.type, locale: value.locale };
  })
  .handler(async ({ data }) => {
    const { typeFrame } = await import('../../subject/definitions');
    return typeFrame(data.type, data.locale);
  });

function validRelationLocale(locale: unknown): locale is string {
  return typeof locale === 'string' && locale.length <= 35;
}

const readSubjectRelations = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      !Array.isArray(value.properties) ||
      value.properties.some((item) => typeof item !== 'string' || item.length > 128) ||
      !validRelationLocale(value.locale)
    )
      throw notFound();
    return { properties: value.properties as string[], locale: value.locale };
  })
  .handler(async ({ data }) => {
    const { relationLabels } = await import('../../subject/definitions');
    return relationLabels(data.properties, data.locale);
  });

const readSubjectLinks = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35 ||
      (value.property !== undefined && (typeof value.property !== 'string' || value.property.length > 128))
    )
      throw notFound();
    return {
      id: value.id,
      locale: value.locale,
      property: value.property as string | undefined,
      cursor: validateViewCursor(value.cursor),
    };
  })
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    const result = await (await subjectKernelClient(data.locale)).client.subjects({ id: data.id }).links.get({
      fetch: { signal },
      query: {
        limit: 100,
        ...(data.property ? { property: data.property } : {}),
        ...(data.cursor ? { cursor: data.cursor } : {}),
      },
    });
    return { status: result.status, body: result.data ?? {} };
  });

export function subjectLabelUndoFromSearch({
  undoLabelId,
  undoAssignmentId,
  undoRevision,
}: {
  undoLabelId?: string;
  undoAssignmentId?: string;
  undoRevision?: string | number;
}): SubjectLabelUndo | undefined {
  const revision = labelUndoRevisionParam(undoRevision);
  if (
    !undoLabelId ||
    undoLabelId.length > 128 ||
    !undoAssignmentId ||
    undoAssignmentId.length > 128 ||
    revision === undefined
  )
    return undefined;
  return { labelId: undoLabelId, assignmentId: undoAssignmentId, revision: Number(revision) };
}

/** Only the canonical document loader reads this snapshot, outside the route's query cache. */
export const readSubjectDocumentLabels = createIsomorphicFn()
  .server(async (id: string, locale: string, result?: string, undo?: SubjectLabelUndo, undoKey?: string) => {
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { kernelClient } = await import('../../kernel/client');
    setResponseHeader('cache-control', 'private, no-store');
    return loadSubjectLabelDocument(
      kernelClient(locale),
      request,
      env as Partial<SessionEnv>,
      id,
      result,
      undo,
      undoKey,
    );
  })
  .client(() => undefined);

const readSubjectLibrary = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35 ||
      (value.subjectType !== undefined && (typeof value.subjectType !== 'string' || value.subjectType.length > 128)) ||
      (value.loadCollections !== undefined && typeof value.loadCollections !== 'boolean') ||
      (value.labelResult !== undefined && (typeof value.labelResult !== 'string' || value.labelResult.length > 64)) ||
      (value.labelUndo !== undefined &&
        (!value.labelUndo ||
          typeof value.labelUndo !== 'object' ||
          Array.isArray(value.labelUndo) ||
          typeof (value.labelUndo as Record<string, unknown>).labelId !== 'string' ||
          !(value.labelUndo as Record<string, unknown>).labelId ||
          ((value.labelUndo as Record<string, unknown>).labelId as string).length > 128 ||
          typeof (value.labelUndo as Record<string, unknown>).assignmentId !== 'string' ||
          !(value.labelUndo as Record<string, unknown>).assignmentId ||
          ((value.labelUndo as Record<string, unknown>).assignmentId as string).length > 128 ||
          !Number.isSafeInteger((value.labelUndo as Record<string, unknown>).revision) ||
          Number((value.labelUndo as Record<string, unknown>).revision) < 1))
    )
      throw notFound();
    return {
      id: value.id,
      locale: value.locale,
      subjectType: value.subjectType as string | undefined,
      loadCollections: value.loadCollections === true,
      labelResult: value.labelResult as string | undefined,
      labelUndo: value.labelUndo as SubjectLabelUndo | undefined,
    };
  })
  .handler(async ({ data }) => {
    const { env } = await import('cloudflare:workers');
    setResponseHeader('cache-control', 'private, no-store');
    return loadSubjectLibrarySlot(
      (await subjectKernelClient(data.locale)).client,
      getRequest(),
      env as Partial<SessionEnv>,
      data.id,
      {
        locale: data.locale,
        loadCollections: data.loadCollections,
        labelResult: data.labelResult,
        labelUndo: data.labelUndo,
        subjectType: data.subjectType,
      },
    );
  });

const readSubjectReader = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35
    )
      throw notFound();
    return { id: value.id, locale: value.locale };
  })
  .handler(async ({ data }) => {
    const { env } = await import('cloudflare:workers');
    setResponseHeader('cache-control', 'private, no-store');
    const settings = await loadSettingsPage(
      (await subjectKernelClient(data.locale)).client,
      getRequest(),
      env as Partial<SessionEnv>,
      { signal: getRequest().signal },
    );
    if (!settings.signedIn) return { reader: null, preferences: defaultReader };
    const preferences = 'preferences' in settings ? settings.preferences : undefined;
    return {
      reader: settings.accountId ?? null,
      preferences: preferences
        ? { spoilerLevel: preferences.spoilerLevel, suitability: preferences.suitability }
        : defaultReader,
    };
  });

const readSubjectReactions = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35
    )
      throw notFound();
    return { id: value.id, locale: value.locale };
  })
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    signal.throwIfAborted();
    const { client } = await subjectKernelClient(data.locale);
    signal.throwIfAborted();
    return readReactionCounts(client, data.id, signal);
  });

const readSubjectOwnReaction = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35 ||
      (value.expectedReader !== undefined &&
        value.expectedReader !== null &&
        (typeof value.expectedReader !== 'string' || !value.expectedReader || value.expectedReader.length > 128))
    )
      throw notFound();
    return {
      id: value.id,
      locale: value.locale,
      expectedReader: typeof value.expectedReader === 'string' ? value.expectedReader : null,
    };
  })
  .handler(async ({ data }) => {
    const { env } = await import('cloudflare:workers');
    setResponseHeader('cache-control', 'private, no-store');
    return readOwnReaction(
      (await subjectKernelClient(data.locale)).client,
      getRequest(),
      env as Partial<SessionEnv>,
      data.id,
      data.expectedReader,
    );
  });

export const readSubjectRatings = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35
    )
      throw notFound();
    const source = RATING_SOURCES.find((source) => source === value.source);
    if (value.source !== undefined && !source) throw notFound();
    return { id: value.id, locale: value.locale, source };
  })
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    signal.throwIfAborted();
    const { client } = await subjectKernelClient(data.locale);
    signal.throwIfAborted();
    // This optional public source can be part of the initial document.
    if (data.source === 'question') {
      return readWithin((signal) => readRatings(client, data.id, 'question', signal), signal, 3_000).catch(() => {
        signal.throwIfAborted();
        return failedRatingSources('question');
      });
    }
    return readRatings(client, data.id, data.source, signal);
  });

const readSubjectOwnRating = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35 ||
      (value.expectedReader !== null &&
        (typeof value.expectedReader !== 'string' || !value.expectedReader || value.expectedReader.length > 128))
    )
      throw notFound();
    return { id: value.id, locale: value.locale, expectedReader: value.expectedReader as string | null };
  })
  .handler(async ({ data }) => {
    const { env } = await import('cloudflare:workers');
    setResponseHeader('cache-control', 'private, no-store');
    return readOwnRating(
      (await subjectKernelClient(data.locale)).client,
      getRequest(),
      env as Partial<SessionEnv>,
      data.id,
      data.expectedReader,
    );
  });

export type SubjectReaderObservation = { reader: string | null; preferences: Reader };

export type SubjectPersonalQueryScope = {
  reader: string | null;
  admission: number;
  view: string;
  cacheEpoch: number;
  errorEpoch?: number;
  incarnation?: number;
  scopeKey?: string;
  getWriteRevision?: () => number;
  hasLiveObserver?: () => boolean;
  isCurrent?: () => boolean;
  recordRatingRead?: (rating: SubjectOwnRating) => void;
};

export type SubjectPersonalReadTransport = {
  readReader: (input: { id: string; locale: string }, signal?: AbortSignal) => Promise<SubjectReaderObservation>;
  readOwnRating: (
    input: { id: string; locale: string; expectedReader: string | null },
    signal?: AbortSignal,
  ) => Promise<SubjectOwnRating>;
};

const defaultSubjectPersonalTransport: SubjectPersonalReadTransport = {
  readReader: (data, signal) => readSubjectReader(signal ? { data, signal } : { data }),
  readOwnRating: (data, signal) => readSubjectOwnRating(signal ? { data, signal } : { data }),
};

const emptySubjectPersonalScope: SubjectPersonalQueryScope = {
  reader: null,
  admission: 0,
  view: 'overview',
  cacheEpoch: 0,
};

function subjectPersonalMeta(
  id: string,
  locale: string,
  scope: SubjectPersonalQueryScope,
  kind: 'reader' | 'own-rating',
) {
  return {
    subjectPersonalScope: scope.scopeKey ?? JSON.stringify([id, locale, scope.reader, scope.admission, scope.view]),
    subjectPersonalCacheEpoch: scope.cacheEpoch,
    subjectPersonalErrorEpoch: scope.errorEpoch ?? 0,
    subjectPersonalIncarnation: scope.incarnation ?? 0,
    subjectPersonalKind: kind,
  };
}

const key = (kind: string, id: string, locale: string, view?: string) =>
  [kind, id, locale, ...(view ? [view] : [])] as const;

export {
  keepSearch,
  subjectUrlForView,
  canonicalRedirect,
  accountHref,
  subjectHref,
  subjectViewPaths,
} from '../../subject/load-subject';

export async function readPublicSubjectOverview(id: string, slug: string, locale: string, signal: AbortSignal) {
  return admitPageRead(await readSubjectPage({ data: { id, locale, overviewSlug: slug }, signal }));
}

export const subjectPageQuery = (
  id: string,
  locale: string,
  view: View | 'overview' = 'overview',
  realm?: string,
  reader: string | null = null,
  board?: string,
) =>
  queryOptions({
    ...publicRead,
    // A successful composition is a new admission even when all disclosed values compare equal.
    // Keep the loader result through rendering and hydration so the mounted reader can bind it.
    structuralSharing: false,
    staleTime: 0,
    queryKey: [...key('subject-page', id, locale, view), realm ?? null, reader, board ?? null],
    retry: false,
    queryFn: async ({ signal }) => {
      const result = admitPageRead(
        await readSubjectPage({
          data: { id, locale, realm, reader, ...(board ? { board } : {}), ...(view !== 'overview' ? { view } : {}) },
          signal,
        }),
      );
      if (result.kind === 'address') throw new PageReadError('dependency_unavailable', 503);
      return result;
    },
  });

export const subjectViewPagesQuery = (
  id: string,
  locale: string,
  view: View,
  cursor?: string,
  realm?: string,
  node?: string,
  reader: string | null = null,
  board?: string,
  reviewQuery?: SubjectReviewQuery,
  visitSlug?: string,
  panelId?: string,
  sort?: SubjectThreadSort,
  reviewPlace?: string,
) =>
  queryOptions({
    ...publicRead,
    structuralSharing: false,
    staleTime: panelId && !realm && !board && !reader ? publicRead.staleTime : 0,
    queryKey: [
      'subject-view-pages',
      id,
      locale,
      view,
      cursor ?? null,
      realm ?? null,
      node ?? null,
      reader,
      board ?? null,
      ...(reviewPlace ? (['reviewPlace', reviewPlace] as const) : []),
      ...(sort ? (['sort', sort] as const) : []),
      ...(reviewQuery ? ([reviewQuery] as const) : []),
      ...(visitSlug !== undefined ? (['visit', visitSlug] as const) : []),
      ...(panelId ? (['panel', panelId] as const) : []),
    ] as const,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await readSubjectViewPages({
        data: {
          id,
          locale,
          view,
          realm,
          node,
          reader,
          ...(board ? { board } : {}),
          ...(reviewPlace ? { reviewPlace } : {}),
          ...(sort ? { sort } : {}),
          ...(reviewQuery ? { reviewQuery } : {}),
          ...(cursor !== undefined ? { cursor } : {}),
          ...(visitSlug !== undefined ? { visitSlug } : {}),
        },
        signal,
      });
      // A refused local panel replaces its cached page. A transport error can retain it.
      if (panelId && result.kind === 'read-failed') {
        const { code, status } = result.failure;
        if (!new PageReadError(code, status).retryable) return { kind: 'missing' as const, visit: undefined };
      }
      return admitPageRead(result);
    },
  });

export const subjectCanonicalQuery = (id: string, locale: string, realm?: string, reader: string | null = null) =>
  queryOptions({
    ...publicRead,
    staleTime: 0,
    retry: false,
    gcTime: 0,
    queryKey: ['subject-canonical', id, locale, realm ?? null, reader] as const,
    queryFn: ({ signal }) => readSubjectCanonical({ data: { id, locale, realm, reader }, signal }),
  });

export const subjectFrameQuery = (type: string, locale: string) =>
  queryOptions({
    ...publicRead,
    queryKey: ['subject-frame', type, locale] as const,
    queryFn: (): Promise<Awaited<ReturnType<typeof TypeFrame>>> =>
      type ? readSubjectFrame({ data: { type, locale } }) : Promise.resolve({}),
  });

export const subjectRelationsQuery = (properties: string[], locale: string) =>
  queryOptions({
    ...publicRead,
    queryKey: ['subject-relations', properties, locale] as const,
    queryFn: (): ReturnType<typeof readSubjectRelations> =>
      Array.isArray(properties) && properties.length === 0 && validRelationLocale(locale)
        ? Promise.resolve({})
        : readSubjectRelations({ data: { properties, locale } }),
  });

export const subjectLinksQuery = (id: string, locale: string, property?: string, cursor?: string) =>
  queryOptions({
    ...publicRead,
    queryKey: ['subject-links', id, locale, property ?? null, cursor ?? null] as const,
    queryFn: async ({ signal }) => {
      const page = await readSparseWindows({
        cursor: cursor ?? null,
        signal,
        read: (position) =>
          readSubjectLinks({
            data: { id, locale, ...(property ? { property } : {}), ...(position ? { cursor: position } : {}) },
            signal,
          }),
        next: ({ status, body }) => {
          if (status !== 200 || !('links' in body) || !('next' in body)) return null;
          const rows = relationItemRows(body.links, 'links');
          return rows &&
            rows.length <= 100 &&
            rows.every((row) => row.summary === null) &&
            typeof body.next === 'string' &&
            body.next.length <= SUBJECT_VIEW_CURSOR_LIMIT
            ? body.next
            : null;
        },
      });
      return page.reason === 'cycle' || (page.reads > 1 && page.value.status === 400)
        ? { status: 409, body: {} }
        : page.value;
    },
  });

export const subjectLibraryQuery = (
  id: string,
  locale: string,
  loadCollections = false,
  labelResult?: string,
  labelUndo?: SubjectLabelUndo,
  subjectType?: string,
) =>
  queryOptions({
    ...personalRead,
    queryKey: [
      'subject-library',
      id,
      locale,
      subjectType ?? null,
      ...(loadCollections ? [true] : []),
      ...(labelResult !== undefined || labelUndo
        ? [{ labelResult: labelResult ?? null, labelUndo: labelUndo ?? null }]
        : []),
    ] as const,
    queryFn: () =>
      readSubjectLibrary({
        data: { id, locale, loadCollections, labelResult, labelUndo, subjectType },
      }),
    retry: false,
  });

export const subjectReaderQuery = (
  id: string,
  locale: string,
  scope: SubjectPersonalQueryScope = emptySubjectPersonalScope,
  transport: SubjectPersonalReadTransport = defaultSubjectPersonalTransport,
) =>
  queryOptions({
    ...personalRead,
    queryKey: [
      'subject-reader',
      id,
      locale,
      scope.reader,
      scope.admission,
      scope.view,
      scope.cacheEpoch,
      scope.errorEpoch ?? 0,
      scope.incarnation ?? 0,
    ] as const,
    meta: subjectPersonalMeta(id, locale, scope, 'reader'),
    queryFn: async ({ signal }) => {
      signal.throwIfAborted();
      const result = await transport.readReader({ id, locale }, signal);
      signal.throwIfAborted();
      if ((scope.isCurrent && !scope.isCurrent()) || (scope.hasLiveObserver && !scope.hasLiveObserver()))
        throw new Error('Subject preference observation retired');
      if (result.reader !== scope.reader) throw new Error('Subject preference reader changed');
      return result;
    },
    retry: false,
  });

export const subjectReactionsQuery = (id: string, locale: string) =>
  queryOptions({
    ...publicRead,
    queryKey: ['subject-reactions', id, locale] as const,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await readSubjectReactions({ data: { id, locale }, signal });
      signal.throwIfAborted();
      return result;
    },
  });

export const subjectRatingQuery = (id: string, locale: string, source?: RatingSource) =>
  queryOptions<RatingSources>({
    ...publicRead,
    // The public question has no Work operand. Keep it out of the Work prefix invalidated after a vote.
    queryKey:
      source === 'question'
        ? (['public-rating-question', QUESTION, locale] as const)
        : (['subject-rating', id, locale, ...(source ? [source] : [])] as const),
    staleTime:
      source === 'question'
        ? (query) => (query.state.data?.question.kind === 'ready' ? publicRead.staleTime : 0)
        : publicRead.staleTime,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        const result = await readSubjectRatings({ data: { id, locale, ...(source ? { source } : {}) }, signal });
        signal.throwIfAborted();
        return result;
      } catch {
        signal.throwIfAborted();
        return failedRatingSources(source);
      }
    },
  });

export type SubjectReactionQueryScope = {
  reader: string | null;
  admission: number;
  view: string;
  cacheEpoch: number;
  scopeKey: string;
  isCurrent(): boolean;
  hasLiveObserver(): boolean;
  getWriteRevision?: () => number;
};

const emptySubjectReactionScope: SubjectReactionQueryScope = {
  reader: null,
  admission: 0,
  view: 'overview',
  cacheEpoch: 0,
  scopeKey: 'anonymous',
  isCurrent: () => false,
  hasLiveObserver: () => false,
};

export const subjectOwnReactionQuery = (
  id: string,
  locale: string,
  scope: SubjectReactionQueryScope = emptySubjectReactionScope,
) =>
  queryOptions({
    ...personalRead,
    queryKey: [
      'subject-own-reaction',
      id,
      locale,
      scope.reader,
      scope.admission,
      scope.view,
      scope.cacheEpoch,
    ] as const,
    meta: { subjectReactionScope: scope.scopeKey, subjectReactionCacheEpoch: scope.cacheEpoch },
    queryFn: async ({ signal, client, queryKey }): Promise<SubjectOwnReaction> => {
      signal.throwIfAborted();
      const writeRevision = scope.getWriteRevision?.();
      const reader = scope.reader;
      if (!reader || !scope.isCurrent() || !scope.hasLiveObserver())
        throw new Error('Subject reaction observation retired');
      const result = await readSubjectOwnReaction({ data: { id, locale, expectedReader: reader }, signal });
      signal.throwIfAborted();
      if (!scope.isCurrent() || !scope.hasLiveObserver()) throw new Error('Subject reaction observation retired');
      if (scope.getWriteRevision && scope.getWriteRevision() !== writeRevision) {
        const current = client.getQueryData<SubjectOwnReaction>(queryKey);
        if (current !== undefined) return current;
        throw new Error('Subject reaction read superseded by a write');
      }
      if (!result || result.reader !== reader) throw new Error('Subject reaction reader changed');
      return result;
    },
    enabled: personalRead.enabled && scope.reader !== null && scope.isCurrent() && scope.hasLiveObserver(),
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

export const subjectOwnRatingQuery = (
  id: string,
  locale: string,
  scope: SubjectPersonalQueryScope = emptySubjectPersonalScope,
  transport: SubjectPersonalReadTransport = defaultSubjectPersonalTransport,
) =>
  queryOptions({
    ...personalRead,
    queryKey: [
      'subject-own-rating',
      id,
      locale,
      scope.reader,
      scope.admission,
      scope.view,
      scope.cacheEpoch,
      scope.errorEpoch ?? 0,
      scope.incarnation ?? 0,
    ] as const,
    meta: subjectPersonalMeta(id, locale, scope, 'own-rating'),
    queryFn: async (context) => {
      const { signal } = context;
      signal.throwIfAborted();
      const writeRevision = scope.getWriteRevision?.() ?? 0;
      const result = await transport.readOwnRating({ id, locale, expectedReader: scope.reader }, signal);
      signal.throwIfAborted();
      if ((scope.isCurrent && !scope.isCurrent()) || (scope.hasLiveObserver && !scope.hasLiveObserver()))
        throw new Error('Subject rating observation retired');
      if (scope.getWriteRevision && scope.getWriteRevision() !== writeRevision) {
        const current = context.client.getQueryData<SubjectOwnRating>(context.queryKey);
        if (current !== undefined) return current;
        throw new Error('Subject rating read superseded by a write');
      }
      if (result.reader !== scope.reader) throw new Error('Subject rating reader changed');
      scope.recordRatingRead?.(result);
      return result;
    },
    retry: false,
  });
