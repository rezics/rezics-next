import { ShareOpening } from './manuscript-opening-share';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from '@tanstack/react-router';
import { ShellPathLink } from '../shell/path-link';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import { Button } from '@rezics/ui/shadcn/button';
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
import { ManuscriptList, type ChapterReturn } from './manuscript-editor-history';
import { manuscriptReaderCurrent, type ManuscriptBinding, type ManuscriptSelection } from './manuscript-editor-visit';
import { initialVersionNavigation } from './version-navigation';
import { workbenchCopy } from './workbench-copy';
import './studio.css';

type BookProps = Omit<ManuscriptBinding, 'viewer'> & { owner: HostedOwnedBook };
type PointProps = BookProps & { chapter: EditableHostedChapter; outline: HostedDraftPointVisit; onBack: () => void };

export function ManuscriptCreateBook(props: ManuscriptBinding) {
  return <ManuscriptWorkspace {...props} />;
}

type BookEntry = {
  initial?: 'drafts' | 'new' | undefined;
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
  revision,
  current,
  bookHref,
  ...binding
}: BookProps & {
  structure: BookStructure | null;
  occurrenceId: string;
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
  if (!selection)
    return (
      <div className="studio-stack" role="alert">
        <p>{manuscriptCopy[binding.locale].stale}</p>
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
  const key = JSON.stringify([
    owner?.item.catalogueId,
    viewer.accountId,
    viewer.authnEpoch,
    source.id,
    locale,
    point?.selection,
  ]);
  return (
    <AuthoringDepartureBoundary key={key} sessionBound={false} navigationMessages={workbenchCopy[locale].departure}>
      <ManuscriptTools {...props} />
    </AuthoringDepartureBoundary>
  );
}

/** Only open a private chapter list or a document when the author chooses that task. */
function ManuscriptTools({
  owner,
  point,
  initial,
  bookHref,
  observation,
  onOpening,
  onPlaced,
  ...props
}: WorkspaceProps) {
  const [binding] = useState<ManuscriptBinding>(props);
  const { locale, source } = binding;
  const copy = manuscriptCopy[locale];
  const [current] = useState(() => manuscriptReaderCurrent(binding));
  const creation = useManuscriptSubjectReturn(binding.viewer.accountId, current);
  const [ended, setEnded] = useState(false);
  const denied = useCallback(() => setEnded(true), []);
  const [listing, setListing] = useState<{ returnTo?: ChapterReturn } | undefined>(initial ? {} : undefined);
  const [selection, setSelection] = useState<ManuscriptSelection | undefined>(() =>
    initial === 'new' && owner ? { kind: 'chapter', catalogueId: owner.item.catalogueId } : undefined,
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
  const options = { locale };
  return (
    <section className="studio-workspace studio-stack border-b py-4" aria-label={copy.manuscript}>
      {active ? (
        <ManuscriptEditor
          binding={binding}
          owner={owner}
          selection={active}
          structure={point?.structure}
          creation={active.kind === 'opening' ? creation : undefined}
          fromChapterList={Boolean(!point && (initial || listing?.returnTo))}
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
              const row = listing?.returnTo;
              if (active.kind === 'chapter' && revisionId && documentId && row?.documentId !== documentId) {
                setListing({ returnTo: { documentId, revisionId, navigation: initialVersionNavigation() } });
              } else if (!row) returning.current = active.kind;
              // Chapter drafts are ordered by last update. A new head can precede the old page.
              else if (refresh || (revisionId && revisionId !== row.revisionId))
                setListing({ returnTo: { ...row, navigation: initialVersionNavigation() } });
              setSelection(undefined);
            })
          }
        />
      ) : owner ? (
        <>
          <div className="studio-section-heading">
            <h1>{summary?.title.trim() || copy.opening}</h1>
            {initial ? (
              <WorkspaceSectionButton label={m.studio_title()} current={copy.chapters} compact />
            ) : !summary ? (
              <span>{m.studio_document_stale({}, options)}</span>
            ) : (
              <span>
                {copy.opening} ·{' '}
                {summary.visibility === 'published'
                  ? m.studio_books_published({}, options)
                  : m.studio_books_draft({}, options)}
                {summary.openingChanged ? ' · ' + copy.pendingOpening : null}
              </span>
            )}
          </div>
          <div className="studio-action-row">
            {initial ? <h2 className="me-auto">{copy.chapters}</h2> : null}
            <Button
              className="ui-control"
              type="button"
              ref={start}
              onClick={() => {
                if (!initial) setListing(undefined);
                setSelection({ kind: 'chapter', catalogueId: owner.item.catalogueId });
              }}
            >
              {copy.newChapter}
            </Button>
            {!initial ? (
              <>
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  aria-expanded={Boolean(listing)}
                  onClick={() => setListing(listing ? undefined : {})}
                >
                  {copy.chapters}
                </Button>
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  ref={opening}
                  onClick={() => {
                    setListing(undefined);
                    setSelection({ kind: 'opening', catalogueId: owner.item.catalogueId });
                  }}
                >
                  {copy.opening}
                </Button>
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
          </div>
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
        <div className="studio-action-row">
          <Button className="ui-control" type="button" ref={start} onClick={() => setSelection({ kind: 'create' })}>
            {copy.newBook}
          </Button>
          <p className="studio-help">{m.studio_workspace_private_help({}, options)}</p>
        </div>
      )}
    </section>
  );
}
