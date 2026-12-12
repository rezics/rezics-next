import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { hasDocumentContent } from '@rezics/document';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldTitle } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { hostedBookHref } from '../books/reader/address';
import { PreferredRichTextEditor } from '../editor/preferred-rich-text-editor';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { atlasEditor } from './atlas-editor';
import { hostedBookNative, hostedDraftPointNative, hostedRootAppendNative } from './hosted-actions';
import {
  sameHostedTarget,
  sameHostedViewer,
  type HostedOwnedBook,
  type HostedBookNative,
  type HostedDraftPointNative,
  type HostedRootAppendNative,
} from './hosted-contract';
import { hostedOwnerBookHref } from './hosted-inventory';
import { manuscriptNative } from './manuscript-actions';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptList, ManuscriptReadOnly, ManuscriptVersions } from './manuscript-editor-history';
import { ManuscriptPaste } from './manuscript-editor-paste';
import { ManuscriptSubjects } from './manuscript-editor-subjects';
import { ManuscriptRecovery } from './manuscript-editor-recovery';
import { manuscriptImagesAvailable, manuscriptUploader, useManuscriptImages } from './manuscript-editor-media';
import {
  ManuscriptEditorVisit,
  validManuscriptTitle,
  type ManuscriptBinding,
  type ManuscriptSelection,
} from './manuscript-editor-visit';
import { workbenchCopy } from './workbench-copy';
import { workspaceEditorLabels } from './workspace-language';

type Props = {
  binding: ManuscriptBinding;
  owner: HostedOwnedBook | undefined;
  selection: ManuscriptSelection;
  current: () => boolean;
  onBack: (refresh: boolean, revisionId?: string) => void;
};
const books: Pick<HostedBookNative, 'readOwn'> & HostedDraftPointNative & HostedRootAppendNative = {
  readOwn: (...args) => hostedBookNative.readOwn(...args),
  appendRootChapter: (...args) => hostedRootAppendNative.appendRootChapter(...args),
  writeDraftPoint: (...args) => hostedDraftPointNative.writeDraftPoint(...args),
};

export function ManuscriptEditor(props: Props) {
  const { binding, selection, current } = props;
  const [visit, setVisit] = useState<ManuscriptEditorVisit>();
  useLayoutEffect(() => {
    const editor = new ManuscriptEditorVisit(selection, binding, { native: manuscriptNative, books }, current);
    setVisit(editor);
    void editor.open();
    return editor.dispose;
  }, [selection, binding, current]);
  if (!visit || visit.selection !== selection) return null;
  return <Editor {...props} visit={visit} />;
}

export function ManuscriptEnded({ locale }: { locale: Locale }) {
  const options = { locale };
  return (
    <div role="alert" className="studio-stack">
      <p>{m.studio_workspace_ended({}, options)}</p>
      <a className="studio-skip" href={localizeHref('/studio?books=1', options)}>
        {m.studio_books_reopen({}, options)}
      </a>
    </div>
  );
}

function BookLinks({ owner, locale }: { owner: HostedOwnedBook; locale: Locale }) {
  const href = hostedOwnerBookHref(owner.item, owner.viewer);
  return (
    <div className="studio-action-row">
      <a className="studio-skip" href={localizeHref(href, { locale })}>
        {manuscriptCopy[locale].openBook}
      </a>
      <a className="studio-skip" href={localizeHref(href + '&points=1', { locale })}>
        {m.studio_draft_point_entry({}, { locale })}
      </a>
    </div>
  );
}

