import { NativeDisclosure } from '@rezics/ui/native-disclosure';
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
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { PreferredRichTextEditor as RichTextEditor } from '../editor/preferred-rich-text-editor';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PostReadingBody } from '../threads/post-reading-body';
import type { NativeDraftCreate } from './contract';
import type { StudioController } from './controller';
import { StudioDraftPreview } from './draft-preview';
import { workspaceEditorLabels } from './workspace-language';
import { useAuthoringSelection } from './workbench-region';

type DraftForm = {
  placeId: string;
  audienceId: string;
  title: string;
  body: DocumentSnapshot;
  licence: string;
  subjects: string;
  media: string;
  snapshot: 'ready' | 'pending' | 'invalid';
  snapshotGeneration: number;
  version: number;
};
type Submission = { version: number; title: string; placeId: string; audienceId: string };
// Each view entry owns a visit, so callbacks from an earlier preview cannot revive on return.
type DraftView = { mode: 'write' | 'preview' };

function emptyForm(): DraftForm {
  return {
    placeId: '',
    audienceId: '',
    title: '',
    body: fromPlainText('', 'blocks'),
    licence: 'LicenseRef-rezics-terms',
    subjects: '',
    media: '',
    snapshot: 'ready',
    snapshotGeneration: 0,
    version: 0,
  };
}

