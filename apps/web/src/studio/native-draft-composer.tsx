import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { RealmPicker, RealmName, type RealmChoice, type RealmPickerSource } from '../community/realm-picker';
import { searchSubjectChoices } from '../subject/choice-search';
import { coverSrc } from '../media/cover-src';
import { ResourceIdentifier } from '../resource-identifier';
import type { ArticlePublicationPresentation } from './publication-body';
import { WritingTitle } from './writing-title';
import { DraftPanel, useDraftTools } from '../editor/draft-tools';
import { writingControlsCopy } from './writing-controls-copy';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import { fromPlainText, hasDocumentContent, type DocumentSnapshot } from '@rezics/document';
import { FormFields } from '@rezics/ui/form-layout';
import { PreferredRichTextEditor as RichTextEditor } from '../editor/preferred-rich-text-editor';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { Eye, PenLine } from 'lucide-react';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PostReadingBody } from '../threads/post-reading-body';
import { studioBlocksEditor } from './blocks-editor';
import type { NativeDraftCreate, PublicationReview, StudioSelection } from './contract';
import type { StudioController } from './controller';
import { previewStudioExtension, StudioDraftPreview } from './draft-preview';
import { workspaceEditorLabels } from './workspace-language';
import { useAuthoringSelection } from './workbench-region';

type DraftForm = {
  realm: RealmChoice | null;
  title: string;
  body: DocumentSnapshot;
  licence: string;
  subjects: EntityPickerSubject[];
  media: string;
  snapshot: 'ready' | 'pending' | 'invalid';
  snapshotGeneration: number;
  version: number;
};
export type DraftChoices = { realms?: RealmPickerSource; subjects?: EntityPickerSearch };
type Submission = Pick<DraftForm, 'version' | 'title' | 'realm' | 'subjects'>;
export type DraftPresentation = (review: PublicationReview) => ArticlePublicationPresentation;

/** Local search hints stay outside the submitted command and only apply to the acknowledged opening. */
function createdPresentation(submitted: Submission, selection: StudioSelection): DraftPresentation {
  const { postId } = selection.revision.exact;
  const boardId = selection.native?.boardId;
  const { realm, subjects } = submitted;
  return (review) => {
    if (
      !boardId ||
      review.target.kind !== 'article' ||
      review.target.document.postId !== postId ||
      review.articleSnapshot?.boardId !== boardId
    )
      return {};
    const ids = review.articleSnapshot.subjectIds;
    return {
      ...(realm ? { selectedRealm: realm } : {}),
      subjectLabels: Object.fromEntries(
        subjects.filter((item) => item.title && ids.includes(item.id)).map((item) => [item.id, item.title]),
      ),
    };
  };
}
// Each view entry owns a visit, so callbacks from an earlier preview cannot revive on return.
type DraftView = { mode: 'write' | 'preview' };

function emptyForm(): DraftForm {
  return {
    realm: null,
    title: '',
    body: fromPlainText('', 'blocks'),
    licence: 'LicenseRef-rezics-terms',
    subjects: [],
    media: '',
    snapshot: 'ready',
    snapshotGeneration: 0,
    version: 0,
  };
}