function Editor({ visit, binding, selection, owner, onBack }: Props & { visit: ManuscriptEditorVisit }) {
  const { locale } = binding;
  const options = { locale };
  const copy = manuscriptCopy[locale];
  const id = useId();
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const { phase, saved, working, snapshot, error, review, dirty, uploading } = state;
  const [history, setHistory] = useState(false);
  const [placementTitle, setPlacementTitle] = useState<string>();
  const labels = useMemo(() => workspaceEditorLabels(locale), [locale]);
  const opening = selection.kind !== 'chapter';
  const placement = selection.kind === 'chapter' ? selection.placement : undefined;
  const title = placementTitle ?? placement?.title ?? saved?.title ?? '';
  const alreadyPinned = saved && placement && sameHostedTarget(saved, placement.target);
  const published = saved?.visibility === 'published';
  const sending = phase === 'sending';
  const pending =
    sending || phase === 'preparing' || phase === 'confirming' || phase === 'opening' || phase === 'copying';
  const unresolved = () => ['sending', 'uncertain'].includes(visit.snapshot().phase);
  const busy = phase !== 'editing';
  const stale = error?.kind === 'stale';
  // After a save or visibility change the live document can be newer than the inventory row.
  const currentDocument =
    selection.kind !== 'create' &&
    phase === 'editing' &&
    !error &&
    !history &&
    !dirty &&
    !uploading &&
    !state.copiedFrom &&
    owner?.item.threadId === null &&
    owner.item.catalogueId === selection.catalogueId &&
    sameHostedViewer(owner.viewer, binding.viewer) &&
    saved !== null &&
    saved.catalogueId === selection.catalogueId &&
    (saved.documentId === selection.catalogueId) === opening &&
    saved.revisionId === saved.headRevisionId &&
    saved.authorId === binding.viewer.accountId &&
    visit.isCurrent();
  const readerOpening = currentDocument && opening && published;
  const back = useRef<HTMLButtonElement>(null);
  const reviewPanel = useRef<HTMLElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const completion = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const copyNotice = useRef<HTMLDivElement>(null);
  const imageSource = state.copiedFrom ?? saved;
  const renderImage = useManuscriptImages(
    binding,
    published || state.placementRevision ? null : imageSource,
    visit.isCurrent,
  );
  const placementDirty =
    placementTitle !== undefined && !state.placementRevision && title !== (placement?.title ?? saved?.title);
  const imageUploads = useMemo(
    () => (selection.kind === 'create' ? {} : manuscriptUploader(visit, binding, selection.catalogueId)),
    [visit, binding, selection],
  );
  const leave = () => {
    if (!visit.isCurrent()) return;
    visit.dispose();
    onBack(stale || (placement ? Boolean(state.placementRevision) : state.acknowledged), saved?.revisionId);
  };
  const departure = useAuthoringDeparture(
    () =>
      visit.isCurrent() &&
      (visit.snapshot().dirty || visit.snapshot().uploading || unresolved() || placementDirty),
    unresolved,
    id,
    leave,
    visit.dispose,
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  useLoadingFeedback(pending, pending && !state.acknowledged && !dirty && !saved ? 'cover' : 'activity');
  useEffect(() => {
    if (state.copiedFrom) copyNotice.current?.focus();
  }, [state.copiedFrom]);
  useEffect(() => {
    back.current?.focus();
  }, [visit]);
  useEffect(() => {
    if (phase === 'review') {
      returning.current = true;
      reviewPanel.current?.focus();
    } else if (phase === 'editing' && returning.current) {
      returning.current = false;
      (reviewButton.current ?? back.current)?.focus();
    }
    if (phase === 'created' || phase === 'placed') completion.current?.focus();
  }, [phase]);
  if (phase === 'ended') return <ManuscriptEnded locale={locale} />;
  const heading =
    selection.kind === 'create'
      ? copy.newBook
      : opening
        ? copy.opening
        : saved
          ? workbenchCopy[locale].chapter
          : copy.newChapter;
  const loading = phase === 'opening' || (phase === 'confirming' && !state.acknowledged);
  const done = phase === 'created' || phase === 'placed';
  const editable = !published && !done && !loading && phase !== 'failed-read';
  const recover = editable && !busy && dirty && stale && visit.isCurrent();
  const canReview = saved && !dirty && !uploading && !stale && !alreadyPinned && !done;
  const destination = state.created ?? owner;
  const reviewLabel = opening ? copy.visibility : placement ? copy.reviewPin : m.studio_root_append_review({}, options);
  return (
    <section data-slot="manuscript-editor" className="studio-stack mx-auto w-full max-w-3xl" aria-labelledby={id}>
      <div className="studio-section-heading">
        <h2 id={id}>{heading}</h2>
        {selection.kind === 'create' && state.acknowledged ? (
          <a className="studio-skip" href={localizeHref('/studio?books=1', options)}>
            {m.studio_books_reopen({}, options)}
          </a>
        ) : (
          <Button className="ui-control" type="button" variant="outline" ref={back} onClick={() => departure.requestDiscard(leave)}>
            {placement ? m.studio_point_back_draft({}, options) : copy.close}
          </Button>
        )}
      </div>
      {selection.kind === 'chapter' && owner?.item.threadId === null ? (
        <dl className="grid min-w-0 gap-1 wrap-anywhere text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-3">
          {owner.item.title?.trim() ? (
            <>
              <dt>{copy.title}</dt>
              <dd>{owner.item.title}</dd>
            </>
          ) : null}
          {placement ? (
            <>
              <dt>{m.studio_book_history_occurrence({}, options)}</dt>
              <dd>{placement.title}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {loading ? (
        <div role="status">
          {m.studio_workspace_opening({}, options)}
          <Skeleton className="mt-2 h-10 w-full" />
        </div>
      ) : null}
      {done ? (
        <div tabIndex={-1} ref={completion} className="studio-stack">
          <p role="status">
            {state.created ? m.studio_workspace_saved({}, options) : m.studio_workspace_organized({}, options)}
          </p>
          {state.created ? <h3>{state.created.item.title}</h3> : null}
          {state.placementRevision ? (
            <p className="studio-help">{m.studio_draft_point_head({ revisionId: state.placementRevision }, options)}</p>
          ) : null}
          {state.placementRevision ? <p className="studio-help">{copy.reopen}</p> : null}
          {destination ? <BookLinks owner={destination} locale={locale} /> : null}
        </div>
      ) : null}
      {editable ? (
        <form
          className="studio-stack"
          ref={form}
          hidden={Boolean(review)}
          aria-labelledby={id}
          onSubmit={(event) => {
            event.preventDefault();
            void visit.save();
          }}
          onInvalidCapture={(event) => {
            const disclosure = (event.target as HTMLElement).closest('details');
            if (disclosure) disclosure.open = true;
          }}
        >
          {state.copiedFrom && saved && dirty ? (
            <div role="status" tabIndex={-1} ref={copyNotice} className="studio-stack">
              <p>{m.studio_workspace_restored({}, options)}</p>
              {!stale ? <ManuscriptVersions head={saved} source={state.copiedFrom} locale={locale} /> : null}
            </div>
          ) : null}
          <p className="studio-help">{opening ? m.studio_workspace_private_help({}, options) : copy.saveHelp}</p>
          <Field>
            <FieldLabel htmlFor={id + '-title'}>
              {opening ? copy.title : m.studio_workspace_title({}, options)}
            </FieldLabel>
            <Input
              id={id + '-title'}
              required
              maxLength={512}
              value={working.title}
              disabled={busy}
              aria-invalid={working.title.length > 0 && !validManuscriptTitle(working.title)}
              onChange={(event) => visit.edit({ title: event.target.value })}
            />
            {working.title.length && !validManuscriptTitle(working.title) ? (
              <p role="alert">{copy.titleLimit}</p>
            ) : null}
          </Field>
          <PreferredRichTextEditor
            {...atlasEditor}
            className="studio-rich-text"
            toolbar="auto"
            lang={locale}
            labels={labels}
            label={opening ? m.studio_account_body({}, options) : copy.chapterText}
            value={working.body}
            disabled={busy}
            renderImage={renderImage}
            mediaVisitKey={imageSource?.revisionId}
            {...imageUploads}
            onUploadState={(value) => visit.uploadState(value !== 'ready')}
            onSnapshotPending={() => visit.edit({}, 'pending')}
            onSnapshotError={(raw) => visit.edit({}, 'invalid', raw)}
            onChange={(body) => visit.edit({ body }, 'ready')}
            onSave={() => form.current?.requestSubmit()}
          />
          <NativeDisclosure label={m.studio_native_metadata({}, options)}>
            <div className="studio-stack">
              <Field>
                <FieldLabel htmlFor={id + '-licence'}>{m.own_drafts_licence({}, options)}</FieldLabel>
                <Input
                  id={id + '-licence'}
                  required
                  maxLength={128}
                  value={working.licence}
                  disabled={busy}
                  onChange={(event) => visit.edit({ licence: event.target.value })}
                />
              </Field>
              <Field aria-labelledby={id + '-subjects'}>
                <FieldTitle id={id + '-subjects'}>{m.own_drafts_subjects({}, options)}</FieldTitle>
                <ManuscriptSubjects
                  key={imageSource?.revisionId ?? 'new'}
                  subjectIds={working.subjectIds}
                  locale={locale}
                  current={visit.isCurrent}
                  disabled={busy}
                  onChange={(subjectIds) => {
                    if (visit.snapshot().working.subjectIds === working.subjectIds) visit.edit({ subjectIds });
                  }}
                />
              </Field>
            </div>
          </NativeDisclosure>
          <div className="studio-action-row">
            <Button className="ui-control" type="submit" disabled={!visit.canSave()}>
              {selection.kind === 'create' ? copy.create : m.studio_workspace_save({}, options)}
            </Button>
            <p role="status" className="studio-help">
              {uploading
                ? m.studio_workspace_upload_pending({}, options)
                : snapshot === 'pending'
                  ? m.studio_workspace_snapshot_pending({}, options)
                  : snapshot === 'invalid'
                    ? m.studio_workspace_snapshot_error({}, options)
                    : !working.title.trim() || !hasDocumentContent(working.body)
                      ? copy.required
                      : dirty
                        ? m.studio_workspace_unsaved({}, options)
                        : stale
                          ? null
                          : state.acknowledged && saved && !busy
                            ? m.studio_workspace_saved({}, options)
                            : m.studio_workspace_private_draft({}, options)}
            </p>
          </div>
          {recover ? <ManuscriptRecovery visit={visit} state={state} locale={locale} /> : null}
        </form>
      ) : null}
      {published && !review && !done && saved && phase !== 'failed-read' ? (
        <>
          <div className="studio-action-row">
            <p role="status">{copy.published}</p>
            {readerOpening ? (
              <a
                className="studio-skip"
                href={hostedBookHref(saved.catalogueId, locale, { view: 'opening' })}
                target="_blank"
                rel="noopener"
                onClick={(event) => {
                  if (!visit.isCurrent() || visit.snapshot() !== state) event.preventDefault();
                }}
              >
                {m.rw_studio_read_chapter({ title: copy.opening }, options)}
                <span className="sr-only">
                  {' '}
                  — {saved.title} — {m.books_catalogue_new_tab({}, options)}
                </span>
              </a>
            ) : null}
          </div>
          <ManuscriptReadOnly binding={binding} view={saved} current={visit.isCurrent} />
        </>
      ) : null}
      {saved && !done && !review && phase !== 'failed-read' ? (
        <>
          {!published && !alreadyPinned ? (
            <p className="studio-help">{m.studio_book_history_version_value({ revision: saved.revisionId }, options)}</p>
          ) : null}
          {placement ? (
            <div className="studio-stack">
              <p>{m.studio_book_pinned_version({ revision: placement.target.revisionId }, options)}</p>
              {!alreadyPinned ? <p role="status">{copy.olderPin}</p> : null}
            </div>
          ) : null}
          <div className="studio-action-row">
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={busy}
              aria-expanded={history}
              onClick={() => setHistory(!history)}
            >
              {history ? workbenchCopy[locale].closeHistory : m.studio_workspace_versions({}, options)}
            </Button>
            {currentDocument && !placementDirty && visit.canCopyVersion() ? (
              <ManuscriptPaste key={saved.revisionId} visit={visit} state={state} locale={locale} />
            ) : null}
            {owner && ((opening && state.acknowledged) || stale) ? <BookLinks owner={owner} locale={locale} /> : null}
          </div>
          {opening && state.acknowledged ? <p className="studio-help">{copy.reopen}</p> : null}
          {history ? (
            <ManuscriptList
              key={saved.revisionId}
              kind="history"
              binding={binding}
              catalogueId={saved.catalogueId}
              documentId={saved.documentId}
              pinned={placement?.target}
              head={saved}
              stale={stale}
              observeHistoryHead={visit.observeHistoryHead}
              copyBlocked={
                stale
                  ? copy.stale
                  : uploading
                    ? m.studio_workspace_upload_pending({}, options)
                    : placementDirty || !visit.canCopyVersion()
                      ? m.studio_revision_unsaved({}, options)
                      : undefined
              }
              copyVersion={(source) => {
                if (placementDirty || !visit.canCopyVersion()) return;
                setHistory(false);
                void visit.copyVersion(source, (view, signal) => manuscriptImagesAvailable(binding, view, signal));
              }}
              current={visit.isCurrent}
              denied={visit.dispose}
            />
          ) : null}
          {canReview ? (
            <div className="studio-stack border-t pt-3">
              {!opening ? (
                <Field>
                  <FieldLabel htmlFor={id + '-placement'}>{m.studio_book_placement_title({}, options)}</FieldLabel>
                  <Input
                    id={id + '-placement'}
                    value={title}
                    maxLength={512}
                    disabled={busy}
                    onChange={(event) => setPlacementTitle(event.target.value)}
                  />
                  <p className="studio-help">{m.studio_root_append_title_help({}, options)}</p>
                </Field>
              ) : null}
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={busy || (!opening && !validManuscriptTitle(title))}
                ref={reviewButton}
                onClick={() => {
                  if (selection.kind === 'opening') setHistory(false);
                  void visit.review(title);
                }}
              >
                {reviewLabel}
              </Button>
            </div>
          ) : null}
          {currentDocument && owner && !placement && snapshot === 'ready' ? (
            <a
              className="ui-control inline-flex w-fit items-center text-sm text-destructive underline underline-offset-4"
              href={localizeHref(
                `${hostedOwnerBookHref(owner.item, owner.viewer)}&eraseDocument=${saved.documentId}&eraseRevision=${saved.revisionId}`,
                options,
              )}
              onClick={(event) => {
                if (!visit.isCurrent() || visit.snapshot() !== state) event.preventDefault();
              }}
            >
              {opening ? m.arc_erase_book_review({}, options) : m.arc_erase_chapter_review({}, options)}
            </a>
          ) : null}
        </>
      ) : null}
      {review ? (
        <section ref={reviewPanel} tabIndex={-1} className="studio-stack" aria-label={reviewLabel}>
          <h3>{reviewLabel}</h3>
          {review.kind === 'visibility' ? (
            <p>{review.visibility === 'published' ? copy.publishHelp : copy.withdrawHelp}</p>
          ) : (
            <>
              <p>
                {review.kind === 'append'
                  ? m.studio_root_append_intent({ title: review.title, revisionId: review.expectedRevisionId }, options)
                  : m.studio_point_update_selected({ title: review.title }, options)}
              </p>
              {placement ? (
                <dl className="grid min-w-0 gap-1 wrap-anywhere text-sm">
                  <dt>{m.studio_draft_point_occurrence({}, options)}</dt>
                  <dd>{review.occurrenceId}</dd>
                  <dt>{m.studio_book_history_pinned({}, options)}</dt>
                  <dd>{placement.target.revisionId}</dd>
                </dl>
              ) : null}
              <p className="studio-help">{copy.pinHelp}</p>
            </>
          )}
          <ManuscriptReadOnly binding={binding} view={review.base} current={visit.isCurrent} />
          <div className="studio-action-row">
            <Button className="ui-control" type="button" disabled={phase !== 'review'} onClick={() => void visit.confirm(review)}>
              {review.kind === 'visibility'
                ? review.visibility === 'published'
                  ? copy.publish
                  : copy.withdraw
                : review.kind === 'repin'
                  ? copy.pin
                  : m.studio_root_append_submit({}, options)}
            </Button>
            <Button className="ui-control" type="button" variant="outline" disabled={phase !== 'review'} onClick={visit.cancelReview}>
              {m.action_cancel({}, options)}
            </Button>
          </div>
        </section>
      ) : null}
      {pending && !loading ? (
        <p role="status">
          {phase === 'copying'
            ? m.studio_workspace_reading_version({}, options)
            : phase === 'confirming'
              ? copy.confirming
              : phase === 'preparing'
                ? m.studio_draft_point_loading({}, options)
                : review?.kind === 'visibility'
                  ? review.visibility === 'published'
                    ? m.studio_workspace_publishing({}, options)
                    : m.studio_withdraw_pending({}, options)
                  : review
                    ? m.studio_workspace_saving_outline({}, options)
                    : m.studio_workspace_saving({}, options)}
        </p>
      ) : null}
      {error && !recover ? (
        <div role="alert" className="studio-stack">
          {phase === 'failed-read' && state.acknowledged ? <p>{copy.readback}</p> : null}
          <p>
            {phase === 'uncertain'
              ? m.studio_workspace_failure_uncertain({}, options)
              : stale
                ? dirty
                  ? m.studio_workspace_failure_stale({}, options)
                  : copy.stale
                : error.message || m.studio_workspace_failure_unavailable({}, options)}
          </p>
          {phase === 'failed-read' && stale && owner ? <BookLinks owner={owner} locale={locale} /> : null}
          {phase === 'uncertain' || (phase === 'failed-read' && !stale) ? (
            <Button className="ui-control" type="button" variant="outline" onClick={() => void visit.retry()}>
              {phase === 'uncertain' ? m.studio_workspace_retry({}, options) : m.studio_workspace_reload({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
