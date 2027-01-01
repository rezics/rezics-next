import { readDraftWindow } from '../threads/own-drafts/inventory';
import { DraftPreparation } from '../threads/own-drafts/preparation';
import { resumableDrafts } from './creator-drafts';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, type ParsedLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { accountDraftDocument } from './account-port';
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
  hostedBookInput,
  hostedBookSources,
  ManuscriptBookTools,
  ManuscriptCreateBook,
  type StudioInput,
  type StudioResult,
  type StudioSelection,
  type HostedOwnedBook,
  type HostedStudioBinding,
} from './index';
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
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { historicalReaderSource, type HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { manuscriptCopy } from './manuscript-editor-copy';
import type { OpeningObservation } from './manuscript-editor';
import { ManuscriptOutlineEditor } from './manuscript-workspace';
import { manuscriptNative } from './manuscript-actions';
import { ManuscriptEraseReview } from './manuscript-erase-review';
import { hostedOutlineWindowNative } from './hosted-actions';
import { hostedReleaseTransport } from './hosted-release-preparation-actions';
import { hostedReleaseActivationTransport } from './hosted-release-activation-actions';
import { HostedBookImportEntry, HostedBookImportLink } from './hosted-import-entry';
import { sameHostedViewer } from './hosted-contract';
import { hostedBookAnchor, hostedOwnerBookHref } from './hosted-inventory';
import { HostedWithdrawalEntry } from './hosted-withdrawal-entry';
import { StudioMessage, StudioPreparing } from './visit-state';
import type { StudioSearch } from './visit-search';

const GameSandbox = lazy(() => import('./game-sandbox'));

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

  if (search.eraseDocument !== undefined || search.eraseRevision !== undefined) {
    const { catalogueId, ownerAccount, ownerEpoch, eraseDocument, eraseRevision } = search;
    if (!source) return <StudioPreparing />;
    if (
      !owner ||
      !eraseDocument ||
      !eraseRevision ||
      owner.item.catalogueId !== catalogueId ||
      owner.item.threadId !== null ||
      (eraseDocument === catalogueId && owner.item.documentRevisionId !== eraseRevision)
    ) {
      return (
        <StudioCanvas>
          <StudioMessage message={m.studio_document_operation_unavailable({}, { locale })} />
        </StudioCanvas>
      );
    }
    const sameAuthor =
      ownerAccount !== undefined &&
      ownerEpoch !== undefined &&
      accountId === ownerAccount &&
      sameHostedViewer(owner.viewer, { accountId: ownerAccount, authnEpoch: Number(ownerEpoch) });
    return (
      <StudioCanvas>
        {sameAuthor && csrfToken ? (
          <ManuscriptEraseReview
            owner={owner}
            documentId={eraseDocument}
            revisionId={eraseRevision}
            source={source}
            csrfToken={csrfToken}
            locale={locale}
          />
        ) : (
          <StudioMessage message={m.studio_books_ended({}, { locale })} />
        )}
      </StudioCanvas>
    );
  }

  if (owner) {
    return (
      <BookStudioEntry
        booksCursor={search.cursor ?? null}
        documentId={search.manuscript}
        chapter={search.chapter}
        outlineRevision={search.outlineRevision}
        append={search.append === '1'}
        points={search.points}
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
  if (search.section === 'game') {
    if (!accountId) return <StudioMessage message={m.studio_authorization_changed({}, { locale })} />;
    return (
      <CreatorCenter section="game">
        <Suspense fallback={<p role="status">{m.studio_workspace_loading({}, { locale })}</p>}>
          <GameSandbox accountId={accountId} locale={locale} />
        </Suspense>
      </CreatorCenter>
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
  if (section === 'editor' || section === 'create') return <StudioCanvas discussion>{account}</StudioCanvas>;
  return (
    <CreatorCenter section={section} creatingBook={search.books === 'new'}>
      {section !== 'drafts' ? (
        <StudioBooksVisit
          startCreating={search.books === 'new'}
          source={source}
          accountId={accountId}
          cursor={search.cursor ?? null}
          locale={locale}
          section={section}
          csrfToken={csrfToken}
        />
      ) : null}
      {account}
    </CreatorCenter>
  );
}

function StudioCanvas({
  children,
  returnBook,
  manuscript,
  discussion,
}: {
  discussion?: boolean;
  manuscript?: 'book' | 'chapter';
  children: React.ReactNode;
  returnBook?: { catalogueId: string; cursor: string | null };
}) {
  const linkClass = 'inline-flex min-h-11 items-center hover:underline';
  const navigation = !manuscript && (
    <nav
      className="flex flex-wrap items-center gap-x-5 text-sm text-muted-foreground"
      aria-label={m.studio_account_sections()}
    >
      <Link preload={false} activeOptions={{ exact: true }} className={linkClass} to="/studio" search={{}}>
        {m.rw_studio_overview()}
      </Link>
      <Link
        className={linkClass}
        to="/studio"
        search={{ books: '1', ...(returnBook?.cursor ? { cursor: returnBook.cursor } : {}) }}
        hash={returnBook ? hostedBookAnchor(returnBook.catalogueId) : ''}
        preload={false}
        hashScrollIntoView={false}
      >
        {m.rw_studio_works()}
      </Link>
      {discussion && (
        <Link preload={false} activeOptions={{ exact: true }} className={linkClass} to="/studio" search={{ section: 'drafts' }}>
          {m.nav_drafts()}
        </Link>
      )}
    </nav>
  );
  return (
    <div
      className={
        manuscript === 'chapter'
          ? 'studio-chapter-canvas mx-auto w-full max-w-3xl px-1 pb-6 sm:px-4'
          : 'mx-auto w-full max-w-screen-2xl px-1 pb-6 sm:px-4'
      }
    >
      {navigation}
      {children}
    </div>
  );
}

function StudioBooksVisit({
  startCreating,
  section,
  csrfToken,
  source,
  accountId,
  cursor,
  locale,
}: {
  startCreating: boolean;
  section: Exclude<StudioSection, 'drafts'>;
  csrfToken: string | null;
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
    <HostedBookInventory
      startCreating={startCreating}
      visit={visit}
      createBook={(viewer) =>
        csrfToken ? (
          <ManuscriptCreateBook
            startCreating={startCreating}
            viewer={viewer}
            source={visit.source}
            csrfToken={csrfToken}
            locale={locale}
          />
        ) : null
      }
      locale={locale}
      section={section}
      historyNative={hostedBookNative}
    />
  ) : (
    <p role="status">{m.studio_books_loading()}</p>
  );
}

type AccountWorkspaceState =
  | {
      state: 'listed';
      page: OwnDraftPageData;
      cursor: string | null;
      current: () => boolean;
      refresh: (signal: AbortSignal) => void;
    }
  | { state: 'loading'; cursor: string | null }
  | { state: 'failed'; cursor: string | null; epoch: number | null; message: string }
  | {
      state: 'ready';
      workspace: Parameters<typeof StudioWorkspace>[0];
      resumeIssue: string | null;
    };

type StudioAccountProps = {
  mode: 'overview' | 'drafts' | 'create' | 'editor';
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
  cursor: string | null;
  draftCursor: string | null;
  resumePostId: string | null;
};

function StudioAccountVisit(props: StudioAccountProps) {
  // A cached document returns at the same URL, but pagehide closed its reader permanently.
  const [restoration, setRestoration] = useState(0);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setRestoration((previous) => previous + 1);
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  const localWritingReader = useMemo(() => ownDraftBrowserWritingReader(() => window.localStorage), []);
  const visit = useOwnDraftVisit(ownDraftNativeReader, localWritingReader, ownDraftNativeCommandTransport, {
    scope: `studio-account-drafts:${restoration}`,
    source: 'content',
    address: '/studio',
  });
  return <StudioAccountWorkspace key={visit.identity.callerEpoch} {...props} visit={visit} />;
}

function StudioAccountWorkspace({
  visit,
  mode,
  source,
  accountId,
  csrfToken,
  locale,
  cursor,
  draftCursor,
  resumePostId,
}: StudioAccountProps & { visit: ReturnType<typeof useOwnDraftVisit> }) {
  const router = useRouter();
  const entry = JSON.stringify([mode, draftCursor, cursor, resumePostId, accountId, locale]);
  const [retry, setRetry] = useState<{ entry: string; cursor: string | null; epoch: number | null } | null>(null);
  const requestedCursor = retry?.entry === entry ? retry.cursor : (draftCursor ?? cursor);
  const authnEpoch = retry?.entry === entry ? retry.epoch : visit.identity.authnEpoch;
  const attempt = retry?.entry === entry ? 1 : 0;
  const [loaded, setLoaded] = useState<AccountWorkspaceState | null>(null);
  useEffect(() => {
    if (!source || !accountId || !visit.active || visit.identity.accountId !== accountId) {
      setLoaded(null);
      return;
    }
    const controller = new AbortController();
    const origin = source.read();
    const sameSource = () => {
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
    const isCurrent = () => sameSource() && visit.current();
    setLoaded({ state: 'loading', cursor: requestedCursor });
    void (async () => {
      const listed = mode === 'overview' || mode === 'drafts';
      const load = async (
        start: string | null,
        expected: number | null,
        signal: AbortSignal,
      ): Promise<OwnDraftPageData | undefined> => {
        const current = () => !signal.aborted && isCurrent();
        const { result, cursor, epoch } = await readDraftWindow({
          reader: visit.reader,
          accountId,
          authnEpoch: expected,
          cursor: start,
          signal,
          current,
          accepts: (page) => resumableDrafts(page).length > 0,
          limit: listed ? 4 : 1,
        });
        if (!current()) return;
        if (typeof result === 'string') {
          const message =
            result === 'denied' ? m.own_drafts_denied({}, { locale }) : m.rw_studio_drafts_unavailable({}, { locale });
          setLoaded({ state: 'failed', cursor, epoch, message });
          return;
        }
        if (listed) {
          setLoaded({
            state: 'listed',
            page: result.page,
            cursor,
            current: isCurrent,
            refresh: (signal) => {
              void load(cursor, epoch, signal).catch(() => {
                if (!signal.aborted && isCurrent())
                  setLoaded({
                    state: 'failed',
                    cursor,
                    epoch,
                    message: m.rw_studio_drafts_unavailable({}, { locale }),
                  });
              });
            },
          });
          return;
        }
        return result.page;
      };
      const page = await load(requestedCursor, authnEpoch, controller.signal);
      if (!page || !isCurrent()) return;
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
      const documents = page.drafts.map((entry) => accountDraftDocument(entry, accountId, locale));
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
        ...(requestedCursor === null ? {} : { documentCursor: requestedCursor }),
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
          articlePresentation: port.articlePresentation,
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
        resumeIssue,
      });
    })().catch(() => {
      if (isCurrent())
        setLoaded({
          state: 'failed',
          cursor: requestedCursor,
          epoch: authnEpoch,
          message: m.rw_studio_drafts_unavailable({}, { locale }),
        });
    });
    return () => controller.abort();
  }, [
    accountId,
    retry,
    authnEpoch,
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
      <CreatorDrafts
        page={loaded.page}
        cursor={loaded.cursor}
        canCreate={Boolean(visit.commands?.create)}
        overview={mode === 'overview'}
        preparation={
          loaded.page.state === 'preparing' ? (
            <DraftPreparation locale={locale} receipt={loaded} refresh={loaded.refresh} />
          ) : null
        }
      />
    );
  }
  if (loaded.state === 'failed')
    return (
      <section aria-labelledby="studio-drafts-heading" className="studio-stack">
        <h2 id="studio-drafts-heading" className="text-lg font-semibold">
          {m.rw_studio_discussion_drafts({}, { locale })}
        </h2>
        <p role="alert">{loaded.message}</p>
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          onClick={() => setRetry({ entry, cursor: loaded.cursor, epoch: loaded.epoch })}
        >
          {m.rw_studio_retry_drafts({}, { locale })}
        </Button>
      </section>
    );
  return (
    <>
      {loaded.resumeIssue ? <p role="alert">{loaded.resumeIssue}</p> : null}
      <StudioWorkspace {...loaded.workspace} startCreating={mode === 'create'} />
    </>
  );
}

function BookStudioEntry({
  booksCursor = null,
  append,
  points,
  prepare,
  importing,
  stageId,
  ...props
}: Parameters<typeof BookStudioVisit>[0] & {
  append: boolean;
  points: StudioSearch['points'];
  prepare: boolean;
  importing: boolean;
  stageId: string | null;
}) {
  if (importing) return <HostedBookImportEntry {...props} />;
  if (points) return <HostedDraftPointEntry {...props} startPublication={points === 'publish'} />;
  if (prepare || append) {
    const { owner, locale } = props;
    return (
      <>
        {owner.item.threadId === null && owner.viewer.accountId === props.accountId ? (
          <div className="mx-auto w-full max-w-4xl px-4 pt-4">
            <a
              className="studio-skip min-h-10"
              href={localizeHref(hostedOwnerBookHref(owner.item, owner.viewer), { locale })}
            >
              {m.studio_workspace_book_title({}, { locale })}
            </a>
          </div>
        ) : null}
        {prepare ? <BookPreparationRoute {...props} stageId={stageId} /> : <HostedRootAppendEntry {...props} />}
      </>
    );
  }
  if (!props.source) return <StudioPreparing />;
  const { item, viewer } = props.owner;
  return (
    <BookStudioVisit
      key={JSON.stringify([item.catalogueId, item.threadId, viewer.accountId, viewer.authnEpoch, props.source.id])}
      booksCursor={booksCursor}
      {...props}
    />
  );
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

function BookPublicationTools({
  owner,
  locale,
  bounded = false,
}: {
  owner: HostedOwnedBook;
  locale: Locale;
  bounded?: boolean;
}) {
  return (
    <nav className="studio-action-row">
      {bounded || owner.item.threadId === null ? (
        <a
          className="studio-toc-open"
          href={localizeHref(`${hostedOwnerBookHref(owner.item, owner.viewer)}&points=1`, { locale })}
        >
          {m.studio_draft_point_entry({}, { locale })}
        </a>
      ) : null}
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
  booksCursor = null,
  chapter,
  documentId,
  outlineRevision,
  owner: admission,
  source,
  accountId,
  csrfToken,
  locale,
}: {
  booksCursor?: string | null;
  chapter?: string | undefined;
  documentId?: string | undefined;
  outlineRevision?: string | undefined;
  owner: HostedOwnedBook;
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
}) {
  const chapterTask = chapter === 'new' || chapter === 'drafts' ? chapter : undefined;
  const writingTask = Boolean(chapter || documentId);
  const [origin] = useState(() => source?.read());
  const [attempt, setAttempt] = useState(0);
  const [visit, setVisit] = useState<{ owner: HostedOwnedBook; current: () => boolean }>();
  const [observation, setObservation] = useState<OpeningObservation>();
  const [outdatedOutline, setOutdatedOutline] = useState<HostedOwnedBook>();
  const [result, setResult] = useState<StudioResult<Parameters<typeof StudioWorkspace>[0]> | null>(null);
  useEffect(() => {
    setResult(null);
    if (!source || !origin || !accountId || admission.viewer.accountId !== accountId) {
      setResult(hostedFailure('denied', m.studio_books_ended({}, { locale })));
      return;
    }
    const controller = new AbortController();
    const unsubscribe = source.subscribe(() => {
      if (isCurrent()) return;
      controller.abort();
      setResult(hostedFailure('denied', m.studio_books_ended({}, { locale })));
    });
    let binding: HostedStudioBinding | null = null;
    let picker: HostedDraftPicker | null = null;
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
    if (!isCurrent()) {
      unsubscribe();
      setResult(hostedFailure('denied', m.studio_books_ended({}, { locale })));
      return;
    }
    let owner = admission;
    const run = async () => {
      if (attempt > 0) {
        // Refresh the heads without transferring an open draft to another book or viewer.
        const fresh = await hostedBookNative.readOwn(
          accountId,
          admission.item.catalogueId,
          controller.signal,
          admission.viewer,
        );
        if (!isCurrent()) return;
        if (!fresh.ok) {
          setResult(fresh);
          return;
        }
        if (
          !sameHostedViewer(fresh.value.viewer, admission.viewer) ||
          fresh.value.item.catalogueId !== admission.item.catalogueId ||
          fresh.value.item.threadId !== admission.item.threadId
        ) {
          setResult(hostedFailure('denied', m.studio_books_ended({}, { locale })));
          return;
        }
        owner = fresh.value;
      }
      // Direct writing also works when the full outline is too large to load.
      if (writingTask) {
        setVisit({ owner, current: isCurrent });
        return;
      }
      const book = owner.item;
      const { admitsPost, resolveTarget } = hostedBookSources(
        owner,
        manuscriptNative,
        () => binding?.book.chapterTargets() ?? [],
        () => picker,
        isCurrent,
        locale,
      );
      const documents = createPostDocumentPort({
        projectId: book.catalogueId,
        accountId,
        locale,
        source,
        csrfToken,
        isCurrent,
        admitsPost,
      });
      const input = await hostedBookInput(
        book,
        JSON.stringify([accountId, owner.viewer.authnEpoch, origin.generation, book.catalogueId]),
        documents,
        locale,
        controller.signal,
      );
      if (!isCurrent()) return;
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
      setVisit({ owner, current: isCurrent });
      if (!bound.ok) {
        setResult(bound);
        return;
      }
      binding = bound.value;
      picker = new HostedDraftPicker({
        viewer: binding.viewer,
        source,
        reader: ownDraftNativeReader,
        locale,
        isCurrent,
        readDocument: (postId, signal) => documents.open({ projectId: book.catalogueId, postId }, signal),
      });
      setResult({
        ok: true,
        value: { ...binding.workspace, draftPicker: picker, deviceDraftViewer: owner.viewer },
      });
    };
    void run().catch(() => {
      if (!isCurrent()) return;
      setVisit({ owner, current: isCurrent });
      setResult(hostedFailure('unavailable', m.studio_workspace_open_failed({}, { locale })));
    });
    return () => {
      unsubscribe();
      controller.abort();
      picker?.dispose();
    };
  }, [admission, attempt, origin, source, accountId, csrfToken, locale, writingTask]);

  const error = result && !result.ok ? result.error : null;
  const retryable = error?.kind === 'stale' || error?.kind === 'unavailable';
  if (error && !retryable) {
    return (
      <StudioMessage message={error.message}>
        <a className="studio-skip min-h-10" href={localizeHref('/studio?books=1', { locale })}>
          {m.studio_books_reopen({}, { locale })}
        </a>
      </StudioMessage>
    );
  }
  if (!visit) return <StudioPreparing />;
  const { owner: opened } = visit;
  const refreshPublication =
    opened.item.threadId === null &&
    observation?.owner === opened &&
    (!observation.summary || observation.summary.publishedRevisionId !== opened.item.publishedRevisionId);
  const reopenPublication = refreshPublication || outdatedOutline === opened;
  const recovery = (
    <>
      <Button className="ui-control" type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
        {m.studio_books_retry({}, { locale })}
      </Button>
      {!refreshPublication && error?.kind === 'unavailable' ? (
        <BookPublicationTools owner={opened} locale={locale} bounded />
      ) : null}
    </>
  );
  const original = opened.item.threadId === null && opened.viewer.accountId === accountId;
  const continuation = booksCursor ? `&${new URLSearchParams({ cursor: booksCursor })}` : '';
  const bookHref = localizeHref(hostedOwnerBookHref(opened.item, opened.viewer) + continuation, { locale });
  const returnBook = { catalogueId: opened.item.catalogueId, cursor: booksCursor };
  const manuscript = original && source && csrfToken ? { owner: opened, source, csrfToken, locale } : null;
  if ((chapter || documentId) && !manuscript) {
    return (
      <StudioMessage message={m.studio_document_operation_unavailable({}, { locale })}>
        <a className="studio-skip" href={bookHref}>
          {manuscriptCopy[locale].openBook}
        </a>
      </StudioMessage>
    );
  }
  if (manuscript && writingTask) {
    return (
      <StudioCanvas manuscript="chapter">
        {chapter && outlineRevision ? (
          <ManuscriptOutlineEditor
            {...manuscript}
            bookHref={bookHref}
            occurrenceId={chapter}
            expectedDocument={documentId}
            revision={outlineRevision}
            current={visit.current}
          />
        ) : (
          <ManuscriptBookTools {...manuscript} bookHref={bookHref} initial={chapterTask} documentId={documentId} />
        )}
      </StudioCanvas>
    );
  }
  return (
    <StudioCanvas returnBook={returnBook} {...(manuscript && result?.ok ? { manuscript: 'book' } : {})}>
      {manuscript && !outlineRevision ? (
        <ManuscriptBookTools
          {...manuscript}
          bookHref={bookHref}
          observation={observation}
          onOpening={setObservation}
          onPlaced={setOutdatedOutline}
        />
      ) : null}
      {!result ? (
        <StudioPreparing />
      ) : result.ok ? (
        <StudioWorkspace
          {...result.value}
          {...(manuscript ? { manuscriptHref: bookHref } : {})}
          refreshPublication={reopenPublication}
          publicationTools={
            reopenPublication ? (
              !refreshPublication || observation?.summary ? (
                <a className="studio-skip" href={bookHref}>
                  {manuscriptCopy[locale].reopen}
                </a>
              ) : null
            ) : (
              <BookPublicationTools owner={opened} locale={locale} />
            )
          }
        />
      ) : (
        <StudioMessage message={result.error.message}>
          {!refreshPublication &&
          result.error.kind === 'unavailable' &&
          source &&
          csrfToken &&
          opened.viewer.accountId === accountId ? (
            <HostedWithdrawalEntry
              owner={opened}
              bookHref={bookHref}
              source={source}
              csrfToken={csrfToken}
              locale={locale}
            >
              {recovery}
            </HostedWithdrawalEntry>
          ) : (
            recovery
          )}
        </StudioMessage>
      )}
    </StudioCanvas>
  );
}
