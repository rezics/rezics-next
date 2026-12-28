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
import { bookTocRows, chapterNumbers, manuscriptBookLink } from './book-toc';
import type { BookStructure } from './contract';
import { sameHostedTarget, type HostedOwnedBook } from './hosted-contract';
import type { EditableHostedChapter, HostedDraftPointVisit } from './hosted-draft-points';
import { readSourceHash } from './narrata-source-address';
import { readHostedDraftLanguages } from './hosted-actions';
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

/** Resolve the occurrence only against the freshly admitted complete outline. Never substitute another pin. */
export function ManuscriptOutlineEditor({
  owner,
  structure,
  occurrenceId,
  expectedDocument,
  revision,
  current,
  bookHref,
  ...binding
}: BookProps & {
  structure: BookStructure | null;
  occurrenceId: string;
  expectedDocument?: string | undefined;
  revision: string;
  current: () => boolean;
  bookHref: string;
}) {
  const router = useRouter({ warn: false });
  const { catalogueId } = owner.item;
  // Read the initial focus hint once. A fragment change must never replace an in-progress editor.
  const [sourceJump] = useState(() => readSourceHash(router?.state.location.hash ?? '', occurrenceId));
  const canonical = useMemo<ManuscriptSelection | null>(() => {
    if (
      owner.item.threadId !== null ||
      owner.item.headRevisionId !== revision ||
      structure?.catalogueId !== catalogueId ||
      structure.revision !== revision
    )
      return null;
    const row = structure.placements.find((item) => item.occurrenceId === occurrenceId);
    if (row?.target.kind !== 'chapter') return null;
    const target = row.target.document;
    if (!('documentId' in target) || target.catalogueId !== catalogueId || target.documentId === catalogueId)
      return null;
    return {
      kind: 'chapter',
      catalogueId,
      documentId: target.documentId,
      placement: {
        occurrenceId,
        sourceJump,
        title: row.title,
        language: row.defaultLanguage,
        target,
        revisionId: revision,
        chapterNumber: chapterNumbers(bookTocRows(structure)).get(occurrenceId),
      },
    };
  }, [catalogueId, owner.item, sourceJump, structure, occurrenceId, revision]);
  const base = canonical?.kind === 'chapter' ? canonical.placement : undefined;
  const language = base?.sourceJump?.language;
  const translated = !!language && language !== base?.language;
  const [resolved, setResolved] = useState<{
    revision: string;
    occurrenceId: string;
    selection: ManuscriptSelection | null;
  }>();
  const locale = binding.locale;
  useEffect(() => {
    if (!translated || !language || !base || !current()) return;
    const request = new AbortController();
    const { signal } = request;
    const data = {
      catalogueId,
      revisionId: revision,
      occurrenceId,
      expectedViewer: owner.viewer,
      query: { language },
      locale,
    };
    void readHostedDraftLanguages({ data, signal })
      .catch(() => null)
      .then((result) => {
        if (signal.aborted || !current()) return;
        const row = result?.ok && 'occurrence' in result.value ? result.value.occurrence : null;
        const target = row?.target;
        const selection: ManuscriptSelection | null =
          row &&
          row.selectedLanguage === language &&
          target &&
          'documentId' in target &&
          target.catalogueId === catalogueId
            ? {
                kind: 'chapter',
                catalogueId,
                documentId: target.documentId,
                placement: { ...base, language, title: row.title, target, translation: true },
              }
            : null;
        setResolved({ revision, occurrenceId, selection });
      });
    return () => request.abort();
  }, [base, catalogueId, current, language, locale, occurrenceId, owner.viewer, revision, translated]);
  const selection = !translated
    ? canonical
    : resolved?.revision === revision && resolved.occurrenceId === occurrenceId
      ? resolved.selection
      : undefined;
  if (!current()) return <ManuscriptEnded locale={binding.locale} />;
  if (selection === undefined) return <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>;
  if (!selection || (expectedDocument && (selection.kind !== 'chapter' || selection.documentId !== expectedDocument)))
    return (
      <div className="studio-stack" role="alert">
        <p>{manuscriptCopy[binding.locale].stale}</p>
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
        structure,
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
      structure?: BookStructure | null;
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
        const title = workspace.current?.querySelector<HTMLElement>('.studio-manuscript-heading');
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
  const [listing, setListing] = useState<{ returnTo?: ChapterReturn } | undefined>(initial ? {} : undefined);
  // Refresh chapter links independently of the editor's original selection, history and undo state.
  const [navigation, setNavigation] = useState(point?.structure);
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
          structure={navigation}
          occurrenceId={active?.kind === 'chapter' ? active.placement?.occurrenceId : undefined}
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
          structure={point?.structure}
          onNavigationChange={bookHref && point?.structure ? setNavigation : undefined}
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
          {listing ? (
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
          ) : null}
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
