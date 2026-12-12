import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore } from 'react';
import { canonicalLanguageKey, MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ExactVersionDetails } from './revisions';
import { sameBookDocument, sameExact, type ExactDocument, type StudioRevision } from './contract';
import type { StudioController, StudioState } from './controller';
import { HostedSourceConsentView } from './hosted-source-consent-view';
import type { HostedSourceConsentVisit, SourceConsentState } from './hosted-source-consent';
import { chapterLanguageRemovalCopy } from './book-chapter-language-removal-copy';
import type { HostedDocumentTarget, HostedOwnedBook } from './hosted-contract';
import { isPointManuscript, readPointVersion } from './hosted-draft-point-version';
import type { ManuscriptPage } from './manuscript-contract';
import { manuscriptCopy } from './manuscript-editor-copy';
const noConsentSubscription = () => () => {};
const noConsentSnapshot = () => null;

function postCandidate(state: StudioState): StudioRevision | null {
  const selected = state.selected;
  if (!selected || selected.dirty || selected.snapshotPending || selected.invalid || selected.uploading) return null;
  const historical = state.historical;
  return historical &&
    state.inspectedVersion &&
    sameExact(historical.exact, state.inspectedVersion) &&
    historical.exact.postId === selected.source.revision.exact.postId
    ? historical
    : selected.source.revision;
}

type OriginalVersion = { exact: HostedDocumentTarget; title: string; historical: boolean };
type DraftRequest = { cursor: string | null; documentId?: string; target?: HostedDocumentTarget };

