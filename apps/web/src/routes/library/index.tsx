import { prepareExposure } from '../../kernel/exposure';
import { requirePrivatePageAccess } from '../../session/guard';
import { loadPrivatePage } from '../../session/private-page';
import { SessionUnavailableError } from '../../session/unavailable';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { readPersonalLibraryCurrent } from '../../library/shelf/personal-library-server';
import { loadCurrentLabelShelfPage, type CurrentLabelShelfData } from '../../library/shelf/label-shelf-read';
import { labelUndoRevisionParam } from '../../library/label-undo-revision';
import { resolveShelfPresentation } from '../../library/shelf/shelf-preferences';
import { submitSubjectLabelForm } from '../../library/subject-slot-form-action';
import type { SessionEnv } from '../../session/client';
import {
  shelfAddressIssues,
  shelfTitleFilter,
  shelfCursor,
  validateShelfSearch,
  type ShelfSearch,
} from '../../library/shelf/shelf-params';
import { LibraryPresentationBoundary } from '../../library/shelf/shelf-preferences-current';
import { AssetLibrary } from '../../library/asset-library';
import { readCurrentShelfPreferences } from '../../settings/shelf-preferences-current';
import type { ShelfPreferenceSnapshot } from '../../library/settings-adapter';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

type LibrarySearch = ShelfSearch & {
  assets?: 1;
  labelResult?: string;
  undoKey?: string;
  undoLabelId?: string;
  undoSubjectId?: string;
  undoAssignmentId?: string;
  undoRevision?: string | undefined;
};

const routeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$(?![\s\S])/i;
const readLabelShelf = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('labelId' in input) ||
      typeof input.labelId !== 'string' ||
      !routeId.test(input.labelId)
    )
      throw notFound();
    const value = input as Record<string, unknown>;
    const cursor = shelfCursor(value.cursor);
    if (value.cursor !== undefined && value.cursor !== '' && !cursor) throw notFound();
    const undo =
      typeof value.undoSubjectId === 'string' &&
      typeof value.undoAssignmentId === 'string' &&
      typeof value.undoLabelId === 'string' &&
      typeof value.undoRevision === 'number' &&
      Number.isSafeInteger(value.undoRevision) &&
      value.undoRevision > 0
        ? {
            subjectId: value.undoSubjectId,
            assignmentId: value.undoAssignmentId,
            labelId: value.undoLabelId,
            revision: value.undoRevision,
          }
        : undefined;
    return {
      labelId: input.labelId,
      cursor,
      undo,
      labelResult: typeof value.labelResult === 'string' ? value.labelResult : undefined,
      undoKey: typeof value.undoKey === 'string' && routeId.test(value.undoKey) ? value.undoKey : undefined,
    };
  })
  .handler(async ({ data }): Promise<CurrentLabelShelfData> => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadCurrentLabelShelfPage(kernelClient(), getRequest(), env as Partial<SessionEnv>, {
      labelId: data.labelId,
      limit: 100,
      ...(data.cursor !== undefined ? { cursor: data.cursor } : {}),
      ...(data.undo !== undefined ? { undo: data.undo } : {}),
      ...(data.undoKey !== undefined ? { undoKey: data.undoKey } : {}),
      ...(data.labelResult !== undefined ? { labelResult: data.labelResult } : {}),
    });
  });

// Resolve the saved sort before starting any of the three independently prepared Library reads.
const readTrackedShelf = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object' || Array.isArray(input) || 'label' in input || 'assets' in input)
      throw notFound();
    const raw = input as Record<string, unknown>;
    if (shelfAddressIssues(raw).length) throw notFound();
    return validateShelfSearch(raw);
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const signal = getRequest().signal;
    signal.throwIfAborted();
    const shelfSnapshot: ShelfPreferenceSnapshot = await readCurrentShelfPreferences();
    signal.throwIfAborted();
    const { search } = resolveShelfPresentation(data, shelfSnapshot.shelf ?? undefined);
    const issues = shelfAddressIssues(search);
    if (issues.length) return { addressRecovery: issues };
    const page = await readPersonalLibraryCurrent({ data: search });
    signal.throwIfAborted();
    if (page.sessionSubject && shelfSnapshot.accountId && page.sessionSubject !== shelfSnapshot.accountId)
      throw new SessionUnavailableError();
    return { ...page, shelfSnapshot };
  });

