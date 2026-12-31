import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { ResourceDetailsDialog } from '../resource-details';
import { RevisionReference } from './version-reference';
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ExactVersionDetails } from './revisions';
import {
  sameBookDocument,
  sameBookSource,
  sameExact,
  type BookPlacement,
  type BookStructureChange,
  type ExactDocument,
  type StudioResult,
  type StudioRevision,
} from './contract';
import type { StudioController, StudioState } from './controller';
import { HostedSourceConsentView } from './hosted-source-consent-view';
import type { HostedSourceConsentVisit, SourceConsentState } from './hosted-source-consent';
import { chapterLanguageRemovalCopy } from './book-chapter-language-removal-copy';
import {
  sameHostedTarget,
  type HostedDocumentTarget,
  type HostedDraftLanguageRequest,
  type HostedDraftLanguages,
  type HostedOwnedBook,
} from './hosted-contract';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { isPointManuscript, readPointVersion } from './hosted-draft-point-version';
import type { ManuscriptPage, ManuscriptView } from './manuscript-contract';
import { ManuscriptComparison } from './manuscript-editor-comparison';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptReadOnly } from './manuscript-editor-history';
import { exactTarget } from './manuscript-editor-visit';
const noConsentSubscription = () => () => {};
const noConsentSnapshot = () => null;

function postCandidate(state: StudioState): StudioRevision | null {
  const selected = state.selected;
  if (
    !selected ||
    selected.conflicted ||
    selected.dirty ||
    selected.snapshotPending ||
    selected.invalid ||
    selected.uploading
  )
    return null;
  const { historical, inspectedVersion } = state;
  if (!inspectedVersion) return selected.source.revision;
  return historical &&
    sameExact(historical.exact, inspectedVersion) &&
    historical.exact.postId === selected.source.revision.exact.postId
    ? historical
    : null;
}

type OriginalVersion = { exact: HostedDocumentTarget; title: string; historical: boolean };
type SourceChoice = ExactDocument | OriginalVersion | null;
type LanguageRow = Extract<HostedDraftLanguages, { items: unknown }>['items'][number];
type DraftRequest = {
  pages: CursorPage[];
  chapters?: CursorPage[];
  documentId?: string;
  target?: HostedDocumentTarget;
  inspect?: boolean;
};

function useListFocus(ready: boolean) {
  const region = useRef<HTMLElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!ready || !trigger.current) return;
    const button = trigger.current;
    trigger.current = null;
    const doc = button.ownerDocument;
    const target = retry.current ?? region.current;
    if (
      doc.activeElement === button ||
      doc.activeElement === doc.body ||
      doc.activeElement === target?.closest('[role="dialog"]')
    )
      target?.focus();
  }, [ready]);
  return { region, retry, trigger };
}

