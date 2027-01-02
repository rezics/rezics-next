import { ResourceDetailsDialog } from '../resource-details';
import { ShareOpening } from './manuscript-opening-share';
import { ManuscriptExport } from './manuscript-export';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from 'react';
import { useRouter } from '@tanstack/react-router';
import { ShellPathLink } from '../shell/path-link';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import { Button } from '@rezics/ui/shadcn/button';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { BookOpen, Files, Plus } from 'lucide-react';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';
import { m } from '../paraglide/messages.js';
import { manuscriptBookLink } from './book-toc';
import { readDraftPointLocation } from './hosted-draft-point-location';
import { sameHostedTarget, type HostedOwnedBook } from './hosted-contract';
import type { EditableHostedChapter, HostedDraftPointVisit } from './hosted-draft-points';
import { readSourceHash } from './narrata-source-address';
import { hostedOutlineWindowNative, readHostedDraftLanguages } from './hosted-actions';
import { chapterDestinations } from './narrata-choice';
import { useManuscriptSubjectReturn } from './manuscript-subject-return';
import { ManuscriptEditor, ManuscriptEnded, type OpeningObservation } from './manuscript-editor';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptNavigation, OverviewLink } from './manuscript-navigation';
import { ManuscriptList, type ChapterReturn } from './manuscript-editor-history';
import { manuscriptReaderCurrent, type ManuscriptBinding, type ManuscriptSelection } from './manuscript-editor-visit';
import { initialVersionNavigation } from './version-navigation';
import { workbenchCopy } from './workbench-copy';
import './studio.css';

type BookProps = Omit<ManuscriptBinding, 'viewer'> & { owner: HostedOwnedBook };
type PointProps = BookProps & { chapter: EditableHostedChapter; outline: HostedDraftPointVisit; onBack: () => void };

export function ManuscriptCreateBook(props: ManuscriptBinding & { startCreating?: boolean }) {
  return <ManuscriptWorkspace {...props} />;
}

type BookEntry = {
  initial?: 'drafts' | 'new' | undefined;
  documentId?: string | undefined;
  bookHref?: string | undefined;
  observation?: OpeningObservation | undefined;
  onPlaced?: (owner: HostedOwnedBook) => void;
  onOpening?: (observation: OpeningObservation) => void;
};

export function ManuscriptBookTools({ owner, ...props }: BookProps & BookEntry) {
  if (owner.item.threadId !== null) return null;
  return <ManuscriptWorkspace {...props} viewer={owner.viewer} owner={owner} />;
}