/** One unsent document. The controller owns every sent intent and its explicit replay. */
export function NativeDraftComposer({
  controller,
  active,
  disabled,
  onDepartureRiskChange,
  onCommandPendingChange,
  onCreated,
}: {
  controller: StudioController;
  active: boolean;
  disabled: boolean;
  onDepartureRiskChange: (atRisk: boolean) => void;
  onCommandPendingChange: (pending: boolean) => void;
  onCreated: () => void;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const [form, setForm] = useState(emptyForm);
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
  const titleElement = useRef<HTMLInputElement>(null);
  const authoringSelection = useAuthoringSelection(formElement, String(generation));
  const [restoreSelection, setRestoreSelection] = useState(false);
  const previouslyActive = useRef(active);
  const id = useId();
  const locale = getLocale();
  const options = { locale };
  const labels = useMemo(() => workspaceEditorLabels(locale), [locale]);
  const ownsCommand = submission !== null;
  const editingBlocked = disabled && !ownsCommand;
  const atRisk = form.version !== 0 || ownsCommand;
  const previewReady = form.snapshot === 'ready' && hasDocumentContent(form.body);
  const ready =
    !disabled &&
    !ownsCommand &&
    previewReady &&
    Boolean(form.title.trim() && form.licence.trim());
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
  }, [controller, state.operation, state.result, state.issue, onCreated]);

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
    if (!draft.title.trim() || !draft.licence.trim() || !hasDocumentContent(draft.body))
      return;
    const placeId = draft.placeId.trim() || PAGE_GLOBAL_CONTEXT;
    const command: NativeDraftCreate = {
      placeId,
      ...(draft.audienceId.trim() ? { audienceId: draft.audienceId.trim() } : {}),
      title: draft.title,
      body: draft.body,
      licence: draft.licence,
      subjectIds: draft.subjects.split(/[\s,]+/).filter(Boolean),
      mediaIds: draft.media.split(/[\s,]+/).filter(Boolean),
    };
    const attempt = { version: draft.version, title: draft.title, placeId, audienceId: draft.audienceId };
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
          event.target instanceof HTMLInputElement &&
          event.target.form === event.currentTarget
        ) {
          event.preventDefault();
          event.stopPropagation();
          formElement.current?.requestSubmit();
        }
      }}
      onInvalidCapture={(event) => {
        const details = (event.target as HTMLElement).closest('details');
        if (details) details.open = true;
      }}
      aria-labelledby={`${id}-heading`}
      aria-describedby={`${id}-privacy`}
      onBlurCapture={(event) => authoringSelection.remember(event.target)}
    >
      <header className="space-y-2">
        <h2 id={`${id}-heading`} className="text-xl font-semibold">
          {m.studio_account_create({}, options)}
        </h2>
        <p className="studio-help">{m.studio_account_intro({}, options)}</p>
        <p id={`${id}-privacy`} className="studio-help">
          {m.studio_workspace_private_help({}, options)}
        </p>
      </header>
      <FormSection>
        <FormFields className="sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`${id}-place`}>{m.studio_account_board({}, options)}</FieldLabel>
            <Input
              id={`${id}-place`}
              value={form.placeId}
              placeholder={m.ctxw_global({}, options)}
              maxLength={128}
              disabled={editingBlocked}
              onChange={(event) => update({ placeId: event.target.value })}
            />
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`${id}-title`}>{m.studio_account_title({}, options)}</FieldLabel>
            <Input
              ref={titleElement}
              id={`${id}-title`}
              value={form.title}
              required
              maxLength={512}
              disabled={editingBlocked}
              onChange={(event) => update({ title: event.target.value })}
            />
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`${id}-audience`}>{m.studio_account_audience({}, options)}</FieldLabel>
            <Input
              id={`${id}-audience`}
              value={form.audienceId}
              maxLength={128}
              disabled={editingBlocked}
              onChange={(event) => update({ audienceId: event.target.value })}
            />
          </Field>
        </FormFields>
      </FormSection>
      <nav className="studio-action-row border-b border-border pb-2" aria-label={m.studio_workspace_views({}, options)}>
        <Button
          type="button"
          variant={view.mode === 'write' ? 'default' : 'outline'}
          aria-pressed={view.mode === 'write'}
          onClick={() => {
            if (current()) changeView('write');
          }}
        >
          {m.studio_workspace_write({}, options)}
        </Button>
        <Button
          type="button"
          variant={view.mode === 'preview' ? 'default' : 'outline'}
          aria-pressed={view.mode === 'preview'}
          disabled={!previewReady}
          onClick={() => {
            const live = currentForm.current;
            if (current() && live.snapshot === 'ready' && hasDocumentContent(live.body)) changeView('preview');
          }}
        >
          {m.studio_workspace_preview({}, options)}
        </Button>
      </nav>
      {/* Keep the editor mounted across preview so undo and pending snapshot ownership survive. */}
      <section
        hidden={view.mode !== 'write'}
        className="studio-stack"
        aria-label={m.studio_workspace_write_region({}, options)}
      >
        <RichTextEditor
          key={generation}
          value={form.body}
          label={m.studio_account_body({}, options)}
          labels={labels}
          lang={locale}
          className="studio-rich-text"
          toolbar="auto"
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
          title={form.title.trim() || m.own_drafts_no_title({}, options)}
          unsaved
          locale={locale}
        >
          <PostReadingBody
            document={form.body}
            locale={locale}
            readerIdentity={readerIdentity}
            isReaderCurrent={isReaderCurrent}
            visitKey={previewVisitKey}
            wideVisitKey={previewVisitKey}
          />
        </StudioDraftPreview>
      ) : null}
      <p className="studio-help" role="status">
        {state.operation && ownsCommand
          ? m.studio_workspace_creating({}, options)
          : ownsCommand && state.issue?.kind === 'uncertain'
            ? m.studio_workspace_failure_uncertain({}, options)
            : form.snapshot === 'invalid'
              ? m.studio_workspace_snapshot_error({}, options)
              : form.snapshot === 'pending'
                ? m.studio_workspace_snapshot_pending({}, options)
                : atRisk
                  ? m.studio_workspace_unsaved({}, options)
                  : m.studio_workspace_private_draft({}, options)}
      </p>
      <NativeDisclosure label={m.studio_native_metadata({}, options)}>
        <FormFields>
          <Field className="min-w-0 gap-2 sm:col-span-2">
            <FieldLabel htmlFor={`${id}-licence`}>{m.own_drafts_licence({}, options)}</FieldLabel>
            <Input
              id={`${id}-licence`}
              value={form.licence}
              required
              maxLength={128}
              disabled={editingBlocked}
              onChange={(event) => update({ licence: event.target.value })}
            />
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`${id}-subjects`}>{m.own_drafts_subjects({}, options)}</FieldLabel>
            <Input
              id={`${id}-subjects`}
              value={form.subjects}
              disabled={editingBlocked}
              aria-describedby={`${id}-subject-help`}
              onChange={(event) => update({ subjects: event.target.value })}
            />
            <FieldDescription id={`${id}-subject-help`}>{m.studio_account_subject_help({}, options)}</FieldDescription>
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`${id}-media`}>{m.own_drafts_media({}, options)}</FieldLabel>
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
      </NativeDisclosure>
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
              <dt className="text-sm text-muted-foreground">{m.studio_account_board({}, options)}</dt>
              <dd className="[overflow-wrap:anywhere]">{submission.placeId === PAGE_GLOBAL_CONTEXT ? m.ctxw_global({}, options) : submission.placeId}
              </dd>
            </div>
            {submission.audienceId ? (
              <div className="min-w-0">
                <dt className="text-sm text-muted-foreground">{m.studio_account_audience({}, options)}</dt>
                <dd className="[overflow-wrap:anywhere]">{submission.audienceId}</dd>
              </div>
            ) : null}
          </dl>
          {form.version !== submission.version ? <p>{m.studio_native_later_edits({}, options)}</p> : null}
          {state.issue && controller.hasUnresolvedCommand() ? (
            <Button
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
      {discard ? (
        <section className="studio-stack" aria-label={m.studio_native_discard_prompt({}, options)}>
          <p>{m.studio_native_discard_prompt({}, options)}</p>
          <div className="studio-action-row">
            <Button
              type="button"
              variant="outline"
              disabled={ownsCommand}
              onClick={() => {
                if (!current() || submitted.current) return;
                reset();
                titleElement.current?.focus({ preventScroll: true });
              }}
            >
              {m.studio_workspace_discard({}, options)}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDiscard(false)}>
              {m.studio_workspace_keep_changes({}, options)}
            </Button>
          </div>
        </section>
      ) : null}
      <FormActions>
        <Button type="submit" disabled={!ready}>
          {m.studio_account_create({}, options)}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!atRisk || ownsCommand || editingBlocked}
          onClick={() => setDiscard(true)}
        >
          {m.studio_workspace_discard_review({}, options)}
        </Button>
      </FormActions>
      {disabled && !ownsCommand ? <p className="studio-help">{m.studio_workspace_create_wait({}, options)}</p> : null}
    </form>
  );
}