/** Read one private page at a time. Only an exact authenticated read can become a candidate. */
function ChapterDraftVersions({
  controller,
  owner,
  basis,
  initial,
  pinned,
  onChoose,
}: {
  controller: StudioController;
  owner: HostedOwnedBook;
  basis: string;
  initial: DraftRequest;
  pinned: HostedDocumentTarget | null;
  onChoose: (version: OriginalVersion) => void;
}) {
  const locale = getLocale();
  const options = { locale };
  const [request, setRequest] = useState(initial);
  const latest = useRef(request);
  const [page, setPage] = useState<ManuscriptPage>();
  const [inspection, setInspection] = useState<{ source: ManuscriptView; head: ManuscriptView }>();
  const [error, setError] = useState<string>();
  const focus = useListFocus(!!page || error !== undefined);
  const choose = useEffectEvent(onChoose);
  const { documentId, target } = request;
  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    const { catalogueId } = owner.item;
    const current = () => {
      const live = controller.snapshot();
      return (
        latest.current === request &&
        !signal.aborted &&
        controller.current() &&
        controller.canBindChapterLanguage() &&
        live.structure?.catalogueId === catalogueId &&
        live.structure.revision === basis &&
        live.issue?.kind !== 'stale'
      );
    };
    async function load() {
      const { manuscriptNative } = await import('./manuscript-actions');
      if (!current()) return;
      if (target) {
        const result = await readPointVersion(
          { owner, locale, manuscripts: manuscriptNative },
          target,
          undefined,
          signal,
        );
        if (!current()) return;
        if (!result.ok) return setError(result.error.message);
        if (!('view' in result.value)) return setError(m.studio_revision_mismatch({}, { locale }));
        const { view } = result.value;
        if (request.inspect) {
          if (view.headRevisionId === view.revisionId) return setInspection({ source: view, head: view });
          // The head can advance between the exact read and the current-document read.
          const head = await manuscriptNative.readDocument(
            { expectedViewer: owner.viewer, locale, catalogueId, documentId: view.documentId },
            signal,
          );
          if (!current()) return;
          if (!head.ok) return setError(head.error.message);
          if (
            head.value.authorId !== owner.viewer.accountId ||
            !sameBookSource(view, head.value) ||
            head.value.revisionId !== view.headRevisionId ||
            head.value.headRevisionId !== view.headRevisionId
          )
            return setError(m.studio_revision_mismatch({}, { locale }));
          return setInspection({ source: view, head: head.value });
        }
        choose({ exact: target, title: view.title, historical: view.headRevisionId !== target.revisionId });
        return;
      }
      const address = {
        expectedViewer: owner.viewer,
        locale,
        catalogueId,
        cursor: request.pages.at(-1)?.cursor ?? null,
      };
      const result = documentId
        ? await manuscriptNative.listRevisions({ ...address, documentId }, signal)
        : await manuscriptNative.listDocuments(address, signal);
      if (!current()) return;
      if (!result.ok) return setError(result.error.message);
      if (
        result.value.items.some(
          (row) => !isPointManuscript(owner, row) || (documentId && row.documentId !== documentId),
        )
      )
        return setError(m.studio_revision_mismatch({}, { locale }));
      setPage(result.value);
    }
    void load().catch(() => {
      if (current()) setError(m.studio_workspace_failure_unavailable({}, { locale }));
    });
    return () => abort.abort();
  }, [controller, owner, basis, locale, request, documentId, target]);

  function open(next: DraftRequest, trigger?: HTMLButtonElement) {
    if (latest.current !== request || !controller.current()) return;
    focus.trigger.current = trigger ?? null;
    latest.current = next;
    setPage(undefined);
    setInspection(undefined);
    setError(undefined);
    setRequest(next);
  }
  const chapters = manuscriptCopy[locale].chapters;
  const heading = documentId ? m.studio_workspace_versions({}, options) : chapters;
  return (
    <section ref={focus.region} tabIndex={-1} className="studio-stack" aria-label={heading}>
      {error !== undefined ? (
        <div role="alert">
          <p>{error || m.studio_workspace_failure_unavailable({}, options)}</p>
          <Button
            ref={focus.retry}
            className="ui-control"
            type="button"
            variant="outline"
            onClick={(event) => open({ ...request }, event.detail ? undefined : event.currentTarget)}
          >
            {m.studio_workspace_retry({}, options)}
          </Button>
        </div>
      ) : inspection ? (
        <div className="studio-stack wrap-anywhere">
          <h4>{m.studio_book_history_pinned({}, options)}</h4>
          <ManuscriptReadOnly
            view={inspection.source}
            binding={{ viewer: owner.viewer, locale }}
            current={controller.current}
          />
          <h4>{m.knowledge_private_native_version({}, options)}</h4>
          <p>{inspection.head.title}</p>
          <p>
            <RevisionReference
              message={m.studio_book_history_version_value}
              value={inspection.head.revisionId}
              locale={options.locale}
            />
          </p>
          {inspection.source.revisionId !== inspection.head.revisionId ? (
            <>
              <ExactVersionDetails exact={inspection.head} />
              <ManuscriptComparison
                source={inspection.source}
                head={inspection.head}
                locale={locale}
                current={controller.current}
              />
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                onClick={() => {
                  if (latest.current === request && controller.current())
                    onChoose({ exact: exactTarget(inspection.head), title: inspection.head.title, historical: false });
                }}
              >
                {m.studio_book_use_saved_version({}, options)}
              </Button>
            </>
          ) : null}
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            onClick={() => open({ documentId: inspection.source.documentId, pages: firstCursorPage() })}
          >
            {m.studio_workspace_versions({}, options)}
          </Button>
        </div>
      ) : !page ? (
        <p role="status">
          {target
            ? m.studio_workspace_reading_version({}, options)
            : documentId
              ? m.studio_workspace_loading_versions({}, options)
              : m.studio_workspace_loading({}, options)}
        </p>
      ) : !page.items.length ? (
        <p>{documentId ? m.studio_book_history_page_empty({}, options) : m.studio_workspace_empty_page({}, options)}</p>
      ) : (
        <ol className="min-w-0 divide-y">
          {page.items.map(({ catalogueId, documentId: id, revisionId, sha256, title, updatedAt }) => (
            <li key={revisionId} className="studio-section-heading py-3 wrap-anywhere">
              <div>
                <p>{title}</p>
                <time className="studio-help" dateTime={updatedAt}>
                  {new Date(updatedAt).toLocaleString(locale)}
                </time>
                {pinned && sameHostedTarget(pinned, { catalogueId, documentId: id, revisionId, sha256 }) ? (
                  <p className="studio-help">{m.studio_book_history_pinned({}, options)}</p>
                ) : null}
                {!documentId && pinned?.documentId === id && pinned.revisionId !== revisionId ? (
                  <p>
                    <RevisionReference
                      message={m.studio_book_pinned_version}
                      value={pinned.revisionId}
                      locale={options.locale}
                    />
                  </p>
                ) : null}
                <ExactVersionDetails exact={{ catalogueId, documentId: id, revisionId, sha256 }} />
              </div>
              <div className="studio-action-row">
                <Button
                  className="ui-control-sm"
                  size="sm"
                  type="button"
                  variant="outline"
                  onClick={() => open({ ...request, target: { catalogueId, documentId: id, revisionId, sha256 } })}
                >
                  {m.studio_book_use_saved_version({}, options)}
                </Button>
                {!documentId ? (
                  <Button
                    className="ui-control-sm"
                    size="sm"
                    type="button"
                    variant="outline"
                    onClick={(event) =>
                      open(
                        { documentId: id, pages: firstCursorPage(), chapters: request.pages },
                        event.detail ? undefined : event.currentTarget,
                      )
                    }
                  >
                    {m.studio_workspace_versions({}, options)}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
      {page ? (
        <VisitedPageNavigation
          section={heading}
          locale={locale}
          {...cursorPageNavigation(request.pages, page.nextCursor, (pages, button, keyboard) =>
            open({ ...request, pages }, keyboard ? button : undefined),
          )}
        />
      ) : null}
      {documentId || target || (error !== undefined && request.pages.at(-1)?.cursor) ? (
        <div className="studio-action-row">
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            onClick={(event) =>
              open(
                {
                  pages: request.chapters ?? (!documentId && target ? request.pages : firstCursorPage()),
                },
                event.detail ? undefined : event.currentTarget,
              )
            }
          >
            {chapters}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

type LanguageChange = Extract<BookStructureChange, { kind: 'bind-language' | 'remove-language' }>;
type LanguageReview = Readonly<{
  controller: StudioController;
  catalogueId: string;
  revision: string;
  change: LanguageChange;
  observed: LanguageRow | null;
  editorGeneration: number | null;
  savedVersion: ExactDocument | null;
  inspectedVersion: StudioState['inspectedVersion'];
}>;

function reviewedChapter(review: LanguageReview, controller: StudioController, state: StudioState) {
  const structure = state.structure;
  if (
    review.controller !== controller ||
    structure?.catalogueId !== review.catalogueId ||
    structure.revision !== review.revision ||
    state.issue?.kind === 'stale' ||
    (state.selected?.editorGeneration ?? null) !== review.editorGeneration ||
    (state.selected?.source.revision.exact ?? null) !== review.savedVersion ||
    state.inspectedVersion !== review.inspectedVersion
  )
    return null;
  const { change } = review;
  const chapter = structure.placements.find((row) => row.occurrenceId === change.occurrenceId);
  if (chapter?.target.kind !== 'chapter') return null;
  if (change.kind === 'remove-language') return chapter.defaultLanguage !== change.language ? chapter : null;
  if (
    (change.makeDefault || chapter.defaultLanguage === change.language) &&
    !sameBookDocument(change.document, chapter.target.document)
  )
    return null;
  return chapter;
}

function LanguageChangeSummary({ change }: { change: LanguageChange }) {
  const locale = getLocale();
  const options = { locale };
  return (
    <div className="studio-stack wrap-anywhere">
      <h4>
        {change.kind === 'bind-language'
          ? m.studio_book_language_source({}, options)
          : chapterLanguageRemovalCopy[locale].review}
        {' · '}
        <bdi>{change.language}</bdi>
      </h4>
      {change.kind === 'bind-language' ? (
        <>
          <p>{change.title}</p>
          <p>
            <RevisionReference
              message={m.studio_book_history_version_value}
              value={change.document.revisionId}
              locale={options.locale}
            />
          </p>
          <ExactVersionDetails exact={change.document} />
          {change.makeDefault ? <p>{m.studio_book_language_default({}, options)}</p> : null}
        </>
      ) : null}
    </div>
  );
}

/** A language preference can resolve to the canonical chapter. That does not establish an empty slot. */
function DraftLanguageInspection({
  controller,
  owner,
  revision,
  chapter,
  review,
  onLanguage,
  onConfirm,
}: {
  controller: StudioController;
  owner: HostedOwnedBook;
  revision: string;
  chapter: BookPlacement;
  review: LanguageReview | null;
  onLanguage?: (row: LanguageRow) => void;
  onConfirm: (review: LanguageReview) => void;
}) {
  const locale = getLocale();
  const options = { locale };
  const { catalogueId } = owner.item;
  const { occurrenceId, defaultLanguage } = chapter;
  const [pages, setPages] = useState(() => firstCursorPage());
  const latest = useRef(pages);
  const language = review?.change.language;
  const query = useMemo<HostedDraftLanguageRequest['query']>(
    () => (language === undefined ? { cursor: pages.at(-1)?.cursor ?? null } : { language }),
    [language, pages],
  );
  const [result, setResult] = useState<StudioResult<HostedDraftLanguages>>();
  const focus = useListFocus(!!result);
  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    const current = () => {
      const live = controller.snapshot();
      return (
        latest.current === pages &&
        !signal.aborted &&
        controller.current() &&
        live.structure?.catalogueId === catalogueId &&
        live.structure.revision === revision &&
        live.issue?.kind !== 'stale'
      );
    };
    async function read() {
      const { readHostedDraftLanguages } = await import('./hosted-actions');
      if (!current()) return;
      const response = await readHostedDraftLanguages({
        data: { catalogueId, occurrenceId, revisionId: revision, expectedViewer: owner.viewer, query, locale },
        signal,
      });
      if (current()) setResult(response);
    }
    void read().catch(() => {
      if (current())
        setResult({
          ok: false,
          error: { kind: 'unavailable', message: m.studio_workspace_unavailable({}, { locale }) },
        });
    });
    return () => request.abort();
  }, [controller, catalogueId, revision, occurrenceId, owner, query, locale, pages]);

  function load(next: CursorPage[], button: HTMLButtonElement, keyboard: boolean) {
    if (latest.current !== pages || !controller.current()) return;
    focus.trigger.current = keyboard ? button : null;
    latest.current = next;
    setResult(undefined);
    setPages(next);
  }
  if (!result) return <p role="status">{m.studio_draft_point_loading({}, options)}</p>;
  if (!result.ok)
    return (
      <div role="alert">
        <p>{result.error.message}</p>
        <Button
          ref={focus.retry}
          className="ui-control"
          type="button"
          variant="outline"
          onClick={(event) => load([...pages], event.currentTarget, !event.detail)}
        >
          {m.book_reader_language_retry({}, options)}
        </Button>
      </div>
    );
  const data = result.value;
  const mismatch = <p role="alert">{m.studio_revision_mismatch({}, options)}</p>;
  if (chapter.target.kind !== 'chapter') return mismatch;
  const canonical = chapter.target.document;
  if ('items' in data) {
    if (
      review ||
      !onLanguage ||
      !('cursor' in query) ||
      data.items.some(
        (row) =>
          row.isDefault !== (row.language === defaultLanguage) ||
          (row.isDefault && (row.title !== chapter.title || !sameBookDocument(row.target, canonical))),
      )
    )
      return mismatch;
    return (
      <section
        ref={focus.region}
        tabIndex={-1}
        className="studio-stack"
        aria-label={m.arc_webt_language_current({}, options)}
      >
        <h4>{m.arc_webt_language_current({}, options)}</h4>
        {!data.items.length ? <p>{m.book_reader_language_empty({}, options)}</p> : null}
        {data.items.map((item) => (
          <div className="studio-stack wrap-anywhere" key={item.language}>
            <Button
              size="sm"
              type="button"
              className="ui-control-sm"
              variant="outline"
              onClick={() => onLanguage(item)}
            >
              <bdi>{item.language}</bdi> · {item.title}
            </Button>
            {item.isDefault ? <p>{releaseSelectionCopy[locale].defaultLanguage}</p> : null}
            <ExactVersionDetails exact={item.target} />
          </div>
        ))}
        <VisitedPageNavigation
          section={m.arc_webt_language_current({}, options)}
          locale={locale}
          {...cursorPageNavigation(pages, data.nextCursor, load)}
        />
      </section>
    );
  }
  if (!review || !('language' in query) || query.language !== review.change.language) return mismatch;
  const { target, title, selectedLanguage } = data.occurrence;
  const matched = selectedLanguage === query.language;
  const isDefault = (selectedLanguage ?? undefined) === defaultLanguage;
  if ((!matched && !isDefault) || (isDefault && (!sameBookDocument(target, canonical) || title !== chapter.title)))
    return mismatch;
  const { observed } = review;
  // A selected row must still be disclosed at this exact draft. A fallback cannot replace it.
  if (
    observed &&
    (!matched ||
      observed.language !== selectedLanguage ||
      observed.title !== title ||
      observed.isDefault !== isDefault ||
      !sameHostedTarget(observed.target, target))
  )
    return mismatch;
  const remove = review.change.kind === 'remove-language';
  return (
    <>
      {matched ? (
        <div className="studio-stack wrap-anywhere">
          <h4>
            {m.studio_book_history_current_draft({}, options)} · <bdi>{selectedLanguage}</bdi>
          </h4>
          <p>{title}</p>
          <p>
            <RevisionReference
              message={m.studio_book_history_version_value}
              value={target.revisionId}
              locale={options.locale}
            />
          </p>
          <ExactVersionDetails exact={target} />
        </div>
      ) : (
        <p role="alert">{m.arc_webt_language_undisclosed({}, options)}</p>
      )}
      <LanguageChangeSummary change={review.change} />
      {remove && !matched ? null : (
        <Button className="ui-control" type="button" variant="destructive" onClick={() => onConfirm(review)}>
          {remove ? chapterLanguageRemovalCopy[locale].confirm : m.arc_webt_language_confirm({}, options)}
        </Button>
      )}
    </>
  );
}

/** Bind an admitted saved version; ordinary draft selection/history remain with the shared Studio. */
export function BookChapterLanguageAssociation({
  controller,
  owner,
  state,
  occurrenceId,
  active,
  onDirty,
  onSaved,
  onCancel,
}: {
  controller: StudioController;
  owner?: HostedOwnedBook | undefined;
  state: StudioState;
  occurrenceId: string;
  active: boolean;
  onDirty: () => void;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const id = useId(),
    locale = getLocale(),
    options = { locale };
  const removalCopy = chapterLanguageRemovalCopy[locale];
  const structure = state.structure;
  const originalBook =
    owner?.item.threadId === null && owner.item.catalogueId === structure?.catalogueId ? owner : null;
  const [choice, setChoice] = useState<SourceChoice>(null);
  const [browsing, setBrowsing] = useState(false);
  const browseButton = useRef<HTMLButtonElement>(null);
  const latestChoice = useRef(choice);
  const availablePost = postCandidate(state);
  const post = availablePost?.exact === choice ? availablePost : null;
  const original =
    choice && 'exact' in choice && originalBook && isPointManuscript(originalBook, choice.exact) ? choice : null;
  const source = original ?? post;
  const chapter = structure?.placements.find((row) => row.occurrenceId === occurrenceId);
  const [basis] = useState(structure?.revision);
  const [catalogueId] = useState(structure?.catalogueId);
  const [language, setLanguage] = useState('');
  const committedLanguage = useRef('');
  const [observed, setObserved] = useState<LanguageRow | null>(null);
  const [pickerStart, setPickerStart] = useState<DraftRequest>(() => ({ pages: firstCursorPage() }));
  const pinned =
    originalBook &&
    observed &&
    !observed.isDefault &&
    'documentId' in observed.target &&
    isPointManuscript(originalBook, observed.target)
      ? observed.target
      : null;
  const canonical = canonicalLanguageKey(language);
  const [title, setTitle] = useState('');
  const customTitle = useRef(false);
  const [makeDefault, setMakeDefault] = useState(false);
  const [review, setReview] = useState<LanguageReview | null>(null);
  const latestReview = useRef<LanguageReview | null>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const reviewRegion = useRef<HTMLElement>(null);
  const restoreReviewFocus = useRef<LanguageChange['kind'] | null>(null);
  const languageInput = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const [consent, setConsent] = useState<{ key: string; visit: HostedSourceConsentVisit } | null>(null);
  const [consentFailure, setConsentFailure] = useState<string | null>(null);
  const [consentRetry, setConsentRetry] = useState(0);
  const changed =
    !structure ||
    structure.catalogueId !== catalogueId ||
    structure.revision !== basis ||
    state.issue?.kind === 'stale';
  const canInspect = owner && owner.item.catalogueId === catalogueId && basis && chapter?.target.kind === 'chapter';
  // An attached Post is a permission subject only. It never becomes a proposed attachment.
  const attachedPost =
    !choice &&
    !changed &&
    canInspect &&
    structure &&
    observed?.language === language &&
    !observed.isDefault &&
    'postId' in observed.target
      ? {
          catalogueId: structure.catalogueId,
          revisionId: structure.revision,
          occurrenceId,
          language,
          title: observed.title,
          target: observed.target,
        }
      : null;
  const consentState = useSyncExternalStore<SourceConsentState | null>(
    consent?.visit.subscribe ?? noConsentSubscription,
    consent?.visit.snapshot ?? noConsentSnapshot,
    consent?.visit.snapshot ?? noConsentSnapshot,
  );
  const consentBusy =
    consentState?.kind === 'active' && (consentState.phase === 'working' || consentState.phase === 'uncertain');
  // Returning to the editor can invalidate the proposed attachment while a permission reply is lost.
  // Keep the original command and its outcome visible without admitting the old version for new writes.
  const retainedPost =
    consentState?.kind === 'active' &&
    (consentState.operation === 'issue' ||
      consentState.operation === 'revoke' ||
      consentState.operation === 'recheck') &&
    !post &&
    choice &&
    'postId' in choice &&
    consent?.key === JSON.stringify(choice)
      ? choice
      : null;
  const consentSource = attachedPost ?? post?.exact ?? retainedPost;
  const sourceKey = consentSource ? JSON.stringify(consentSource) : '';
  const admitted = controller.current();
  useEffect(() => {
    if (!consentSource || !admitted) return;
    let live = true,
      created: HostedSourceConsentVisit | null = null;
    const request = new AbortController();
    setConsent(null);
    setConsentFailure(null);
    void controller
      .createBookSourceConsent(consentSource, request.signal)
      .then((result) => {
        if (!result.ok) {
          if (live && !request.signal.aborted) setConsentFailure(sourceKey);
          return;
        }
        created = result.value;
        if (!live || request.signal.aborted || !controller.current()) {
          created.dispose();
          return;
        }
        setConsent({ key: sourceKey, visit: created });
      })
      .catch(() => {
        if (live && !request.signal.aborted) setConsentFailure(sourceKey);
      });
    return () => {
      live = false;
      request.abort();
      created?.dispose();
    };
  }, [controller, sourceKey, admitted, consentRetry]);
  const consentVisit = consent?.key === sourceKey ? consent.visit : null;
  const unresolved = controller.hasUnresolvedCommand();
  const pending = controller.pendingLanguageChange();
  const busy = sending || state.operation !== null;
  const canonicalDefault = Boolean(
    source && chapter?.target.kind === 'chapter' && sameBookDocument(source.exact, chapter.target.document),
  );
  const inspectable =
    active &&
    !!canInspect &&
    controller.current() &&
    controller.canBindChapterLanguage() &&
    chapter?.target.kind === 'chapter' &&
    !busy &&
    !unresolved;
  const allowed = inspectable && !consentBusy;
  const canRemove = allowed && !changed && canonical === language && chapter?.defaultLanguage !== language;
  const reviewing =
    review &&
    allowed &&
    (review.change.kind === 'remove-language' || (source && sameBookDocument(source.exact, review.change.document))) &&
    review.change.occurrenceId === occurrenceId &&
    review.change.language === language &&
    reviewedChapter(review, controller, state)
      ? review
      : null;
  useEffect(() => {
    if (reviewing) {
      reviewRegion.current?.focus();
    } else if (review) {
      latestReview.current = null;
      setReview(null);
    } else if (restoreReviewFocus.current) {
      const button = restoreReviewFocus.current === 'remove-language' ? removeButton : reviewButton;
      restoreReviewFocus.current = null;
      button.current?.focus();
    }
  }, [review, reviewing]);
  const valid = Boolean(
    allowed &&
    !changed &&
    !review &&
    source &&
    canonical === language &&
    title.trim() &&
    [...title.trim()].length <= 256 &&
    (!(makeDefault || language === chapter?.defaultLanguage) || canonicalDefault),
  );
  function clearCandidate(keepCustomTitle = false) {
    setBrowsing(false);
    latestChoice.current = null;
    setChoice(null);
    setMakeDefault(false);
    if (keepCustomTitle && customTitle.current) return;
    customTitle.current = false;
    setTitle('');
  }
  useEffect(() => {
    if (choice && !source && !retainedPost && latestChoice.current === choice) clearCandidate();
  }, [choice, source, retainedPost]);

  function editLanguage(next: string, row: LanguageRow | null = null) {
    if (!allowed || changed || latestReview.current || browsing) return;
    if (next !== language) {
      // Keep a deliberately chosen source while the writer enters the first tag.
      if (committedLanguage.current || (row && language)) clearCandidate();
      committedLanguage.current = '';
      setMakeDefault(false);
      setObserved(null);
      setLanguage(next);
      onDirty();
    }
    if (row) {
      committedLanguage.current = row.language;
      setObserved(row);
      languageInput.current?.focus();
    }
  }

  function choose(next: typeof choice) {
    if (!allowed || changed || review || !controller.current() || latestChoice.current !== choice) return;
    const currentPost = postCandidate(controller.snapshot());
    if (next && 'postId' in next && next !== currentPost?.exact) return clearCandidate();
    if (canonical === language) committedLanguage.current = language;
    latestChoice.current = next;
    setChoice(next);
    setBrowsing(false);
    setMakeDefault(false);
    const selected = next && 'exact' in next ? next : currentPost;
    if (!customTitle.current)
      setTitle(
        observed && pinned && selected && sameBookSource(pinned, selected.exact)
          ? observed.title
          : (selected?.title ?? ''),
      );
    onDirty();
  }
  function startReview(remove: boolean) {
    if (
      latestReview.current ||
      latestChoice.current !== choice ||
      !controller.current() ||
      !structure ||
      (remove ? !canRemove : !valid || !source)
    )
      return;
    committedLanguage.current = language;
    const change: LanguageChange = remove
      ? { kind: 'remove-language', occurrenceId, language }
      : {
          kind: 'bind-language',
          occurrenceId,
          language,
          title: title.trim(),
          document: { ...source!.exact },
          makeDefault,
        };
    const next = {
      controller,
      catalogueId: structure.catalogueId,
      revision: structure.revision,
      change,
      observed,
      editorGeneration: state.selected?.editorGeneration ?? null,
      savedVersion: state.selected?.source.revision.exact ?? null,
      inspectedVersion: state.inspectedVersion,
    };
    latestReview.current = next;
    setReview(next);
  }

  function cancelReview() {
    restoreReviewFocus.current = review?.change.kind ?? null;
    latestReview.current = null;
    setReview(null);
  }

  async function confirm(attempt: LanguageReview) {
    const live = controller.snapshot();
    const { change } = attempt;
    const selected = original ?? (postCandidate(live)?.exact === choice ? post : null);
    if (
      !allowed ||
      reviewing !== attempt ||
      latestReview.current !== attempt ||
      latestChoice.current !== choice ||
      !controller.current() ||
      !controller.canBindChapterLanguage() ||
      controller.hasUnresolvedCommand() ||
      live.operation ||
      !reviewedChapter(attempt, controller, live) ||
      (change.kind === 'bind-language' &&
        (!selected ||
          !sameBookDocument(change.document, selected.exact) ||
          change.title !== title.trim() ||
          change.makeDefault !== makeDefault))
    )
      return;
    latestReview.current = null;
    setReview(null);
    setSending(true);
    const result = await controller.organize(change);
    setSending(false);
    if (result && controller.current()) onSaved();
  }

  if (!controller.current()) return <p role="status">{m.studio_books_ended({}, options)}</p>;
  const permissionDisabled = !active || busy || unresolved || !!review || (!!retainedPost && !consentBusy);
  const permission =
    reviewing || pending || !sourceKey ? null : consentFailure === sourceKey ? (
      <div className="studio-stack">
        <p role="status">{m.studio_source_consent_unavailable({}, options)}</p>
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={permissionDisabled}
          onClick={() => setConsentRetry((value) => value + 1)}
        >
          {m.credit_retry_correction({}, options)}
        </Button>
      </div>
    ) : consentVisit ? (
      <>
        <HostedSourceConsentView
          visit={consentVisit}
          bookTitle={controller.input.title}
          locale={locale}
          disabled={permissionDisabled}
        />
        {consentState?.kind === 'active' && consentState.phase === 'uncertain' ? (
          <div className="studio-stack">
            <p id={`${id}-discard-retry`} className="studio-help">
              {m.container_lifecycle_leave_pending({}, options)}
            </p>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              aria-describedby={`${id}-discard-retry`}
              disabled={permissionDisabled}
              onClick={() => {
                if (!controller.current() || consentVisit.snapshot() !== consentState) return;
                // End local recovery only. A fresh visit starts unknown and sends no permission action.
                setConsent(null);
                setConsentRetry((value) => value + 1);
              }}
            >
              {m.reaction_discard({}, options)}
            </Button>
          </div>
        ) : null}
      </>
    ) : null;
  return (
    <form
      className="studio-stack"
      aria-label={m.studio_book_language_heading({}, options)}
      onSubmit={(event) => {
        event.preventDefault();
        startReview(false);
      }}
    >
      <h3>{m.studio_book_language_heading({}, options)}</h3>
      <p className="studio-help">
        {originalBook ? m.arc_webt_language_help({}, options) : m.studio_book_language_help({}, options)}
      </p>
      {chapter ? <p>{chapter.title}</p> : null}
      {inspectable && !changed && !review && canInspect ? (
        <fieldset disabled={consentBusy}>
          <DraftLanguageInspection
            controller={controller}
            owner={owner}
            revision={basis}
            chapter={chapter}
            review={null}
            onLanguage={(row) => editLanguage(row.language, row)}
            onConfirm={confirm}
          />
        </fieldset>
      ) : null}
      {observed && inspectable && !changed && !review ? (
        <section className="studio-stack wrap-anywhere">
          <h4>
            {m.studio_book_history_current_draft({}, options)} · <bdi>{observed.language}</bdi>
          </h4>
          <p>{observed.title}</p>
          <p>
            <RevisionReference
              message={m.studio_book_pinned_version}
              value={observed.target.revisionId}
              locale={options.locale}
            />
          </p>
          <ExactVersionDetails exact={observed.target} />
          {attachedPost ? permission : null}
          {pinned ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={consentBusy}
              aria-haspopup="dialog"
              aria-expanded={browsing && !!pickerStart.inspect}
              onClick={(event) => {
                browseButton.current = event.currentTarget;
                setPickerStart({
                  pages: firstCursorPage(),
                  documentId: pinned.documentId,
                  target: pinned,
                  inspect: true,
                });
                setBrowsing(true);
              }}
            >
              {m.studio_book_history_inspect({}, options)}
            </Button>
          ) : null}
        </section>
      ) : null}
      {!reviewing && !pending && (originalBook || availablePost) ? (
        <div className="studio-action-row">
          {originalBook ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              aria-haspopup="dialog"
              aria-expanded={browsing && !pickerStart.inspect}
              disabled={!allowed || changed || !!review}
              onClick={(event) => {
                browseButton.current = event.currentTarget;
                setPickerStart({ pages: firstCursorPage() });
                setBrowsing(true);
              }}
            >
              {manuscriptCopy[locale].chapters}
            </Button>
          ) : null}
          {availablePost && !post ? (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={!allowed || changed || !!review}
              onClick={() => choose(availablePost.exact)}
            >
              {m.studio_book_use_saved_version({}, options)} · {m.studio_root_append_post({}, options)} ·{' '}
              {availablePost.title}
            </Button>
          ) : null}
        </div>
      ) : null}
      <ResourceDetailsDialog
        label={manuscriptCopy[locale].chapters}
        locale={locale}
        triggerRef={browseButton}
        open={!!(browsing && originalBook && basis && allowed && !changed && !review)}
        onOpenChange={setBrowsing}
      >
        {browsing && originalBook && basis && allowed && !changed && !review ? (
          <ChapterDraftVersions
            controller={controller}
            owner={originalBook}
            basis={basis}
            initial={pickerStart}
            pinned={pinned}
            onChoose={choose}
          />
        ) : null}
      </ResourceDetailsDialog>
      {reviewing || pending ? null : source ? (
        <section aria-label={m.studio_book_language_source({}, options)} className="studio-stack">
          <h4>{m.studio_book_language_source({}, options)}</h4>
          <p>{source.title}</p>
          {original ? (
            <p className="wrap-anywhere">
              <RevisionReference
                message={m.studio_book_history_version_value}
                value={original.exact.revisionId}
                locale={options.locale}
              />
            </p>
          ) : null}
          {original?.historical || (post && state.historical && sameExact(state.historical.exact, post.exact)) ? (
            <p className="studio-help">{m.studio_book_language_historical({}, options)}</p>
          ) : post ? (
            <p className="studio-help">{m.studio_book_language_saved({}, options)}</p>
          ) : null}
          <ExactVersionDetails exact={source.exact} />
        </section>
      ) : retainedPost ? (
        <section className="studio-stack wrap-anywhere">
          <p>
            <RevisionReference
              message={m.studio_book_history_version_value}
              value={retainedPost.revisionId}
              locale={options.locale}
            />
          </p>
          <ExactVersionDetails exact={retainedPost} />
        </section>
      ) : !choice && !availablePost && !attachedPost ? (
        <p role="status">{m.studio_book_language_choose({}, options)}</p>
      ) : null}
      {!attachedPost ? permission : null}
      {!reviewing && !pending && (source || retainedPost) ? (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={!allowed || changed || !!review}
          onClick={() => {
            if (allowed && !changed && !latestReview.current && latestChoice.current === choice) clearCandidate(true);
          }}
        >
          {m.collection_workbench_clear_selection({}, options)}
        </Button>
      ) : null}
      {!reviewing && !pending ? (
        <>
          <Field>
            <FieldLabel htmlFor={`${id}-language`}>{m.studio_book_language_key({}, options)}</FieldLabel>
            <Input
              id={`${id}-language`}
              ref={languageInput}
              value={language}
              disabled={!allowed || changed || browsing}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!language && language !== canonical}
              aria-describedby={`${id}-language-help`}
              onChange={(event) => editLanguage(event.target.value)}
              onBlur={() => {
                if (language === canonical) committedLanguage.current = language;
              }}
            />
            <FieldDescription id={`${id}-language-help`}>
              {language && !canonical
                ? m.editor_behavior_invalid_language({}, options)
                : m.studio_book_language_key_help({}, options)}
            </FieldDescription>
            {canonical && canonical !== language ? (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={!allowed || changed || browsing}
                onClick={() => {
                  editLanguage(canonical);
                  committedLanguage.current = canonical;
                  languageInput.current?.focus();
                }}
              >
                {m.studio_book_language_key({}, options)} · <bdi>{canonical}</bdi>
              </Button>
            ) : null}
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-title`}>{m.studio_book_language_title({}, options)}</FieldLabel>
            <Input
              id={`${id}-title`}
              value={title}
              maxLength={512}
              disabled={!allowed || changed}
              onChange={(event) => {
                if (canonical === language) committedLanguage.current = language;
                customTitle.current = true;
                setTitle(event.target.value);
                onDirty();
              }}
            />
          </Field>
          <div className="studio-stack">
            <Button
              type="button"
              variant={makeDefault ? 'secondary' : 'outline'}
              className="ui-control"
              aria-pressed={makeDefault}
              disabled={!allowed || changed || !canonicalDefault || canonical !== language}
              onClick={() => {
                committedLanguage.current = language;
                setMakeDefault((value) => !value);
                onDirty();
              }}
            >
              {m.studio_book_language_default({}, options)}
            </Button>
            <p className="studio-help">{m.studio_book_language_default_help({}, options)}</p>
          </div>
        </>
      ) : null}
      {changed ? <p role="status">{m.studio_book_language_changed({}, options)}</p> : null}
      {pending && pending.occurrenceId === occurrenceId && !busy ? (
        <div className="studio-stack">
          <p role="status">{m.studio_book_language_uncertain({}, options)}</p>
          <LanguageChangeSummary change={pending} />
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={!active}
            onClick={async () => {
              if (controller.pendingLanguageChange() !== pending || !controller.current()) return;
              if ((await controller.organize(pending)) && controller.current()) onSaved();
            }}
          >
            {m.studio_book_language_retry({}, options)}
          </Button>
        </div>
      ) : null}
      {!reviewing && !pending ? (
        <div className="studio-action-row">
          <Button className="ui-control" ref={reviewButton} type="submit" disabled={!valid}>
            {busy ? m.studio_book_language_sending({}, options) : m.studio_draft_point_review({}, options)}
          </Button>
          <Button
            className="ui-control"
            ref={removeButton}
            type="button"
            variant="outline"
            disabled={!canRemove || !!review}
            onClick={() => startReview(true)}
          >
            {removalCopy.review}
          </Button>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={busy || unresolved || consentBusy}
            onClick={onCancel}
          >
            {m.action_cancel({}, options)}
          </Button>
        </div>
      ) : null}
      {reviewing && canInspect ? (
        <section ref={reviewRegion} tabIndex={-1} aria-labelledby={`${id}-review-heading`} className="studio-stack">
          <h4 id={`${id}-review-heading`}>
            {reviewing.change.kind === 'remove-language'
              ? removalCopy.heading
              : m.studio_draft_point_review({}, options)}
          </h4>
          <DraftLanguageInspection
            controller={controller}
            owner={owner}
            revision={basis}
            chapter={chapter}
            review={reviewing}
            onConfirm={confirm}
          />
          <Button className="ui-control" type="button" variant="outline" onClick={cancelReview}>
            {reviewing.change.kind === 'remove-language'
              ? removalCopy.keep
              : m.studio_workspace_keep_editing({}, options)}
          </Button>
        </section>
      ) : null}
      <p className="studio-help">{m.studio_book_language_private({}, options)}</p>
    </form>
  );
}