/** Check the exact current pin before opening the working head. */
export function ManuscriptOutlineEditor({
  owner,
  occurrenceId,
  expectedDocument,
  revision,
  current,
  bookHref,
  ...binding
}: BookProps & {
  occurrenceId: string;
  expectedDocument?: string | undefined;
  revision: string;
  current: () => boolean;
  bookHref: string;
}) {
  const router = useRouter({ warn: false });
  const { catalogueId, threadId, headRevisionId } = owner.item;
  const { locale } = binding;
  // Read the initial focus hint once. A fragment change must never replace an in-progress editor.
  const [sourceJump] = useState(() => readSourceHash(router?.state.location.hash ?? '', occurrenceId));
  const [attempt, retry] = useState(0);
  const [resolved, setResolved] = useState<ManuscriptSelection | null | 'unavailable'>();
  const admitted = threadId === null && headRevisionId === revision;
  useEffect(() => {
    if (!admitted || !current()) return;
    const request = new AbortController();
    const { signal } = request;
    const data = { catalogueId, revisionId: revision, occurrenceId, expectedViewer: owner.viewer };
    async function resolve(): Promise<ManuscriptSelection | null | 'unavailable'> {
      const canonical = await readDraftPointLocation({ data, signal });
      if (!canonical || signal.aborted || !current()) return 'unavailable';
      if (canonical.occurrenceId !== occurrenceId) return null;
      const language = sourceJump?.language;
      const translation = !!language && language !== canonical.selectedLanguage;
      let row = canonical;
      if (translation) {
        const result = await readHostedDraftLanguages({ data: { ...data, query: { language }, locale }, signal });
        if (!result.ok) return result.error.kind === 'unavailable' ? 'unavailable' : null;
        if (!('occurrence' in result.value) || result.value.occurrence.selectedLanguage !== language) return null;
        row = result.value.occurrence;
      }
      const { target } = row;
      if (
        row.occurrenceId !== occurrenceId ||
        !('documentId' in target) ||
        target.catalogueId !== catalogueId ||
        target.documentId === catalogueId ||
        (expectedDocument && target.documentId !== expectedDocument)
      )
        return null;
      return {
        kind: 'chapter',
        catalogueId,
        documentId: target.documentId,
        placement: {
          occurrenceId,
          sourceJump,
          title: row.title,
          language: row.selectedLanguage,
          translation,
          target,
          revisionId: revision,
        },
      };
    }
    void resolve()
      .catch(() => 'unavailable' as const)
      .then((selection) => {
        if (!signal.aborted && current()) setResolved(selection);
      });
    return () => request.abort();
  }, [
    admitted,
    attempt,
    catalogueId,
    current,
    expectedDocument,
    locale,
    occurrenceId,
    owner.viewer,
    revision,
    sourceJump,
  ]);
  const selection = admitted ? resolved : null;
  if (!current()) return <ManuscriptEnded locale={binding.locale} />;
  if (selection === undefined) return <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>;
  if (!selection || selection === 'unavailable')
    return (
      <div className="studio-stack" role="alert">
        <p>
          {selection === 'unavailable'
            ? m.studio_document_operation_unavailable({}, { locale })
            : manuscriptCopy[locale].stale}
        </p>
        {selection === 'unavailable' && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setResolved(undefined);
              retry(attempt + 1);
            }}
          >
            {m.studio_books_retry({}, { locale })}
          </Button>
        )}
        {expectedDocument && (
          <ShellPathLink className="studio-skip" {...manuscriptBookLink(bookHref + '&manuscript=' + expectedDocument)}>
            {m.studio_release_edit_draft({}, { locale })}
          </ShellPathLink>
        )}
        <ShellPathLink className="studio-skip" {...manuscriptBookLink(bookHref)}>
          {manuscriptCopy[binding.locale].openBook}
        </ShellPathLink>
      </div>
    );
  return (
    <ManuscriptWorkspace
      {...binding}
      viewer={owner.viewer}
      owner={owner}
      bookHref={bookHref}
      point={{
        selection,
        current,
        back: () => {
          if (!router) window.location.assign(bookHref);
          else void router.navigate({ to: '/studio', search: manuscriptBookLink(bookHref).search });
        },
      }}
    />
  );
}

export function ManuscriptChapterEditor({ owner, chapter, outline, onBack, ...props }: PointProps) {
  const state = useSyncExternalStore(outline.subscribe, outline.snapshot, outline.snapshot);
  const target = chapter.item.target;
  const [returning, setReturning] = useState(false);
  const connected = useRef(false);
  useLayoutEffect(() => {
    connected.current = true;
    return () => {
      connected.current = false;
    };
  }, [outline, chapter]);
  const current = useCallback(() => {
    const observed = outline.chapterForEditor(chapter.item.occurrenceId);
    return Boolean(
      outline.isCurrent() &&
      observed &&
      observed.revisionId === chapter.revisionId &&
      observed.item.title === chapter.item.title &&
      sameHostedTarget(observed.item.target, target),
    );
  }, [chapter, outline, target]);
  const selection = useMemo<ManuscriptSelection | null>(
    () =>
      'documentId' in target &&
      target.catalogueId === owner.item.catalogueId &&
      target.documentId !== target.catalogueId
        ? {
            kind: 'chapter',
            catalogueId: target.catalogueId,
            documentId: target.documentId,
            placement: {
              occurrenceId: chapter.item.occurrenceId,
              title: chapter.item.title,
              language: chapter.item.selectedLanguage,
              revisionId: chapter.revisionId,
              target,
            },
          }
        : null,
    [chapter, owner.item.catalogueId, target],
  );
  if (returning) return <p role="status">{m.studio_draft_point_loading({}, { locale: props.locale })}</p>;
  if (
    owner.item.threadId !== null ||
    !selection ||
    state.kind !== 'active' ||
    state.outlineAddress.catalogueId !== owner.item.catalogueId ||
    !current()
  )
    return <ManuscriptEnded locale={props.locale} />;
  return (
    <ManuscriptWorkspace
      {...props}
      viewer={owner.viewer}
      owner={owner}
      point={{
        selection,
        current,
        back: async (refresh) => {
          if (!current()) return;
          if (refresh) {
            setReturning(true);
            await outline.refresh();
          }
          if (connected.current && outline.isCurrent()) onBack();
        },
      }}
    />
  );
}