/** One unsent document. The controller owns every sent intent and its explicit replay. */
export function NativeDraftComposer({
  controller,
  viewer,
  choices,
  onAcknowledged,
  active,
  disabled,
  onDepartureRiskChange,
  onCommandPendingChange,
  onCreated,
}: {
  viewer: string | null;
  choices?: DraftChoices | undefined;
  onAcknowledged: (labels: DraftPresentation) => void;
  controller: StudioController;
  active: boolean;
  disabled: boolean;
  onDepartureRiskChange: (atRisk: boolean) => void;
  onCommandPendingChange: (pending: boolean) => void;
  onCreated: () => void;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const [form, setForm] = useState(emptyForm);
  const [editingRealm, setEditingRealm] = useState(false);
  const [overLimit, setOverLimit] = useState(false);
  const attached = useMemo(() => controller.documentMediaIds(form.body), [controller, form.body]);
  // The ref points at the same immutable form, allowing synchronous snapshot invalidation before React renders.
  const currentForm = useRef(form);
  const currentController = useRef(controller);
  currentController.current = controller;
  const activeCanvas = useRef(active);
  activeCanvas.current = active;
  const [submission, setSubmission] = useState<Submission | null>(null);
  const submitted = useRef<Submission | null>(null);
  const [generation, setGeneration] = useState(0);
  const editorGeneration = useRef(0);
  const [view, setView] = useState<DraftView>({ mode: 'write' });
  const currentView = useRef(view);
  const [discard, setDiscard] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retained, setRetained] = useState(false);
  const mounted = useRef(false);
  const formElement = useRef<HTMLFormElement>(null);
  const titleElement = useRef<HTMLTextAreaElement>(null);
  const writingCanvas = useRef<HTMLDivElement>(null);
  const licence = useRef<HTMLInputElement>(null);
  const authoringSelection = useAuthoringSelection(writingCanvas, String(generation));
  const [restoreSelection, setRestoreSelection] = useState(false);
  const previouslyActive = useRef(active);
  const id = useId();
  const locale = getLocale();
  const options = { locale };
  const controls = writingControlsCopy(locale);
  const tools = useDraftTools(controls.properties, String(generation), () => authoringSelection.restore());
  const labels = useMemo(() => workspaceEditorLabels(locale), [locale]);
  const ownsCommand = submission !== null;
  const editingBlocked = disabled && !ownsCommand;
  const atRisk = form.version !== 0 || ownsCommand;
  const previewReady = form.snapshot === 'ready' && hasDocumentContent(form.body);
  const ready =
    !disabled &&
    !ownsCommand &&
    !editingRealm &&
    (form.realm === null || form.realm.viewer === viewer) &&
    previewReady &&
    Boolean(form.title.trim());
  // Metadata edits keep the reader in place. Every structured snapshot lifecycle, including equal bytes,
  // replaces it. The identity describes only this unsent visit; it makes no persisted revision claim.
  const readerIdentity = useMemo(
    () => ({}),
    [controller, active, view, form.body, form.snapshotGeneration, generation, locale],
  );
  const previewVisitKey = `studio-unsent:${id}:${generation}:${form.snapshotGeneration}:${locale}`;
  const isReaderCurrent = () => {
    const live = currentForm.current;
    return (
      current() &&
      activeCanvas.current &&
      view.mode === 'preview' &&
      currentView.current === view &&
      live.body === form.body &&
      live.snapshotGeneration === form.snapshotGeneration &&
      live.snapshot === 'ready'
    );
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    onDepartureRiskChange(atRisk);
    return () => onDepartureRiskChange(false);
  }, [atRisk, onDepartureRiskChange]);
  useEffect(() => {
    onCommandPendingChange(ownsCommand);
    return () => onCommandPendingChange(false);
  }, [ownsCommand, onCommandPendingChange]);
  useEffect(() => {
    const attempt = submitted.current;
    if (!attempt || state.operation || !controller.current()) return;
    if (state.result === 'native-created') {
      submitted.current = null;
      setSubmission(null);
      if (state.selected) onAcknowledged(createdPresentation(attempt, state.selected.source));
      // An acknowledgement belongs to the submitted form version, including its snapshot lifecycle.
      if (currentForm.current.version === attempt.version) {
        reset();
        onCreated();
      } else setRetained(true);
    } else if (state.issue && !controller.hasUnresolvedCommand()) {
      // A replay can also finish with a definite rejection. Keep the working document editable.
      submitted.current = null;
      setSubmission(null);
      setFailed(true);
    }
  }, [controller, state.operation, state.result, state.issue, state.selected, onCreated, onAcknowledged]);

  useLayoutEffect(() => {
    const returning = active && !previouslyActive.current;
    previouslyActive.current = active;
    if (!active || view.mode !== 'write' || (!restoreSelection && !returning)) return;
    authoringSelection.restore();
    setRestoreSelection(false);
  }, [active, view, restoreSelection, authoringSelection]);

  function current() {
    return (
      mounted.current &&
      currentController.current === controller &&
      controller.current() &&
      getLocale() === locale &&
      editorGeneration.current === generation
    );
  }
  function changeView(mode: DraftView['mode']) {
    if (currentView.current.mode === mode) return;
    const next = { mode };
    currentView.current = next;
    setView(next);
    if (mode === 'write') setRestoreSelection(true);
  }
  function update(patch: Partial<DraftForm>) {
    if (!current()) return;
    const previous = currentForm.current;
    const next = {
      ...previous,
      ...patch,
      version: previous.version + 1,
      snapshotGeneration: previous.snapshotGeneration + (patch.snapshot === undefined ? 0 : 1),
    };
    currentForm.current = next;
    setForm(next);
  }
  function reset() {
    const next = emptyForm();
    setOverLimit(false);
    setEditingRealm(false);
    currentForm.current = next;
    setForm(next);
    editorGeneration.current++;
    setGeneration(editorGeneration.current);
    changeView('write');
    setDiscard(false);
    setFailed(false);
    setRetained(false);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const draft = currentForm.current;
    if (!current() || !activeCanvas.current || disabled || submitted.current || draft.snapshot !== 'ready') return;
    if (!draft.title.trim() || !hasDocumentContent(draft.body)) return;
    if (!draft.licence.trim()) {
      tools.show();
      licence.current?.focus();
      return;
    }
    if (editingRealm || (draft.realm && draft.realm.viewer !== viewer)) return;
    const placeId = draft.realm?.realmId ?? PAGE_GLOBAL_CONTEXT;
    const command: NativeDraftCreate = {
      placeId,
      title: draft.title,
      body: draft.body,
      licence: draft.licence,
      subjectIds: draft.subjects.map((subject) => subject.id),
      mediaIds: [
        ...new Set([...controller.documentMediaIds(draft.body), ...draft.media.split(/[\s,]+/).filter(Boolean)]),
      ],
    };
    const attempt: Submission = {
      version: draft.version,
      title: draft.title,
      realm: draft.realm,
      subjects: draft.subjects,
    };
    submitted.current = attempt;
    setSubmission(attempt);
    setFailed(false);
    setRetained(false);
    setDiscard(false);
    await controller.createNativeDraft(command);
    if (!current() || submitted.current !== attempt) return;
    if (!controller.hasUnresolvedCommand() && controller.snapshot().result !== 'native-created') {
      submitted.current = null;
      setSubmission(null);
      setFailed(true);
    }
  }
  return (
    <form
      ref={formElement}
      className="studio-native-create studio-stack w-full max-w-3xl"
      onSubmit={(event) => void submit(event)}
      onKeyDown={(event) => {
        // The workspace shortcut saves an acknowledged selection; this form has its own private create action.
        if (
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          event.nativeEvent.keyCode !== 229 &&
          (event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          !event.shiftKey &&
          event.key.toLowerCase() === 's' &&
          (event.target instanceof HTMLInputElement || event.target instanceof window.HTMLTextAreaElement) &&
          event.target.form === event.currentTarget
        ) {
          event.preventDefault();
          event.stopPropagation();
          formElement.current?.requestSubmit();
        }
      }}
      aria-labelledby={`${id}-heading`}
      aria-describedby={`${id}-privacy`}
      onBlurCapture={(event) => authoringSelection.remember(event.target)}
    >
      <header>
        <h2 id={`${id}-heading`} className="sr-only">
          {m.studio_account_create({}, options)}
        </h2>
        <p id={`${id}-privacy`} className="studio-help">
          {m.studio_workspace_private_help({}, options)}
        </p>
      </header>
      <div className="studio-document-toolbar">
        <ActionBar label={m.studio_account_create({}, options)} className="py-1!">
          {atRisk && !(view.mode === 'preview' && previewReady) && (!ownsCommand || form.snapshot !== 'ready') ? (
            <p className="studio-help min-w-0 flex-[1_1_4.75rem] max-sm:text-xs!" role="status">
              {form.snapshot === 'invalid'
                ? m.studio_workspace_snapshot_error({}, options)
                : form.snapshot === 'pending'
                  ? m.studio_workspace_snapshot_pending({}, options)
                  : m.studio_workspace_unsaved({}, options)}
            </p>
          ) : null}
          {form.realm && !tools.panel.open && (
            <span className="min-w-0 truncate text-sm">
              <RealmName choice={form.realm} />
            </span>
          )}
          <div className="ms-auto flex min-w-0 items-center gap-1">
            {tools.trigger}
            <ToolbarButton
              compact
              icon={view.mode === 'preview' ? <PenLine /> : <Eye />}
              className="max-sm:min-h-11 max-sm:min-w-11"
              label={
                view.mode === 'preview'
                  ? m.studio_workspace_write({}, options)
                  : m.studio_workspace_preview({}, options)
              }
              disabled={view.mode === 'write' && !previewReady}
              onClick={() => {
                if (!current()) return;
                const live = currentForm.current;
                if (view.mode === 'preview') changeView('write');
                else if (live.snapshot === 'ready' && hasDocumentContent(live.body)) changeView('preview');
              }}
            />
            <Button className="ui-control h-auto min-w-0 whitespace-normal" type="submit" disabled={!ready}>
              {m.studio_account_create({}, options)}
            </Button>
          </div>
        </ActionBar>
        <div hidden={view.mode !== 'write'}>{tools.ribbon}</div>
      </div>
      {submission ? (
        <section
          className="studio-stack min-w-0 border-t border-border pt-4"
          aria-label={m.studio_native_submitted({}, options)}
          aria-live="polite"
        >
          <p>
            {state.operation === 'native-create'
              ? m.studio_workspace_creating({}, options)
              : m.studio_native_replay_help({}, options)}
          </p>
          <dl className="grid min-w-0 gap-4 border-t border-border pt-3 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">{m.studio_account_title({}, options)}</dt>
              <dd className="[overflow-wrap:anywhere]">{submission.title}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">{m.studio_account_review_destination({}, options)}</dt>
              <dd className="[overflow-wrap:anywhere]">
                {submission.realm ? <RealmName choice={submission.realm} /> : m.ctxw_global({}, options)}
              </dd>
            </div>
          </dl>
          {form.version !== submission.version ? <p>{m.studio_native_later_edits({}, options)}</p> : null}
          {state.issue && controller.hasUnresolvedCommand() ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={Boolean(state.operation)}
              onClick={() => void controller.retry()}
            >
              {m.studio_native_retry({}, options)}
            </Button>
          ) : null}
        </section>
      ) : null}
      {failed ? <p role="status">{m.studio_native_failed({}, options)}</p> : null}
      {retained ? <p role="status">{m.studio_native_retained({}, options)}</p> : null}
      <div className="editor-draft-layout">
        <DraftPanel {...tools.panel}>
          <RealmPicker
            key={generation}
            viewer={viewer}
            label={m.studio_account_review_destination({}, options)}
            emptyLabel={m.ctxw_global({}, options)}
            value={form.realm}
            onEditingChange={setEditingRealm}
            onValueChange={(realm) => update({ realm })}
            disabled={editingBlocked}
            source={choices?.realms}
          />

          <FormFields>
            <Field className="min-w-0 gap-2 sm:col-span-2">
              <FieldLabel htmlFor={`${id}-licence`}>{m.own_drafts_licence({}, options)}</FieldLabel>
              <Input
                id={`${id}-licence`}
                ref={licence}
                value={form.licence}
                aria-required
                aria-invalid={!form.licence.trim()}
                aria-describedby={!form.licence.trim() ? id + '-licence-message' : undefined}
                maxLength={128}
                disabled={editingBlocked}
                onChange={(event) => update({ licence: event.target.value })}
              />
              {!form.licence.trim() && (
                <p id={id + '-licence-message'} role="alert" className="text-sm text-destructive">
                  {controls.licenceRequired}
                </p>
              )}
            </Field>
            <Field className="min-w-0 gap-2 sm:col-span-2">
              <span className="text-sm font-medium">{m.own_drafts_subjects({}, options)}</span>
              <EntityPicker
                key={generation}
                multiple
                label={m.own_drafts_subjects({}, options)}
                placeholder={m.subject_lookup_hint({}, options)}
                value={form.subjects}
                search={choices?.subjects ?? searchSubjectChoices}
                src={coverSrc}
                disabled={editingBlocked}
                onValueChange={(subjects) => {
                  setOverLimit(subjects.length > 128);
                  if (subjects.length <= 128) update({ subjects });
                }}
              />
              {overLimit && <p role="alert">{m.thread_discussion_subject_limit({ limit: 128 }, options)}</p>}
            </Field>
            <Field className="min-w-0 gap-2 sm:col-span-2">
              <FieldLabel htmlFor={id + '-media'}>{m.own_drafts_media({}, options)}</FieldLabel>
              {attached.length > 0 && (
                <div className="flex flex-wrap gap-3">
                  {attached.map((value) => (
                    <ResourceIdentifier
                      key={value}
                      value={value}
                      peers={attached}
                      label={m.own_drafts_media({}, options)}
                    />
                  ))}
                </div>
              )}
              <Input
                id={`${id}-media`}
                value={form.media}
                disabled={editingBlocked}
                aria-describedby={`${id}-media-help`}
                onChange={(event) => update({ media: event.target.value })}
              />
              <FieldDescription id={`${id}-media-help`}>{m.studio_account_media_help({}, options)}</FieldDescription>
            </Field>
          </FormFields>

          {discard ? (
            <section className="studio-stack" aria-label={m.studio_native_discard_prompt({}, options)}>
              <p>{m.studio_native_discard_prompt({}, options)}</p>
              <div className="studio-action-row">
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={ownsCommand}
                  onClick={() => {
                    if (!current() || submitted.current) return;
                    reset();
                    titleElement.current?.focus();
                  }}
                >
                  {m.studio_workspace_discard({}, options)}
                </Button>
                <Button className="ui-control" type="button" variant="outline" onClick={() => setDiscard(false)}>
                  {m.studio_workspace_keep_changes({}, options)}
                </Button>
              </div>
            </section>
          ) : (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={!atRisk || ownsCommand || editingBlocked}
              onClick={() => setDiscard(true)}
            >
              {m.studio_workspace_discard_review({}, options)}
            </Button>
          )}
        </DraftPanel>
        <div className="editor-draft-page studio-stack" ref={writingCanvas}>
          <WritingTitle
            ref={titleElement}
            id={`${id}-title`}
            label={m.studio_account_title({}, options)}
            value={form.title}
            required
            maxLength={512}
            disabled={editingBlocked}
            onTitle={(title) => update({ title })}
          />
          {/* Keep the editor mounted across preview so undo and pending snapshot ownership survive. */}
          <section
            hidden={view.mode !== 'write'}
            className="studio-stack"
            aria-label={m.studio_workspace_write_region({}, options)}
          >
            <RichTextEditor
              {...studioBlocksEditor}
              key={generation}
              value={form.body}
              label={m.studio_account_body({}, options)}
              labels={labels}
              lang={locale}
              className="studio-rich-text"
              toolbar="always"
              toolbarHost={tools.toolbarHost}
              placeholder={controls.placeholder}
              disabled={editingBlocked}
              onChange={(body) => update({ body, snapshot: 'ready' })}
              onSnapshotPending={() => update({ snapshot: 'pending' })}
              onSnapshotError={() => update({ snapshot: 'invalid' })}
              onSave={() => formElement.current?.requestSubmit()}
            />
          </section>
          {active && view.mode === 'preview' && previewReady ? (
            <StudioDraftPreview
              heading="h3"
              editingTitle
              title={form.title.trim() || m.own_drafts_no_title({}, options)}
              unsaved
              locale={locale}
            >
              <PostReadingBody
                renderExtension={previewStudioExtension}
                document={form.body}
                locale={locale}
                readerIdentity={readerIdentity}
                isReaderCurrent={isReaderCurrent}
                visitKey={previewVisitKey}
                wideVisitKey={previewVisitKey}
              />
            </StudioDraftPreview>
          ) : null}
        </div>
      </div>
      {disabled && !ownsCommand ? <p className="studio-help">{m.studio_workspace_create_wait({}, options)}</p> : null}
    </form>
  );
}