/** Read one private page at a time. Only an exact authenticated read can become a candidate. */
function ChapterDraftVersions({
  controller,
  owner,
  basis,
  onChoose,
}: {
  controller: StudioController;
  owner: HostedOwnedBook;
  basis: string;
  onChoose: (version: OriginalVersion) => void;
}) {
  const locale = getLocale();
  const options = { locale };
  const [request, setRequest] = useState<DraftRequest>({ cursor: null });
  const latest = useRef(request);
  const [page, setPage] = useState<ManuscriptPage>();
  const [error, setError] = useState<string>();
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
        const result = await readPointVersion({ owner, locale, manuscripts: manuscriptNative }, target, undefined, signal);
        if (!current()) return;
        if (!result.ok) return setError(result.error.message);
        if (!('view' in result.value)) return setError(m.studio_revision_mismatch({}, { locale }));
        const { view } = result.value;
        choose({ exact: target, title: view.title, historical: view.headRevisionId !== target.revisionId });
        return;
      }
      const address = { expectedViewer: owner.viewer, locale, catalogueId, cursor: request.cursor };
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

  function open(next: DraftRequest) {
    latest.current = next;
    setPage(undefined);
    setError(undefined);
    setRequest(next);
  }
  const chapters = manuscriptCopy[locale].chapters;
  return (
    <section className="studio-stack" aria-label={documentId ? m.studio_workspace_versions({}, options) : chapters}>
      {error !== undefined ? (
        <div role="alert">
          <p>{error || m.studio_workspace_failure_unavailable({}, options)}</p>
          <Button type="button" variant="outline" onClick={() => open({ ...request })}>
            {m.studio_workspace_retry({}, options)}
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
                <ExactVersionDetails exact={{ catalogueId, documentId: id, revisionId, sha256 }} />
              </div>
              <div className="studio-action-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => open({ ...request, target: { catalogueId, documentId: id, revisionId, sha256 } })}
                >
                  {m.studio_book_use_saved_version({}, options)}
                </Button>
                {!documentId ? (
                  <Button type="button" variant="outline" onClick={() => open({ documentId: id, cursor: null })}>
                    {m.studio_workspace_versions({}, options)}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="studio-action-row">
        {documentId || request.cursor || target ? (
          <Button type="button" variant="outline" onClick={() => open({ cursor: null })}>
            {chapters}
          </Button>
        ) : null}
        {page?.nextCursor ? (
          <Button type="button" variant="outline" onClick={() => open({ ...request, cursor: page.nextCursor })}>
            {documentId ? m.studio_revision_next({}, options) : m.studio_workspace_next({}, options)}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

type LanguageRemovalReview = Readonly<{
  controller: StudioController;
  catalogueId: string;
  revision: string;
  occurrenceId: string;
  language: string;
  editorGeneration: number | null;
  savedVersion: ExactDocument | null;
  inspectedVersion: StudioState['inspectedVersion'];
}>;

function reviewedChapter(
  review: LanguageRemovalReview,
  controller: StudioController,
  occurrenceId: string,
  state: StudioState,
) {
  const structure = state.structure;
  if (
    review.controller !== controller ||
    review.occurrenceId !== occurrenceId ||
    structure?.catalogueId !== review.catalogueId ||
    structure.revision !== review.revision ||
    state.issue?.kind === 'stale' ||
    (state.selected?.editorGeneration ?? null) !== review.editorGeneration ||
    (state.selected?.source.revision.exact ?? null) !== review.savedVersion ||
    state.inspectedVersion !== review.inspectedVersion
  )
    return null;
  const chapter = structure.placements.find((row) => row.occurrenceId === occurrenceId);
  return chapter?.target.kind === 'chapter' && chapter.defaultLanguage !== review.language ? chapter : null;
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
  const [choice, setChoice] = useState<'post' | 'browse' | OriginalVersion>('post');
  const latestChoice = useRef(choice);
  const beforeBrowse = useRef<'post' | OriginalVersion>('post');
  const post = choice === 'post' ? postCandidate(state) : null;
  const original =
    typeof choice === 'object' && originalBook && isPointManuscript(originalBook, choice.exact) ? choice : null;
  const source = original ?? post;
  const chapter = structure?.placements.find((row) => row.occurrenceId === occurrenceId);
  const [basis] = useState(structure?.revision);
  const [catalogueId] = useState(structure?.catalogueId);
  const [language, setLanguage] = useState('');
  const [title, setTitle] = useState(source?.title ?? chapter?.title ?? '');
  const customTitle = useRef(false);
  const [makeDefault, setMakeDefault] = useState(false);
  const [removal, setRemoval] = useState<LanguageRemovalReview | null>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const [sending, setSending] = useState(false);
  const [consent, setConsent] = useState<{ key: string; visit: HostedSourceConsentVisit } | null>(null);
  const [consentFailure, setConsentFailure] = useState<string | null>(null);
  const [consentRetry, setConsentRetry] = useState(0);
  const sourceKey = post ? JSON.stringify(post.exact) : '';
  const admitted = controller.current();
  useEffect(() => {
    if (!post || !admitted) return;
    let live = true,
      created: HostedSourceConsentVisit | null = null;
    const request = new AbortController();
    setConsent(null);
    setConsentFailure(null);
    void controller
      .createBookSourceConsent(post.exact, request.signal)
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
  const consentState = useSyncExternalStore<SourceConsentState | null>(
    consentVisit?.subscribe ?? noConsentSubscription,
    consentVisit?.snapshot ?? noConsentSnapshot,
    consentVisit?.snapshot ?? noConsentSnapshot,
  );
  const consentBusy =
    consentState?.kind === 'active' && (consentState.phase === 'working' || consentState.phase === 'uncertain');
  const changed =
    !structure || structure.catalogueId !== catalogueId || structure.revision !== basis || state.issue?.kind === 'stale';
  const unresolved = controller.hasUnresolvedCommand();
  const busy = sending || state.operation !== null;
  const canonicalDefault = Boolean(
    source && chapter?.target.kind === 'chapter' && sameBookDocument(source.exact, chapter.target.document),
  );
  const allowed =
    active &&
    controller.current() &&
    controller.canBindChapterLanguage() &&
    chapter?.target.kind === 'chapter' &&
    !busy &&
    !unresolved &&
    !consentBusy;
  const canRemove =
    allowed &&
    !changed &&
    choice !== 'browse' &&
    canonicalLanguageKey(language) === language &&
    chapter?.defaultLanguage !== language;
  const removalChapter =
    active && admitted && removal?.language === language
      ? reviewedChapter(removal, controller, occurrenceId, state)
      : null;
  useEffect(() => {
    if (removal && !removalChapter) setRemoval(null);
  }, [removal, removalChapter]);
  const valid = Boolean(
    allowed &&
    !changed &&
    !removalChapter &&
    source &&
    canonicalLanguageKey(language) === language &&
    title.trim() &&
    [...title.trim()].length <= 256 &&
    (!(makeDefault || language === chapter?.defaultLanguage) || canonicalDefault),
  );
  function choose(next: typeof choice) {
    if (!allowed || changed || removalChapter || !controller.current() || latestChoice.current !== choice) return;
    latestChoice.current = next;
    setChoice(next);
    if (next === 'browse') {
      if (choice !== 'browse') beforeBrowse.current = choice;
      return;
    }
    if (choice === 'browse' && next === beforeBrowse.current) return;
    setMakeDefault(false);
    const selected = next === 'post' ? postCandidate(controller.snapshot()) : next;
    if (!customTitle.current) setTitle(selected?.title ?? chapter?.title ?? '');
    onDirty();
  }
  async function submit() {
    const live = controller.snapshot();
    const selected = original ?? postCandidate(live);
    if (
      !valid ||
      !source ||
      !selected ||
      latestChoice.current !== choice ||
      !sameBookDocument(source.exact, selected.exact) ||
      !controller.current() ||
      !controller.canBindChapterLanguage() ||
      controller.hasUnresolvedCommand() ||
      live.operation ||
      live.issue?.kind === 'stale' ||
      live.structure?.catalogueId !== structure?.catalogueId ||
      live.structure?.revision !== basis
    )
      return;
    setSending(true);
    const result = await controller.organize({
      kind: 'bind-language',
      occurrenceId,
      language,
      title: title.trim(),
      document: source.exact,
      makeDefault,
    });
    setSending(false);
    if (result) onSaved();
  }

  function keepLanguage() {
    setRemoval(null);
    reviewButton.current?.focus();
  }

  function reviewRemoval() {
    if (removalChapter) return keepLanguage();
    if (!canRemove || !structure) return;
    setRemoval({
      controller,
      catalogueId: structure.catalogueId,
      revision: structure.revision,
      occurrenceId,
      language,
      editorGeneration: state.selected?.editorGeneration ?? null,
      savedVersion: state.selected?.source.revision.exact ?? null,
      inspectedVersion: state.inspectedVersion,
    });
  }

  async function removeLanguage() {
    const live = controller.snapshot();
    if (
      !removal ||
      !removalChapter ||
      !canRemove ||
      !controller.current() ||
      !controller.canBindChapterLanguage() ||
      live.operation ||
      controller.hasUnresolvedCommand() ||
      !reviewedChapter(removal, controller, occurrenceId, live)
    )
      return;
    setRemoval(null);
    setSending(true);
    const result = await controller.organize({ kind: 'remove-language', occurrenceId, language: removal.language });
    setSending(false);
    if (result) onSaved();
  }

  if (!controller.current()) return <p role="status">{m.studio_books_ended({}, options)}</p>;
  return (
    <form
      className="studio-stack"
      aria-label={m.studio_book_language_heading({}, options)}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h3>{m.studio_book_language_heading({}, options)}</h3>
      <p className="studio-help">
        {originalBook ? m.arc_webt_language_help({}, options) : m.studio_book_language_help({}, options)}
      </p>
      {chapter ? <p>{chapter.title}</p> : null}
      {originalBook ? (
        <div className="studio-action-row">
          <Button
            type="button"
            variant="outline"
            aria-expanded={choice === 'browse'}
            disabled={!allowed || changed || !!removalChapter}
            onClick={() => choose(choice === 'browse' ? beforeBrowse.current : 'browse')}
          >
            {manuscriptCopy[locale].chapters}
          </Button>
          {choice !== 'post' && postCandidate(state) ? (
            <Button
              type="button"
              variant="outline"
              disabled={!allowed || changed || !!removalChapter}
              onClick={() => choose('post')}
            >
              {m.studio_root_append_post({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {choice === 'browse' && originalBook && basis && allowed && !changed ? (
        <ChapterDraftVersions controller={controller} owner={originalBook} basis={basis} onChoose={choose} />
      ) : null}
      {source ? (
        <section aria-label={m.studio_book_language_source({}, options)} className="studio-stack">
          <h4>{m.studio_book_language_source({}, options)}</h4>
          <p>{source.title}</p>
          <p className="studio-help">
            {original?.historical || (post && state.historical && sameExact(state.historical.exact, post.exact))
              ? m.studio_book_language_historical({}, options)
              : m.studio_book_language_saved({}, options)}
          </p>
          <ExactVersionDetails exact={source.exact} />
        </section>
      ) : choice === 'post' ? (
        <p role="status">{m.studio_book_language_choose({}, options)}</p>
      ) : null}
      {consentFailure === sourceKey && sourceKey ? (
        <div className="studio-stack">
          <p role="status">{m.studio_source_consent_unavailable({}, options)}</p>
          <Button
            type="button"
            variant="outline"
            disabled={!active || busy || unresolved}
            onClick={() => setConsentRetry((value) => value + 1)}
          >
            {m.correction_retry({}, options)}
          </Button>
        </div>
      ) : null}
      {consentVisit ? (
        <HostedSourceConsentView
          visit={consentVisit}
          bookTitle={controller.input.title}
          locale={locale}
          disabled={!active || busy || unresolved}
        />
      ) : null}
      <Field>
        <FieldLabel htmlFor={`${id}-language`}>{m.studio_book_language_key({}, options)}</FieldLabel>
        <Input
          id={`${id}-language`}
          value={language}
          maxLength={MAX_LANGUAGE_KEY_LENGTH}
          disabled={!allowed || changed || !!removalChapter}
          autoComplete="off"
          onChange={(event) => {
            setLanguage(event.target.value);
            onDirty();
          }}
          onBlur={() => {
            const value = canonicalLanguageKey(language);
            if (value) setLanguage(value);
          }}
        />
        <FieldDescription>{m.studio_book_language_key_help({}, options)}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-title`}>{m.studio_book_language_title({}, options)}</FieldLabel>
        <Input
          id={`${id}-title`}
          value={title}
          maxLength={512}
          disabled={!allowed || changed || !!removalChapter}
          onChange={(event) => {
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
          className="h-auto min-h-7 whitespace-normal"
          aria-pressed={makeDefault}
          disabled={!allowed || changed || !canonicalDefault || !!removalChapter}
          onClick={() => {
            setMakeDefault((value) => !value);
            onDirty();
          }}
        >
          {m.studio_book_language_default({}, options)}
        </Button>
        <p className="studio-help">{m.studio_book_language_default_help({}, options)}</p>
      </div>
      {changed ? <p role="status">{m.studio_book_language_changed({}, options)}</p> : null}
      {unresolved && !busy ? (
        <div className="studio-stack">
          <p role="status">{m.studio_book_language_uncertain({}, options)}</p>
          <Button
            type="button"
            variant="outline"
            disabled={!active}
            onClick={async () => {
              if (await controller.retry()) onSaved();
            }}
          >
            {m.studio_book_language_retry({}, options)}
          </Button>
        </div>
      ) : null}
      <div className="studio-action-row">
        <Button type="submit" disabled={!valid}>
          {busy ? m.studio_book_language_sending({}, options) : m.studio_book_language_bind({}, options)}
        </Button>
        <Button
          ref={reviewButton}
          type="button"
          variant="outline"
          aria-expanded={!!removalChapter}
          aria-controls={removalChapter ? `${id}-removal` : undefined}
          disabled={!canRemove}
          onClick={reviewRemoval}
        >
          {removalCopy.review}
        </Button>
        <Button type="button" variant="outline" disabled={busy || unresolved || consentBusy} onClick={onCancel}>
          {m.action_cancel({}, options)}
        </Button>
      </div>
      {removalChapter && removal ? (
        <section id={`${id}-removal`} aria-labelledby={`${id}-removal-heading`} className="studio-stack">
          <h4 id={`${id}-removal-heading`}>{removalCopy.heading}</h4>
          <p>
            {removalChapter.title} · <bdi>{removal.language}</bdi>
          </p>
          <div className="studio-action-row">
            <Button type="button" variant="destructive" disabled={!canRemove} onClick={() => void removeLanguage()}>
              {removalCopy.confirm}
            </Button>
            <Button type="button" variant="outline" onClick={keepLanguage}>
              {removalCopy.keep}
            </Button>
          </div>
        </section>
      ) : null}
      <p className="studio-help">{m.studio_book_language_private({}, options)}</p>
    </form>
  );
}