export const Route = createFileRoute('/library/')({
  // A returning reader needs this visit's preferences and rows before a command can be offered.
  preload: false,
  gcTime: 0,
  staticData: { readingWindowSearch: /^(page|cursor|orderBy|direction|layout|columns|size)$/ },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const form = await request.clone().formData();
        const result = await submitSubjectLabelForm(request);
        if (result instanceof Response) return result;
        const url = new URL(request.url);
        url.searchParams.delete('labelResult');
        url.searchParams.delete('undoLabelId');
        url.searchParams.delete('undoSubjectId');
        url.searchParams.delete('undoAssignmentId');
        url.searchParams.delete('undoRevision');
        url.searchParams.delete('undoKey');
        if (result.ok && form.get('intent') === 'unassign' && 'restoreRevision' in result && result.restoreRevision) {
          url.searchParams.set('labelResult', 'label-removed');
          url.searchParams.set('undoLabelId', String(form.get('labelId') ?? ''));
          url.searchParams.set('undoSubjectId', String(form.get('subjectId') ?? ''));
          url.searchParams.set('undoAssignmentId', String(form.get('assignmentId') ?? ''));
          url.searchParams.set('undoRevision', String(result.restoreRevision));
        } else if (!result.ok) {
          if (form.get('intent') === 'restore') {
            url.searchParams.set('undoLabelId', String(form.get('labelId') ?? ''));
            url.searchParams.set('undoSubjectId', String(form.get('subjectId') ?? ''));
            url.searchParams.set('undoAssignmentId', String(form.get('assignmentId') ?? ''));
            url.searchParams.set('undoRevision', String(form.get('revision') ?? ''));
            url.searchParams.set('undoKey', String(form.get('idempotencyKey') ?? ''));
          }
          const value =
            result.reason === 'capacity'
              ? 'label-capacity'
              : result.reason.startsWith('restore-')
                ? `label-${result.reason}`
                : result.reason;
          url.searchParams.set('labelResult', value);
        }
        return new Response(null, {
          status: 303,
          headers: { location: url.pathname + url.search, 'cache-control': 'private, no-store' },
        });
      },
    },
  },
  beforeLoad: async (context) => {
    const sessionAccess = await requirePrivatePageAccess(context);
    if (sessionAccess.state === 'signed-in') await prepareExposure(context.context.queryClient);
    return { sessionAccess };
  },
  validateSearch: (search: Record<string, unknown>): LibrarySearch => ({
    ...validateShelfSearch(search),
    ...(search.assets === 1 || search.assets === '1' ? { assets: 1 as const } : {}),
    ...(typeof search.labelResult === 'string' ? { labelResult: search.labelResult } : {}),
    ...(typeof search.undoKey === 'string' ? { undoKey: search.undoKey } : {}),
    ...(typeof search.undoLabelId === 'string' ? { undoLabelId: search.undoLabelId } : {}),
    ...(typeof search.undoSubjectId === 'string' ? { undoSubjectId: search.undoSubjectId } : {}),
    ...(typeof search.undoAssignmentId === 'string' ? { undoAssignmentId: search.undoAssignmentId } : {}),
    undoRevision: labelUndoRevisionParam(search.undoRevision),
  }),
  // The router merges what the address says over what validation returns, so a value the validator dropped is still
  // there; reading through the validator again keeps only the documented values.
  // Columns, layout and size are display state; native reads and keysets depend only on the source below.
  loaderDeps: ({ search }) => {
    const selection = validateShelfSearch(search);
    const { state, page, cursor, label, orderBy, direction, type } = selection;
    const undoRevision = labelUndoRevisionParam(search.undoRevision);
    const assets = search.assets === 1;
    const addressIssues = shelfAddressIssues(search);
    if (assets) {
      if (label) addressIssues.push('label');
      if (state) addressIssues.push('state');
      if (cursor) addressIssues.push('cursor');
    }
    return {
      assets,
      addressIssues,
      ...shelfTitleFilter(selection),
      state,
      type,
      cursor,
      page,
      label,
      orderBy,
      direction,
      undoLabelId: typeof search.undoLabelId === 'string' ? search.undoLabelId : undefined,
      undoSubjectId: typeof search.undoSubjectId === 'string' ? search.undoSubjectId : undefined,
      undoAssignmentId: typeof search.undoAssignmentId === 'string' ? search.undoAssignmentId : undefined,
      undoRevision: undoRevision === undefined ? undefined : Number(undoRevision),
      labelResult: typeof search.labelResult === 'string' ? search.labelResult : undefined,
      undoKey: typeof search.undoKey === 'string' ? search.undoKey : undefined,
    };
  },
  loader: async ({ context, deps, abortController }) =>
    loadPrivatePage(context.sessionAccess, async () => {
      if (deps.addressIssues.length) return { addressRecovery: deps.addressIssues };
      if (deps.assets) return { assetShelf: true as const };
      if (deps.label) {
        const [page, shelfSnapshot] = await Promise.all([
          readLabelShelf({
            data: {
              labelId: deps.label,
              cursor: deps.cursor,
              undoLabelId: deps.undoLabelId,
              undoSubjectId: deps.undoSubjectId,
              undoAssignmentId: deps.undoAssignmentId,
              undoRevision: deps.undoRevision,
              undoKey: deps.undoKey,
              labelResult: deps.labelResult,
            },
          }),
          readCurrentShelfPreferences() as Promise<ShelfPreferenceSnapshot>,
        ]);
        if ('sessionUnavailable' in page && page.sessionUnavailable) throw new SessionUnavailableError();
        return { ...page, shelfSnapshot };
      }
      const requested = {
        ...shelfTitleFilter(deps),
        ...(deps.state ? { state: deps.state } : {}),
        ...(deps.type ? { type: deps.type } : {}),
        ...(deps.page ? { page: deps.page } : {}),
        ...(deps.cursor ? { cursor: deps.cursor } : {}),
        ...(deps.orderBy ? { orderBy: deps.orderBy } : {}),
        ...(deps.direction ? { direction: deps.direction } : {}),
      };
      return readTrackedShelf({ data: requested, signal: abortController.signal });
    }),
  head: ({ match, loaderData }) =>
    pageHead(
      {
        title:
          loaderData && 'assetShelf' in loaderData
            ? m.library_asset_library()
            : loaderData && 'label' in loaderData
              ? loaderData.label.name
              : m.library_heading(),
        robots: 'noindex, nofollow',
      },
      pageHeadContext(match.pathname),
    ),
  component: LibraryRoute,
});

function LibraryRoute() {
  const rawSearch = Route.useSearch();
  const data = Route.useLoaderData();
  if ('assetShelf' in data) return <AssetLibrary locale={getLocale()} type={rawSearch.type} />;
  return (
    <LibraryPresentationBoundary data={data} rawSearch={rawSearch} locale={getLocale()} readLabel={readLabelShelf} />
  );
}