type WorkspaceProps = ManuscriptBinding &
  BookEntry & {
    startCreating?: boolean;
    owner?: HostedOwnedBook;
    point?: {
      selection: ManuscriptSelection;
      current: () => boolean;
      back: (refresh: boolean) => void;
    };
  };

function ManuscriptWorkspace(props: WorkspaceProps) {
  const { owner, viewer, source, locale, point } = props;
  const workspace = useRef<HTMLElement>(null);
  const key = JSON.stringify([
    owner?.item.catalogueId,
    viewer.accountId,
    viewer.authnEpoch,
    source.id,
    locale,
    props.startCreating,
    props.initial,
    props.documentId,
    point?.selection,
  ]);
  return (
    <AuthoringDepartureBoundary
      key={key}
      sessionBound={false}
      navigationMessages={workbenchCopy[locale].departure}
      fallbackFocus={() => {
        const name = workspace.current
          ?.querySelector('[data-slot="manuscript-editor"]')
          ?.getAttribute('aria-labelledby');
        const title = name ? workspace.current?.ownerDocument.getElementById(name) : null;
        const menu = title?.querySelector('button');
        return menu?.getClientRects().length ? menu : (title ?? null);
      }}
    >
      <ManuscriptTools {...props} ref={workspace} />
    </AuthoringDepartureBoundary>
  );
}

