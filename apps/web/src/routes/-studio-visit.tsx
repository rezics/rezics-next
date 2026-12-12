import { useEffect, useMemo, useState } from 'react';
import { Link, type ParsedLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  CreatorCenter,
  CreatorDrafts,
  type StudioSection,
  createPostDocumentPort,
  createStudioAccountPort,
  hostedFailure,
  HostedBookInventory,
  HostedRootAppendEntry,
  HostedDraftPointEntry,
  HostedReleasePreparationEntry,
  releaseCopy,
  HostedInventoryVisit,
  HostedDraftPicker,
  hostedBookNative,
  openHostedStudio,
  StudioWorkspace,
  type ExactDocument,
  type StudioDocument,
  type StudioInput,
  type StudioResult,
  type StudioSelection,
  type HostedOwnedBook,
  type HostedStudioInput,
  type HostedStudioBinding,
  type HostedTarget,
} from '../studio';
import {
  type OwnDraftPageData,
  ownDraftBrowserWritingReader,
  ownDraftNativeCommandTransport,
  ownDraftNativeReader,
  useOwnDraftVisit,
} from '../threads';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref, type Locale } from '../paraglide/runtime.js';
import { historicalReaderSource, type HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { hostedOutlineWindowNative } from '../studio/hosted-actions';
import { hostedReleaseTransport } from '../studio/hosted-release-preparation-actions';
import { hostedReleaseActivationTransport } from '../studio/hosted-release-activation-actions';
import { HostedBookImportEntry, HostedBookImportLink } from '../studio/hosted-import-entry';
import { hostedOwnerBookHref } from '../studio/hosted-inventory';
import { StudioMessage, StudioPreparing } from './-studio-state';
import type { StudioSearch } from './studio';

export default function StudioVisit({
  search,
  owner,
  accountId,
  csrfToken,
  locale,
}: {
  search: StudioSearch;
  owner: HostedOwnedBook | undefined;
  accountId: string | null;
  csrfToken: string | null;
  locale: Locale;
}) {
  const queryClient = useQueryClient();
  const [source, setSource] = useState<HistoricalReaderSource | null>(null);
  useEffect(() => {
    setSource(historicalReaderSource(queryClient));
  }, [queryClient, accountId]);

  if (owner) {
    return (
      <BookStudioEntry
        append={search.append === '1'}
        points={search.points === '1'}
        prepare={search.prepare === '1'}
        importing={search.import === '1'}
        stageId={search.stageId ?? null}
        owner={owner}
        source={source}
        accountId={accountId}
        csrfToken={csrfToken}
        locale={locale}
      />
    );
  }
  const section = search.books
    ? 'works'
    : (search.section ?? (search.postId || search.cursor || search.draftCursor ? 'editor' : 'overview'));
  const account =
    section === 'works' || section === 'history' ? null : (
      <StudioAccountVisit
        source={source}
        accountId={accountId}
        csrfToken={csrfToken}
        locale={locale}
        cursor={search.cursor ?? null}
        draftCursor={search.draftCursor ?? null}
        resumePostId={search.postId ?? null}
        mode={section}
      />
    );
  if (section === 'editor' || section === 'create') return <StudioCanvas>{account}</StudioCanvas>;
  return (
    <CreatorCenter section={section}>
      {account}
      {section !== 'drafts' ? (
        <StudioBooksVisit
          source={source}
          accountId={accountId}
          cursor={search.cursor ?? null}
          locale={locale}
          section={section}
        />
      ) : null}
    </CreatorCenter>
  );
}

function StudioCanvas({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-screen-2xl px-4 py-6">
      <nav className="mb-3 flex flex-wrap items-center gap-x-5" aria-label={m.studio_account_sections()}>
        <Link className="studio-skip min-h-10" to="/studio" search={{}}>
          {m.rw_studio_overview()}
        </Link>
        <Link className="studio-skip min-h-10" to="/studio" search={{ books: '1' }}>
          {m.studio_account_open_books()}
        </Link>
      </nav>
      {children}
    </div>
  );
}

function StudioBooksVisit({
  section,
  source,
  accountId,
  cursor,
  locale,
}: {
  section: Exclude<StudioSection, 'drafts'>;
  source: HistoricalReaderSource | null;
  accountId: string | null;
  cursor: string | null;
  locale: Locale;
}) {
  const [visit, setVisit] = useState<HostedInventoryVisit | null>(null);
  useEffect(() => {
    if (!source || !accountId) {
      setVisit(null);
      return;
    }
    const next = new HostedInventoryVisit(hostedBookNative, source, accountId, cursor);
    setVisit(next);
    void next.load();
    return next.dispose;
  }, [source, accountId, cursor]);
  return visit ? (
    <HostedBookInventory visit={visit} locale={locale} section={section} historyNative={hostedBookNative} />
  ) : (
    <p role="status">{m.studio_books_loading()}</p>
  );
}

type AccountWorkspaceState =
  | { state: 'listed'; page: OwnDraftPageData; current: () => boolean }
  | { state: 'loading'; cursor: string | null }
  | { state: 'failed'; cursor: string | null; message: string }
  | {
      state: 'ready';
      workspace: Parameters<typeof StudioWorkspace>[0];
      preparing: boolean;
      resumeIssue: string | null;
    };

function StudioAccountVisit({
  mode,
  source,
  accountId,
  csrfToken,
  locale,
  cursor,
  draftCursor,
  resumePostId,
}: {
  mode: 'overview' | 'drafts' | 'create' | 'editor';
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
  cursor: string | null;
  draftCursor: string | null;
  resumePostId: string | null;
}) {
  const router = useRouter();
  const localWritingReader = useMemo(() => ownDraftBrowserWritingReader(() => window.localStorage), []);
  const visit = useOwnDraftVisit(ownDraftNativeReader, localWritingReader, ownDraftNativeCommandTransport, {
    scope: 'studio-account-drafts',
    source: 'content',
    address: '/studio',
  });
  const requestedCursor = draftCursor ?? cursor;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<AccountWorkspaceState | null>(null);
  useEffect(() => {
    if (!source || !accountId || !visit.active || visit.identity.accountId !== accountId) {
      setLoaded(null);
      return;
    }
    const controller = new AbortController();
    const origin = source.read();
    const isCurrent = () => {
      const now = source.read();
      return (
        !controller.signal.aborted &&
        visit.current() &&
        now.healthy &&
        now.sourceId === origin.sourceId &&
        now.generation === origin.generation &&
        now.state === 'signed-in' &&
        now.subject === accountId
      );
    };
    setLoaded({ state: 'loading', cursor: requestedCursor });
    void (async () => {
      const page = await visit.reader.list(
        {
          accountId,
          ...(requestedCursor === null ? {} : { cursor: requestedCursor }),
        },
        controller.signal,
      );
      if (!isCurrent()) return;
      if (typeof page === 'string') {
        const message =
          page === 'denied' ? m.own_drafts_denied({}, { locale }) : m.rw_studio_drafts_unavailable({}, { locale });
        setLoaded({ state: 'failed', cursor: requestedCursor, message });
        return;
      }
      if (page.viewer.accountId !== accountId || page.drafts.length > 20) {
        setLoaded({
          state: 'failed',
          cursor: requestedCursor,
          message: m.rw_studio_drafts_unavailable({}, { locale }),
        });
        return;
      }
      if (mode === 'overview' || mode === 'drafts') {
        setLoaded({ state: 'listed', page, current: isCurrent });
        return;
      }
      const identity = { ...visit.identity, accountId, authnEpoch: page.viewer.authnEpoch };
      const port = createStudioAccountPort({
        identity,
        initialPage: page,
        reader: visit.reader,
        ...(visit.commands ? { commands: visit.commands } : {}),
        source,
        csrfToken,
        locale,
        isCurrent,
      });
      const documents: StudioDocument[] = page.drafts.map((entry) => ({
        postId: entry.id,
        title: entry.title ?? m.own_drafts_no_title({}, { locale }),
        revisionId: entry.revisionId,
        updatedAt: entry.savedAt,
        state: 'draft',
        openable: entry.kind === 'discussion' && entry.documentKind === 'opening',
      }));
      let initialSelection: StudioSelection | undefined;
      let resumeIssue: string | null = null;
      if (resumePostId) {
        const opened = await port.resume(resumePostId, controller.signal);
        if (opened.ok) initialSelection = opened.value;
        else resumeIssue = opened.error.message;
      }
      if (!isCurrent()) return;
      const input: StudioInput = {
        visitKey: JSON.stringify([
          accountId,
          page.viewer.authnEpoch,
          identity.callerEpoch,
          locale,
          requestedCursor,
          resumePostId,
        ]),
        projectId: accountId,
        title: m.own_drafts_title({}, { locale }),
        profile: { kind: 'articles', seriesTitle: null },
        documents: { items: documents, nextCursor: page.next },
        publications: { items: [], nextCursor: null },
        ...(initialSelection ? { initialSelection } : {}),
        canCreateDraft: Boolean(visit.commands?.create),
        nativeDrafts: true,
        canPublish: Boolean(visit.commands),
      };
      setLoaded({
        state: 'ready',
        workspace: {
          input,
          port,
          deviceDraftViewer: page.viewer,
          bookStart: {
            native: hostedBookNative,
            source,
            viewer: page.viewer,
            isCurrent,
            navigate: (href) => {
              void router.navigate({ href: localizeHref(href, { locale }) });
            },
          },
        },
        preparing: page.state === 'preparing',
        resumeIssue,
      });
    })().catch(() => {
      if (isCurrent())
        setLoaded({
          state: 'failed',
          cursor: requestedCursor,
          message: m.rw_studio_drafts_unavailable({}, { locale }),
        });
    });
    return () => controller.abort();
  }, [
    accountId,
    attempt,
    csrfToken,
    locale,
    mode,
    requestedCursor,
    resumePostId,
    router,
    source,
    visit.active,
    visit.commands,
    visit.current,
    visit.identity,
    visit.reader,
  ]);

  const waiting = !visit.active || !source || !accountId || !loaded || loaded.state === 'loading';
  useLoadingFeedback(waiting, attempt > 0 ? 'activity' : 'cover');
  if (waiting) {
    return (
      <div role="status" className="grid gap-3">
        <span className="sr-only">{m.own_drafts_loading()}</span>
        {attempt === 0 ? <Skeleton className="h-24 w-full" /> : null}
      </div>
    );
  }
  if (loaded.state === 'listed') {
    if (!loaded.current()) return <p role="alert">{m.studio_account_visit_closed()}</p>;
    return (
      <CreatorDrafts page={loaded.page} canCreate={Boolean(visit.commands?.create)} overview={mode === 'overview'} />
    );
  }
  if (loaded.state === 'failed')
    return (
      <section aria-labelledby="studio-drafts-heading" className="studio-stack">
        <h2 id="studio-drafts-heading" className="text-lg font-semibold">
          {m.own_drafts_title({}, { locale })}
        </h2>
        <p role="alert">{loaded.message}</p>
        <Button type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
          {m.rw_studio_retry_drafts({}, { locale })}
        </Button>
      </section>
    );
  return (
    <>
      {loaded.preparing ? <p role="status">{m.own_drafts_preparing({}, { locale })}</p> : null}
      {loaded.resumeIssue ? <p role="alert">{loaded.resumeIssue}</p> : null}
      <StudioWorkspace {...loaded.workspace} startCreating={mode === 'create'} />
    </>
  );
}

function StudioResultMessage({ result }: { result: StudioResult<unknown> | null }) {
  return result ? (
    <StudioMessage
      message={result.ok ? m.studio_workspace_open_failed({}, { locale: getLocale() }) : result.error.message}
    />
  ) : (
    <StudioPreparing />
  );
}

function documentRow(selection: StudioSelection, fallbackState: StudioDocument['state'] = 'draft'): StudioDocument {
  return {
    postId: selection.revision.exact.postId,
    title: selection.revision.title,
    revisionId: selection.revision.exact.revisionId,
    updatedAt: selection.revision.savedAt,
    state: selection.visibility ?? fallbackState,
  };
}

function BookStudioEntry({
  append,
  points,
  prepare,
  importing,
  stageId,
  ...props
}: Parameters<typeof BookStudioVisit>[0] & {
  append: boolean;
  points: boolean;
  prepare: boolean;
  importing: boolean;
  stageId: string | null;
}) {
  if (importing) return <HostedBookImportEntry {...props} />;
  if (prepare) return <BookPreparationRoute {...props} stageId={stageId} />;
  if (points) return <HostedDraftPointEntry {...props} />;
  if (append) return <HostedRootAppendEntry {...props} />;
  return <BookStudioVisit {...props} />;
}

function preparationEntryKey(location: ParsedLocation) {
  const url = new URL(location.publicHref, 'https://site.invalid');
  url.searchParams.delete('stageId');
  return JSON.stringify([location.state.__TSR_key, url.pathname, url.search, url.hash]);
}

function BookPreparationRoute(props: Parameters<typeof BookStudioVisit>[0] & { stageId: string | null }) {
  const history = useRouter().history;
  const entryKey = useRouterState({
    select: ({ location, resolvedLocation }) => {
      const key = preparationEntryKey(location);
      return resolvedLocation && preparationEntryKey(resolvedLocation) !== key ? null : key;
    },
  });
  if (entryKey === null) return <StudioPreparing />;
  return (
    <HostedReleasePreparationEntry
      key={entryKey}
      {...props}
      history={history}
      native={hostedReleaseTransport}
      selectionNative={hostedOutlineWindowNative}
      activation={hostedReleaseActivationTransport}
    />
  );
}

function BookPublicationTools({ owner, locale }: { owner: HostedOwnedBook; locale: Locale }) {
  return (
    <nav className="studio-action-row">
      <HostedBookImportLink owner={owner} locale={locale} />
      <a
        className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        href={localizeHref(`${hostedOwnerBookHref(owner.item, owner.viewer)}&prepare=1`, { locale: locale })}
      >
        {releaseCopy[locale].entry}
      </a>
    </nav>
  );
}

function BookStudioVisit({
  owner,
  source,
  accountId,
  csrfToken,
  locale,
}: {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
}) {
  const book = owner.item;
  const [workspace, setWorkspace] = useState<Parameters<typeof StudioWorkspace>[0] | null>(null);
  const [result, setResult] = useState<StudioResult<unknown> | null>(null);
  useEffect(() => {
    setWorkspace(null);
    setResult(null);
    if (!source || !accountId) return;
    if (owner.viewer.accountId !== accountId) {
      setResult(hostedFailure('denied', m.studio_books_ended({}, { locale })));
      return;
    }
    const controller = new AbortController();
    const origin = source.read();
    const unsubscribe = source.subscribe(() => {
      if (isCurrent()) return;
      controller.abort();
      setWorkspace(null);
      setResult(hostedFailure('denied', m.studio_books_ended({}, { locale })));
    });
    let binding: HostedStudioBinding | null = null;
    let picker: HostedDraftPicker | null = null;
    const attachedTarget = (postId: string) =>
      binding?.book.chapterTargets().find((target) => target.postId === postId);
    const isCurrent = () => {
      const now = source.read();
      return (
        !controller.signal.aborted &&
        now.healthy &&
        now.sourceId === origin.sourceId &&
        now.generation === origin.generation &&
        now.state === 'signed-in' &&
        now.subject === accountId
      );
    };
    const documents = createPostDocumentPort({
      projectId: book.catalogueId,
      accountId,
      locale,
      source,
      csrfToken,
      isCurrent,
      admitsPost: (postId) =>
        postId === book.catalogueId || Boolean(attachedTarget(postId)) || Boolean(picker?.admitsPost(postId)),
    });
    const resolveTarget = async (document: ExactDocument, signal: AbortSignal): Promise<StudioResult<HostedTarget>> => {
      if (signal.aborted || !isCurrent()) return hostedFailure('denied', m.studio_workspace_ended({}, { locale }));
      const threadId = document.postId === book.catalogueId ? book.threadId : attachedTarget(document.postId)?.threadId;
      const target = threadId ? { threadId, ...document } : picker?.target(document);
      return target
        ? { ok: true, value: target }
        : hostedFailure('unavailable', m.studio_workspace_open_saved({}, { locale }));
    };
    const run = async () => {
      let initialSelection: StudioSelection | undefined;
      const opened = await documents.open({ projectId: book.catalogueId, postId: book.catalogueId }, controller.signal);
      if (opened.ok) initialSelection = opened.value;
      else if (!isCurrent()) return;
      const document = initialSelection
        ? documentRow(initialSelection, book.postVisibility)
        : {
            postId: book.catalogueId,
            title: book.title ?? '',
            revisionId: book.postRevisionId,
            updatedAt: book.createdAt,
            state: book.postVisibility,
          };
      const input: HostedStudioInput = {
        visitKey: JSON.stringify([accountId, origin.generation, book.catalogueId]),
        projectId: book.catalogueId,
        title:
          initialSelection?.revision.title.trim() ||
          book.title?.trim() ||
          m.studio_workspace_book_title({}, { locale }),
        documents: { items: [document], nextCursor: null },
        publications: { items: [], nextCursor: null },
        ...(initialSelection ? { initialSelection } : {}),
        canCreateDraft: false,
      };
      const bound = await openHostedStudio(
        {
          catalogueId: book.catalogueId,
          accountId,
          input,
          documents: {
            ...documents,
            open: (request, signal) =>
              picker?.hasEntry(request.postId)
                ? picker.openDocument(request.postId, signal)
                : documents.open(request, signal),
          },
          resolveTarget,
          isCurrent,
          owner,
          ...(csrfToken ? { sourceConsent: { source, csrfToken } } : {}),
        },
        controller.signal,
      );
      if (!isCurrent()) return;
      setResult(bound);
      if (!bound.ok) return;
      binding = bound.value;
      picker = new HostedDraftPicker({
        viewer: binding.viewer,
        source,
        reader: ownDraftNativeReader,
        locale,
        isCurrent,
        readDocument: (postId, signal) => documents.open({ projectId: book.catalogueId, postId }, signal),
      });
      setWorkspace({ ...binding.workspace, draftPicker: picker, deviceDraftViewer: owner.viewer });
    };
    void run();
    return () => {
      unsubscribe();
      controller.abort();
      picker?.dispose();
    };
  }, [owner, book, source, accountId, csrfToken, locale]);
  if (workspace)
    return (
      <StudioCanvas>
        <StudioWorkspace {...workspace} publicationTools={<BookPublicationTools owner={owner} locale={locale} />} />
      </StudioCanvas>
    );
  if (!result || result.ok || result.error.kind !== 'unavailable') return <StudioResultMessage result={result} />;
  return (
    <>
      <StudioResultMessage result={result} />
      <section className="mx-auto w-full max-w-4xl px-4 pb-8">
        <a
          className="studio-toc-open"
          href={localizeHref(`${hostedOwnerBookHref(book, owner.viewer)}&points=1`, { locale })}
        >
          {m.studio_draft_point_entry({}, { locale })}
        </a>
        <BookPublicationTools owner={owner} locale={locale} />
      </section>
    </>
  );
}