/** Only open a private chapter list or a document when the author chooses that task. */
function ManuscriptTools({
  ref,
  startCreating,
  owner,
  point,
  initial: entry,
  documentId: requestedDocument,
  bookHref,
  observation,
  onOpening,
  onPlaced,
  ...props
}: WorkspaceProps & { ref: Ref<HTMLElement> }) {
  const router = useRouter({ warn: false });
  const [binding] = useState<ManuscriptBinding>(props);
  const { locale, source } = binding;
  const copy = manuscriptCopy[locale];
  const [current] = useState(() => manuscriptReaderCurrent(binding));
  const creation = useManuscriptSubjectReturn(binding.viewer.accountId, current);
  const [ended, setEnded] = useState(false);
  const denied = useCallback(() => setEnded(true), []);
  const directOpening = Boolean(requestedDocument && requestedDocument === owner?.item.catalogueId);
  const initial = requestedDocument ? 'drafts' : entry;
  const chaptersButton = useRef<HTMLButtonElement>(null);
  const [listing, setListing] = useState<{ returnTo?: ChapterReturn } | undefined>(initial ? {} : undefined);
  // Refresh chapter links independently of the editor's original selection, history and undo state.
  const placement = point?.selection.kind === 'chapter' ? point.selection.placement : undefined;
  const [navigation, setNavigation] = useState<string | null>(placement?.revisionId ?? null);
  const [chapterNumber, setChapterNumber] = useState<number>();
  const replaceNavigation = useCallback((revision: string | null) => {
    if (revision === null) setChapterNumber(undefined);
    setNavigation(revision);
  }, []);
  const [destinations] = useState(() =>
    placement && owner
      ? chapterDestinations({
          catalogueId: owner.item.catalogueId,
          revision: placement.revisionId,
          native: hostedOutlineWindowNative,
        })
      : undefined,
  );
  const [selection, setSelection] = useState<ManuscriptSelection | undefined>(() =>
    startCreating
      ? { kind: 'create' }
      : requestedDocument && owner
        ? directOpening
          ? { kind: 'opening', catalogueId: owner.item.catalogueId }
          : { kind: 'chapter', catalogueId: owner.item.catalogueId, documentId: requestedDocument }
        : initial === 'new' && owner
          ? { kind: 'chapter', catalogueId: owner.item.catalogueId }
          : undefined,
  );
  const start = useRef<HTMLButtonElement>(null);
  const opening = useRef<HTMLButtonElement>(null);
  // Closing an opening editor leaves independent chapter selections mounted.
  const summary =
    observation && observation.owner === owner
      ? observation.summary
      : owner?.item.threadId === null
        ? owner.item
        : null;
  const returning = useRef<ManuscriptSelection['kind'] | null>(null);
  const alive = useSyncExternalStore(source.subscribe, current, current);
  useLayoutEffect(() => {
    if (!selection && returning.current) {
      const trigger = returning.current === 'opening' ? opening : start;
      returning.current = null;
      trigger.current?.focus();
    }
  }, [selection]);
  if (!alive || ended || source !== props.source || binding.csrfToken !== props.csrfToken)
    return <ManuscriptEnded locale={locale} />;
  const active = point?.selection ?? selection;
  const found =
    active?.kind === 'chapter' && active.documentId === listing?.returnTo?.documentId
      ? listing?.returnTo?.find?.selection
      : undefined;
  const options = { locale };
  const chapters = owner && listing && (
    <ManuscriptList
      kind="chapters"
      standalone={Boolean(initial)}
      catalogueId={owner.item.catalogueId}
      binding={binding}
      current={current}
      denied={denied}
      returnTo={listing.returnTo}
      open={(row) => {
        if (!current()) return;
        setListing({ returnTo: row });
        setSelection({ kind: 'chapter', catalogueId: owner.item.catalogueId, documentId: row.documentId });
      }}
    />
  );
  return (
    <section
      ref={ref}
      className={!owner && !active ? 'studio-create-trigger' : 'studio-workspace studio-stack studio-manuscript'}
      aria-label={copy.manuscript}
    >
      {owner && bookHref && (initial || point) && (
        <ManuscriptNavigation
          bookHref={bookHref}
          catalogueId={owner.item.catalogueId}
          title={owner.item.title?.trim() || copy.opening}
          directDocument={Boolean(requestedDocument && active)}
          locale={locale}
          revision={navigation}
          destinations={destinations}
          placement={placement}
          viewer={binding.viewer}
          current={point?.current ?? current}
          onNumber={setChapterNumber}
        />
      )}
      {active ? (
        <ManuscriptEditor
          directCreation={Boolean(startCreating)}
          directOpening={directOpening}
          startNext={
            owner && entry === 'new'
              ? () => {
                  if (!current()) return;
                  setListing({});
                  setSelection({ kind: 'chapter', catalogueId: owner.item.catalogueId });
                }
              : undefined
          }
          binding={binding}
          owner={owner}
          selection={active}
          hit={found?.hit}
          citation={found && listing?.returnTo?.find?.citation}
          revisionPass={
            found?.results.review && active.kind === 'chapter' && !point
              ? {
                  page: found.results,
                  move: (pending, open) => {
                    if (!current()) return;
                    const hit = pending.hits[0];
                    const documentId = hit?.item.documentId ?? found.hit.item.documentId;
                    const revisionId = hit?.item.revisionId ?? found.hit.item.revisionId;
                    setListing({
                      returnTo: {
                        documentId,
                        revisionId,
                        navigation: initialVersionNavigation(),
                        find: {
                          query: pending.query,
                          citation: listing?.returnTo?.find?.citation,
                          pending,
                          ...(hit && { selection: { hit, results: pending } }),
                        },
                      },
                    });
                    if (!open || !hit) setSelection(undefined);
                    else if (documentId !== active.documentId)
                      setSelection({ kind: 'chapter', catalogueId: active.catalogueId, documentId });
                  },
                }
              : undefined
          }
          chapterNumber={chapterNumber}
          destinations={destinations}
          onNavigationChange={bookHref && placement ? replaceNavigation : undefined}
          creation={active.kind === 'opening' ? creation : undefined}
          fromChapterList={Boolean(!point && !directOpening && (initial || listing?.returnTo))}
          bookHref={bookHref}
          current={point?.current ?? current}
          onOpening={onOpening}
          onPlaced={onPlaced}
          offerChapterReview={
            owner?.item.threadId === null &&
            owner.item.publicationId !== null &&
            summary?.visibility === 'published' &&
            summary.publishedRevisionId === owner.item.publishedRevisionId
          }
          onBack={
            point?.back ??
            ((refresh: boolean, revisionId?: string, documentId?: string) => {
              if (!current()) return;
              if (directOpening && bookHref) {
                if (!router) window.location.assign(bookHref);
                else void router.navigate({ to: '/studio', search: manuscriptBookLink(bookHref).search });
                return;
              }
              if (startCreating && router) {
                void router.navigate({
                  to: '/studio',
                  search: { books: '1' },
                  hash: 'studio-new-book',
                  hashScrollIntoView: false,
                  replace: true,
                });
                return;
              }
              const row = listing?.returnTo;
              if (active.kind === 'chapter' && revisionId && documentId && row?.documentId !== documentId) {
                setListing({ returnTo: { documentId, revisionId, navigation: initialVersionNavigation() } });
              } else if (!row) returning.current = active.kind;
              // Chapter drafts are ordered by last update. A new head can precede the old page.
              else if (refresh || (revisionId && revisionId !== row.revisionId))
                setListing({
                  returnTo: {
                    documentId: row.documentId,
                    revisionId: revisionId ?? row.revisionId,
                    ...(row.find && { find: { query: row.find.query, citation: row.find.citation } }),
                    navigation: initialVersionNavigation(),
                  },
                });
              setSelection(undefined);
            })
          }
        />
      ) : owner ? (
        <>
          <ActionBar
            label={copy.manuscript}
            context={
              <div className="min-w-0">
                {initial && (
                  <WorkspaceSectionButton
                    label={summary?.title.trim() || copy.opening}
                    current={copy.chapters}
                    compact
                  />
                )}
                <h1 className={initial ? undefined : 'work-title'}>
                  {initial ? copy.chapters : summary?.title.trim() || copy.opening}
                </h1>
                {!initial && (
                  <p className="studio-help">
                    {!summary ? (
                      m.studio_document_stale({}, options)
                    ) : (
                      <>
                        {copy.opening} ·{' '}
                        {summary.visibility === 'published'
                          ? m.studio_books_published({}, options)
                          : m.studio_books_draft({}, options)}
                        {summary.openingChanged ? ' · ' + copy.pendingOpening : null}
                      </>
                    )}
                  </p>
                )}
              </div>
            }
            primary={
              <Button
                className="ui-control"
                type="button"
                ref={start}
                onClick={() => {
                  if (!initial) setListing(undefined);
                  setSelection({ kind: 'chapter', catalogueId: owner.item.catalogueId });
                }}
              >
                <Plus aria-hidden />
                {copy.newChapter}
              </Button>
            }
          >
            {bookHref && !initial && <OverviewLink bookHref={bookHref} locale={locale} />}
            {!initial ? (
              <>
                <ToolbarButton
                  label={copy.chapters}
                  icon={<Files />}
                  ref={chaptersButton}
                  aria-haspopup="dialog"
                  aria-expanded={Boolean(listing)}
                  onClick={() => setListing(listing ? undefined : {})}
                />
                <ToolbarButton
                  label={copy.opening}
                  icon={<BookOpen />}
                  ref={opening}
                  onClick={() => {
                    setListing(undefined);
                    setSelection({ kind: 'opening', catalogueId: owner.item.catalogueId });
                  }}
                />
                {summary?.visibility === 'published' && summary.publishedRevisionId ? (
                  <ShareOpening
                    catalogueId={owner.item.catalogueId}
                    openingRevisionId={summary.publishedRevisionId}
                    hasRelease={owner.item.publicationId !== null}
                    current={current}
                    locale={locale}
                  />
                ) : null}
              </>
            ) : null}
            <ManuscriptExport owner={owner} title={summary?.title} binding={binding} current={current} />
          </ActionBar>
          {initial ? (
            chapters
          ) : (
            <ResourceDetailsDialog
              label={copy.chapters}
              locale={locale}
              triggerRef={chaptersButton}
              open={!!listing}
              onOpenChange={(next) => {
                if (!next) setListing(undefined);
              }}
            >
              {chapters}
            </ResourceDetailsDialog>
          )}
        </>
      ) : (
        <Button
          id="studio-new-book"
          className="ui-control studio-new-book"
          type="button"
          ref={start}
          onClick={() => setSelection({ kind: 'create' })}
        >
          <Plus aria-hidden />
          {copy.newBook}
        </Button>
      )}
    </section>
  );
}
