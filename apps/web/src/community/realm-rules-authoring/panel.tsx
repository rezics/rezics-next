import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { isRealmRulesDocument } from '@rezics/document/realm-rules';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeUrl } from '../../paraglide/runtime.js';
import { DocumentBody } from '../../document-body';
import { ResourceIdentifier } from '../../resource-identifier';
import { DocumentReportChoices, ReportChoices } from './report-choices';
import { draftFetch, InlinePostEditor, PostComposer } from '../../threads/composer';
import { revisePost } from '../../threads/actions';
import type { RealmAppearanceCallerLifetime } from '../realm-appearance-caller-lifetime';
import type {
  RealmAppearanceAdapter,
  RealmAppearanceSelection,
  RealmAppearanceSnapshot,
  RealmAppearanceState,
} from '../realm-presentation';
import {
  rulesLanguage,
  rulesLicence,
  type PublishedRulesRevision,
  type RulesAuthoringRead,
  type RulesAuthoringResponse,
} from './contract';

const emptyOpening = fromPlainText('', 'text');
type Control = Readonly<{
  getSnapshot: () => RealmAppearanceState;
  choose: (slot: 'rules', selection: RealmAppearanceSelection) => void;
  save: () => Promise<void>;
  refresh: () => Promise<void>;
  reviewConflict: (options?: { resetDraft?: boolean }) => void;
}>;
type Mode = 'closed' | 'create' | 'edit' | 'review';

function exactHref(postId: string, revisionId: string) {
  return localizeUrl(new URL(`/posts/${postId}/revisions/${revisionId}`, 'https://rezics.local')).pathname;
}

function rulesReadLabel(current: RulesAuthoringResponse['current']): string {
  switch (current.state) {
    case 'none':
      return m.realm_appearance_no_rules();
    case 'erased':
      return m.realm_rules_authoring_current_erased();
    case 'concealed':
      return m.realm_rules_authoring_current_concealed();
    case 'unavailable':
      return m.realm_appearance_rules_unavailable();
    case 'available':
      return current.title ?? m.realm_rules_authoring_title_unknown();
  }
}

function sameReference(
  left: { postId: string; revisionId: string } | null | undefined,
  right: { postId: string; revisionId: string } | null | undefined,
) {
  return left?.postId === right?.postId && left?.revisionId === right?.revisionId;
}

type RulesReference = { postId: string; revisionId: string };

function ReferenceIds({
  reference,
  other,
}: {
  reference: RulesReference | null;
  other?: RulesReference | null | undefined;
}) {
  if (!reference) return <p>{m.realm_appearance_no_rules()}</p>;
  return (
    <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 text-sm">
      <dt>{m.exact_revision_post()}</dt>
      <dd>
        <ResourceIdentifier value={reference.postId} peers={other ? [other.postId] : []} />
      </dd>
      <dt>{m.realm_rules_authoring_revision()}</dt>
      <dd>
        <ResourceIdentifier value={reference.revisionId} peers={other ? [other.revisionId] : []} />
      </dd>
    </dl>
  );
}

function CurrentRules({
  current,
  selectionChanged,
}: {
  selectionChanged: boolean;
  current: Extract<RulesAuthoringResponse['current'], { state: 'available' }>;
}) {
  return (
    <div className="min-w-0 space-y-3 rounded-xl bg-muted p-4" data-current-rules>
      <div lang={current.language ?? undefined} className="max-h-96 min-w-0 overflow-auto break-words">
        <DocumentBody
          document={current.body}
          locale={getLocale()}
          renderImage={() => <span>{m.realm_rules_authoring_image_unavailable()}</span>}
        />
      </div>
      <dl className="grid min-w-0 gap-x-3 gap-y-1 border-t border-border pt-3 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
        <dt>{m.realm_rules_authoring_author()}</dt>
        <dd className="min-w-0">
          <ResourceIdentifier value={current.authorId} />
        </dd>
        <dt>{m.thread_history_licence()}</dt>
        <dd className="break-words">{current.licence}</dd>
        <dt>{m.realm_rules_authoring_language()}</dt>
        <dd>{current.language ?? m.realm_rules_authoring_language_unknown()}</dd>
      </dl>
      {selectionChanged && (
        <a
          className="text-sm text-primary underline"
          href={exactHref(current.reference.postId, current.reference.revisionId)}
        >
          {m.realm_rules_authoring_attached()}
        </a>
      )}
    </div>
  );
}

export function RealmRulesAuthoringPanel({
  realmId,
  snapshot,
  state,
  adapter,
  control,
  lifetime,
  onModeChange,
  onAttached,
  selectionChanged = false,
  comparedRules,
  settingsPending = false,
  active = true,
}: {
  realmId: string;
  snapshot: RealmAppearanceSnapshot;
  state: RealmAppearanceState;
  adapter: RealmAppearanceAdapter;
  control: Control;
  lifetime?: RealmAppearanceCallerLifetime;
  onModeChange: (active: boolean) => void;
  onAttached?: () => void;
  selectionChanged?: boolean;
  comparedRules?: RulesReference | null;
  settingsPending?: boolean;
  active?: boolean;
}) {
  const ids = useId();
  const [prepared, setPrepared] = useState<RulesAuthoringRead | null>(null);
  const [reload, setReload] = useState(0);
  const [mode, setMode] = useState<Mode>('closed');
  const [createKey, setCreateKey] = useState(() => crypto.randomUUID());
  const [attribution, setAttribution] = useState(false);
  const [published, setPublished] = useState<PublishedRulesRevision | null>(null);
  const [candidateReadingOpen, setCandidateReadingOpen] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [attachOutcome, setAttachOutcome] = useState<'none' | 'conflict' | 'uncertain' | 'denied' | 'unavailable'>(
    'none',
  );
  const [confirmExit, setConfirmExit] = useState(false);
  const [editKey, setEditKey] = useState('');
  const activeRead = useRef<AbortController | null>(null);
  const readGeneration = useRef(0);
  const createButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const returnToReview = useRef<HTMLButtonElement>(null);
  const stayButton = useRef<HTMLButtonElement>(null);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const returnToEdit = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement | null>(null);
  const focusGeneration = useRef(0);
  const reviewFocusGeneration = useRef<number | null>(null);
  const current = prepared?.kind === 'ready' ? prepared.value.current : null;
  const canAttach = prepared?.kind === 'ready' && prepared.value.actions.attach.state === 'allowed';
  const editAdvice = prepared?.kind === 'ready' ? prepared.value.actions.edit.state : 'unavailable';
  const attachedReference = state.read.kind === 'ready' ? state.read.snapshot.presentation.rules : null;
  const candidateAttached = Boolean(published && sameReference(published, attachedReference));
  const pendingCandidate = Boolean(
    published &&
    (!candidateAttached ||
      attachOutcome === 'conflict' ||
      attachOutcome === 'uncertain' ||
      attachOutcome === 'unavailable'),
  );
  const head = snapshot.head;
  const createPermitted =
    prepared?.kind === 'ready' &&
    prepared.value.realm.realmId === realmId &&
    prepared.value.realm.head === head &&
    prepared.value.actions.create.state === 'allowed' &&
    Boolean(adapter.publishRules);
  const previousHead = useRef(head);

  useEffect(() => {
    const controller = new AbortController();
    const generation = ++readGeneration.current;
    activeRead.current?.abort();
    activeRead.current = controller;
    setPrepared(null);
    if (!active) return;
    const read = async () => {
      if (typeof document !== 'undefined' && (document.visibilityState === 'hidden' || navigator.onLine === false))
        await nextVisibleRead(controller.signal);
      if (
        controller.signal.aborted ||
        generation !== readGeneration.current ||
        (lifetime && (!lifetime.current() || lifetime.realmId !== realmId)) ||
        !adapter.prepareRules
      )
        return { kind: 'unavailable' as const };
      return adapter.prepareRules(realmId, controller.signal);
    };
    void read()
      .catch(() => ({ kind: 'unavailable' }) as const)
      .then((next) => {
        if (
          controller.signal.aborted ||
          generation !== readGeneration.current ||
          (lifetime && (!lifetime.current() || lifetime.realmId !== realmId))
        )
          return;
        setPrepared(next);
      });
    return () => {
      controller.abort();
      if (generation === readGeneration.current) readGeneration.current++;
    };
  }, [active, adapter, head, lifetime, realmId, reload]);

  useLayoutEffect(() => {
    if (mode === 'create' || mode === 'edit') editorHeading.current?.focus();
    if (mode === 'closed' && document.activeElement === document.body) returnToReview.current?.focus();
    if (mode === 'closed' && returnToEdit.current) {
      returnToEdit.current = false;
      editButton.current?.focus();
    }
  }, [mode]);
  useLayoutEffect(() => {
    if (mode !== 'review') return;
    if (reviewFocusGeneration.current === focusGeneration.current) reviewHeading.current?.focus();
    reviewFocusGeneration.current = null;
  }, [mode, published]);
  useEffect(() => {
    const recordFocus = () => {
      focusGeneration.current++;
    };
    document.addEventListener('focusin', recordFocus, true);
    return () => document.removeEventListener('focusin', recordFocus, true);
  }, []);
  useEffect(() => onModeChange(mode !== 'closed'), [mode, onModeChange]);
  useEffect(() => {
    if (previousHead.current === head) return;
    previousHead.current = head;
    if (mode === 'create' || mode === 'edit') {
      setMode('closed');
      setConfirmExit(false);
      setAttribution(false);
      setCreateKey(crypto.randomUUID());
      setEditKey('');
    }
  }, [head, mode]);

  // A completed comparison in the ordinary settings editor also retires the pending review.
  useLayoutEffect(() => {
    if (
      mode === 'closed' &&
      state.phase === 'idle' &&
      !state.attempt &&
      (attachOutcome === 'conflict' || attachOutcome === 'uncertain')
    )
      setAttachOutcome('none');
  }, [mode, state.phase, state.attempt, attachOutcome]);

  // A deferred post can also be adopted through the ordinary revision chooser.
  useLayoutEffect(() => {
    if (mode !== 'closed' || !candidateAttached || state.phase !== 'saved') return;
    setPublished(null);
    setCandidateReadingOpen(false);
    setAttachOutcome('none');
    if (document.activeElement === document.body) onAttached?.();
  }, [mode, candidateAttached, state.phase, onAttached]);

  function beginCreate() {
    if (settingsPending || (lifetime && !lifetime.current())) return;
    reviewFocusGeneration.current = null;
    setPublished(null);
    setCandidateReadingOpen(false);
    setAttachOutcome('none');
    setAttribution(false);
    setCreateKey(crypto.randomUUID());
    setMode('create');
  }

  function beginEdit() {
    if (settingsPending || !readable || editAdvice !== 'allowed' || (lifetime && !lifetime.current())) return;
    reviewFocusGeneration.current = null;
    setPublished(null);
    setCandidateReadingOpen(false);
    setAttachOutcome('none');
    setEditKey(crypto.randomUUID());
    setMode('edit');
  }

  function finishAttachment() {
    setPublished(null);
    setCandidateReadingOpen(false);
    setAttachOutcome('none');
    setMode('closed');
    if (reviewFocusGeneration.current === focusGeneration.current) onAttached?.();
    reviewFocusGeneration.current = null;
  }

  function applyAttachmentOutcome() {
    const after = control.getSnapshot();
    if (after.phase === 'saved') finishAttachment();
    else if (after.phase === 'conflict') setAttachOutcome('conflict');
    else if (after.phase === 'uncertain' || after.attempt) setAttachOutcome('uncertain');
    else setAttachOutcome(after.notice === 'denied' ? 'denied' : 'unavailable');
    if (after.phase === 'saved') setReload((value) => value + 1);
  }

  async function attachExactRevision() {
    if (!active || !published || !canAttach || !matches || attaching || (lifetime && !lifetime.current())) {
      if (!canAttach && (!lifetime || lifetime.current())) setAttachOutcome('denied');
      return;
    }
    const before = control.getSnapshot();
    if (state !== before || before.busy || candidateAttached) return;
    if (!retryChanged && (settingsPending || before.attempt || before.phase === 'conflict')) return;
    reviewFocusGeneration.current = focusGeneration.current;
    setAttaching(true);
    setAttachOutcome('none');
    try {
      const selected = await adapter.select({
        kind: 'rules',
        realmId,
        postId: published.postId,
        revisionId: published.revisionId,
      });
      if (
        (lifetime && !lifetime.current()) ||
        selected.kind !== 'rules' ||
        selected.rules.postId !== published.postId ||
        selected.rules.revisionId !== published.revisionId
      ) {
        setAttachOutcome('denied');
        return;
      }
      if (control.getSnapshot() !== before) {
        setAttachOutcome('unavailable');
        return;
      }
      // A reviewed attachment replaces only the rules pointer. Keep any newer image choices.
      if (retryChanged) {
        control.reviewConflict({ resetDraft: true });
        if (control.getSnapshot().phase !== 'idle') return;
      }
      control.choose('rules', selected);
      await control.save();
      if (lifetime && !lifetime.current()) return;
      applyAttachmentOutcome();
    } catch {
      if (!lifetime || lifetime.current()) setAttachOutcome('unavailable');
    } finally {
      if (!lifetime || lifetime.current()) setAttaching(false);
    }
  }

  async function retryOriginalAttach() {
    if (
      !active ||
      !published ||
      !sameReference(published, state.attempt?.presentation.rules) ||
      control.getSnapshot() !== state ||
      state.busy ||
      state.followUp ||
      state.phase !== 'uncertain' ||
      (lifetime && !lifetime.current())
    )
      return;
    reviewFocusGeneration.current = focusGeneration.current;
    setAttaching(true);
    try {
      await control.save();
      if (lifetime && !lifetime.current()) return;
      applyAttachmentOutcome();
    } catch {
      if (!lifetime || lifetime.current()) setAttachOutcome('uncertain');
    } finally {
      if (!lifetime || lifetime.current()) setAttaching(false);
    }
  }

  function keepCurrent() {
    if (!retryChanged || control.getSnapshot() !== state || (lifetime && !lifetime.current())) return;
    control.reviewConflict({ resetDraft: true });
    if (control.getSnapshot().phase === 'idle') setAttachOutcome('none');
  }

  function openReview() {
    if (settingsPending) return;
    reviewFocusGeneration.current = focusGeneration.current;
    setMode('review');
  }

  if (!snapshot.canManage || (lifetime && !lifetime.current())) return null;
  if (mode === 'closed' && published && attachOutcome === 'none' && sameReference(published, comparedRules))
    return null;
  const matches =
    prepared?.kind === 'ready' &&
    state.read.kind === 'ready' &&
    prepared.value.realm.realmId === realmId &&
    prepared.value.realm.head === head &&
    sameReference(prepared.value.current.reference, attachedReference);
  const retryChanged =
    mode === 'review' &&
    attachOutcome === 'conflict' &&
    state.phase === 'conflict' &&
    state.reviewed &&
    !state.busy &&
    !!published &&
    sameReference(published, state.attempt?.presentation.rules);
  const readable = matches && current?.state === 'available' ? current : null;
  const stale = prepared?.kind === 'ready' && !matches;
  const showAttached =
    selectionChanged ||
    pendingCandidate ||
    (attachedReference && snapshot.rules.state !== 'available') ||
    (matches && current && current.state !== 'available' && current.state !== 'none');
  const attachedStatus =
    state.read.kind !== 'ready'
      ? m.realm_appearance_rules_unavailable()
      : matches && current
        ? rulesReadLabel(current)
        : !attachedReference
          ? m.realm_appearance_no_rules()
          : snapshot.rules.state === 'available'
            ? snapshot.rules.value.title
            : m.realm_appearance_rules_unavailable();
  const createAdvice = prepared?.kind === 'ready' ? prepared.value.actions.create.state : undefined;
  const cannotWrite = matches && createAdvice === 'denied' && editAdvice === 'denied' && canAttach;
  const unavailable =
    prepared?.kind === 'unavailable' || createAdvice === 'unavailable' || (readable && editAdvice === 'unavailable');
  // Attaching a published revision saves the complete presentation. Finish other changes first.
  const finishSettings = settingsPending && mode === 'closed';
  const candidateReference = published ? { postId: published.postId, revisionId: published.revisionId } : null;

  return (
    <section className="space-y-3 border-t pt-4" aria-labelledby={ids + '-heading'} data-rules-authoring>
      <h3 id={ids + '-heading'} className={cannotWrite || mode !== 'closed' ? 'sr-only' : 'font-semibold'}>
        {m.realm_rules_authoring_open()}
      </h3>
      <div
        className={
          readable || published
            ? 'grid min-w-0 items-start gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)] lg:gap-6'
            : 'min-w-0'
        }
      >
        <div className="min-w-0 space-y-4" data-primary-work>
          {showAttached && (
            <section className="min-w-0 space-y-2 rounded-xl bg-muted p-4" aria-labelledby={ids + '-current-title'}>
              <h4 id={ids + '-current-title'} className="font-medium">
                {m.realm_rules_authoring_attached()}
              </h4>
              <p role="status" className="wrap-anywhere" dir="auto">
                {attachedStatus}
              </p>
              {pendingCandidate && readable && attachedReference && snapshot.rules.state === 'available' && (
                <ReportChoices key={attachedReference.revisionId} sections={snapshot.rules.value.sections} />
              )}
              {attachedReference && (
                <ReferenceIds
                  reference={attachedReference}
                  other={candidateReference ?? state.draft?.presentation.rules}
                />
              )}
            </section>
          )}
          {prepared === null && <p role="status">{m.candidate_loading()}</p>}
          {prepared?.kind === 'denied' && <p role="status">{m.realm_rules_authoring_denied()}</p>}
          {unavailable && (
            <div className="space-y-1">
              <p role="status">{m.realm_rules_authoring_unavailable()}</p>
              {adapter.prepareRules && mode === 'closed' && (
                <Button
                  className="ui-control"
                  variant="outline"
                  type="button"
                  onClick={() => setReload((value) => value + 1)}
                >
                  {m.status_retry()}
                </Button>
              )}
            </div>
          )}
          {stale || createAdvice === 'stale' || editAdvice === 'stale' ? (
            <p role="status">{m.realm_rules_authoring_stale()}</p>
          ) : null}
          {cannotWrite ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.realm_rules_authoring_blocked()}
            </p>
          ) : matches && mode === 'closed' && !pendingCandidate ? (
            <>
              {createAdvice === 'denied' && <p role="status">{m.realm_rules_authoring_create_denied()}</p>}
              {readable && editAdvice === 'denied' && <p role="status">{m.realm_rules_authoring_edit_denied()}</p>}
              <div className="flex flex-wrap gap-2 empty:hidden">
                {createPermitted && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    ref={createButton}
                    disabled={finishSettings}
                    onClick={beginCreate}
                  >
                    {m.realm_rules_authoring_create()}
                  </Button>
                )}
                {readable && editAdvice === 'allowed' && (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    ref={editButton}
                    disabled={finishSettings}
                    onClick={beginEdit}
                  >
                    {m.realm_rules_authoring_edit()}
                  </Button>
                )}
              </div>
            </>
          ) : null}

          {finishSettings && (createPermitted || (readable && editAdvice === 'allowed') || published) && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.realm_rules_authoring_finish()}
            </p>
          )}

          {mode === 'create' ? (
            <section className="min-w-0 space-y-4" aria-labelledby={ids + '-create-title'}>
              <h4 ref={editorHeading} tabIndex={-1} id={ids + '-create-title'} className="font-medium outline-none">
                {m.realm_rules_authoring_create()}
              </h4>
              <fieldset className="min-w-0 space-y-3" aria-describedby={ids + '-rules-help'}>
                <legend className="px-1 font-medium">{m.thread_history_licence()}</legend>
                <p>{rulesLicence}</p>
                <Field orientation="horizontal" className="items-start">
                  <Checkbox
                    id={ids + '-attribution'}
                    className="mt-1 shrink-0"
                    aria-required="true"
                    aria-describedby={ids + '-rules-help'}
                    checked={attribution}
                    onCheckedChange={(checked) => setAttribution(checked === true)}
                  />
                  <FieldLabel htmlFor={ids + '-attribution'} className="min-w-0 flex-1 text-sm leading-6">
                    {m.realm_rules_authoring_attribution()}
                  </FieldLabel>
                </Field>
                <p id={ids + '-rules-help'} role="status">
                  {m.realm_rules_authoring_steps()}
                </p>
              </fieldset>
              <PostComposer<PublishedRulesRevision, { expectedHead: string }>
                key={JSON.stringify([realmId, createKey, head])}
                initialKey={createKey}
                initialBody={emptyOpening}
                bodyLabel={m.realm_appearance_rules()}
                submitLabel={m.realm_rules_authoring_publish()}
                renderBodyPreview={(body) => <DocumentReportChoices body={body} editing />}
                titleRequired
                localDraft={false}
                canSubmit={Boolean(createPermitted && attribution && lifetime?.current())}
                submissionContext={{ expectedHead: head }}
                onSubmit={async ({ title, body, idempotencyKey, submissionContext }) => {
                  reviewFocusGeneration.current = focusGeneration.current;
                  if (
                    !lifetime?.current() ||
                    !lifetime.csrfToken ||
                    !adapter.publishRules ||
                    !submissionContext ||
                    submissionContext.expectedHead !== head ||
                    !createPermitted
                  )
                    return { ok: false as const, reason: 'unavailable' as const };
                  if (!isRealmRulesDocument(body)) return { ok: false as const, reason: 'invalid' as const };
                  const result = await adapter.publishRules(
                    { realmId, expectedHead: submissionContext.expectedHead, title, body, idempotencyKey },
                    lifetime.csrfToken,
                  );
                  return lifetime.current() ? result : { ok: false as const, reason: 'unavailable' as const };
                }}
                onSuccess={(revision) => {
                  if (!lifetime?.current()) return;
                  setPublished(revision);
                  setCandidateReadingOpen(true);
                  setMode('review');
                }}
              />
            </section>
          ) : null}

          {mode === 'edit' && current?.state === 'available' ? (
            <section
              className="min-w-0 space-y-3 [&_.document-editor]:max-h-[50svh] [&_.document-editor]:overflow-y-auto"
              aria-labelledby={ids + '-edit-title'}
            >
              <h4 ref={editorHeading} tabIndex={-1} id={ids + '-edit-title'} className="font-medium outline-none">
                {m.thread_content_edit()}
              </h4>
              <p className="text-sm text-muted-foreground">{m.realm_rules_authoring_steps()}</p>
              <InlinePostEditor
                key={JSON.stringify([realmId, current.reference.postId, current.reference.revisionId, editKey])}
                bodyLabel={m.realm_appearance_rules()}
                submitLabel={m.realm_rules_authoring_publish_edit()}
                initialBody={current.body}
                renderBodyPreview={(body) => <DocumentReportChoices body={body} editing />}
                initialMediaIds={current.mediaIds}
                revisionId={current.reference.revisionId}
                idempotencyKey={editKey}
                containerId={current.threadId}
                onSubmit={async (input) => {
                  reviewFocusGeneration.current = focusGeneration.current;
                  if (!lifetime?.current() || !lifetime.csrfToken)
                    return { ok: false as const, reason: 'unavailable' as const };
                  if (!isRealmRulesDocument(input.body)) return { ok: false as const, reason: 'invalid' as const };
                  const result = await revisePost({
                    data: {
                      postId: current.reference.postId,
                      revisionId: input.revisionId,
                      body: input.body,
                      idempotencyKey: input.idempotencyKey,
                      licence: current.licence,
                      visibility: 'published',
                      ...(input.mediaIds.length ? { mediaIds: input.mediaIds } : {}),
                    },
                    headers: { 'X-CSRF-Token': lifetime.csrfToken },
                    fetch: draftFetch(input.body),
                  });
                  if (!lifetime.current()) return { ok: false as const, reason: 'unavailable' as const };
                  if (result.ok) {
                    const { post } = result;
                    if (
                      post.availability !== 'available' ||
                      !('revisionId' in post) ||
                      post.id !== current.reference.postId ||
                      post.threadId !== current.threadId ||
                      post.visibility !== 'published' ||
                      !isRealmRulesDocument(post.body) ||
                      serializeDocument(post.body) !== serializeDocument(input.body)
                    )
                      return { ok: false as const, reason: 'unavailable' as const };
                  }
                  return result;
                }}
                onCancel={() => {
                  // InlinePostEditor already confirms any unsaved changes.
                  returnToEdit.current = true;
                  setMode('closed');
                }}
                onRevisionReplacement={() => {
                  setMode('closed');
                  setEditKey('');
                  setReload((value) => value + 1);
                }}
                onSuccess={(post) => {
                  if (
                    !lifetime?.current() ||
                    post.availability !== 'available' ||
                    !('revisionId' in post) ||
                    !post.body
                  )
                    return;
                  setPublished({
                    postId: post.id,
                    revisionId: post.revisionId,
                    title: current.title,
                    authorId: current.authorId,
                    body: post.body,
                    language: rulesLanguage(post.body),
                    licence: post.licence,
                    sha256: post.sha256,
                  });
                  setCandidateReadingOpen(true);
                  setMode('review');
                }}
              />
            </section>
          ) : null}

          {(mode === 'review' || mode === 'closed') && published ? (
            <section className="min-w-0 space-y-3 border-t border-border pt-4" aria-labelledby={ids + '-review-title'}>
              <h4
                ref={reviewHeading}
                id={ids + '-review-title'}
                tabIndex={-1}
                className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {m.realm_rules_authoring_review()}
              </h4>
              <div className="min-w-0 space-y-2 rounded-lg bg-muted p-3">
                {candidateAttached || attachOutcome === 'none' ? (
                  <p role="status">
                    {candidateAttached ? m.realm_rules_authoring_attached() : m.realm_rules_authoring_published()}
                  </p>
                ) : null}
                <h5 className="break-words text-lg font-semibold">
                  {published.title ?? m.realm_rules_authoring_title_unknown()}
                </h5>
                <ReferenceIds reference={candidateReference} other={attachedReference} />
                {!candidateAttached && <DocumentReportChoices body={published.body} />}
              </div>
              {mode === 'review' && attachOutcome === 'conflict' ? (
                <div role="alert" className="space-y-3">
                  <p>{m.realm_rules_authoring_attach_conflict()}</p>
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <div className="min-w-0 rounded-lg bg-muted/40 p-3">
                      <h5 className="font-medium">{m.realm_appearance_current()}</h5>
                      {state.read.kind === 'ready' ? (
                        <ReferenceIds reference={attachedReference} other={candidateReference} />
                      ) : (
                        <p>
                          {state.read.kind === 'hidden'
                            ? m.community_management_denied()
                            : m.realm_appearance_unavailable()}
                        </p>
                      )}
                    </div>
                    <div className="min-w-0 rounded-lg bg-muted/40 p-3">
                      <h5 className="font-medium">{m.realm_rules_authoring_review()}</h5>
                      <ReferenceIds reference={candidateReference} other={attachedReference} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {state.followUp || state.busy ? (
                      <p role="status">{m.rw_realm_checking()}</p>
                    ) : retryChanged ? (
                      <>
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          disabled={attaching}
                          onClick={keepCurrent}
                        >
                          {m.realm_appearance_use_current()}
                        </Button>
                        {!candidateAttached && matches && canAttach ? (
                          <Button
                            className="ui-control"
                            type="button"
                            disabled={attaching}
                            onClick={() => void attachExactRevision()}
                          >
                            {m.realm_rules_authoring_attach()}
                          </Button>
                        ) : null}
                      </>
                    ) : (
                      <Button
                        className="ui-control"
                        type="button"
                        variant="outline"
                        disabled={attaching}
                        onClick={() => void control.refresh()}
                      >
                        {m.realm_appearance_refresh()}
                      </Button>
                    )}
                  </div>
                </div>
              ) : null}
              {mode === 'review' && attachOutcome === 'uncertain' ? (
                <div role="alert" className="space-y-2">
                  <p>{m.realm_appearance_uncertain()}</p>
                  {state.followUp || state.busy ? (
                    <p role="status">{m.rw_realm_checking()}</p>
                  ) : (
                    <Button
                      className="ui-control"
                      type="button"
                      disabled={attaching}
                      onClick={() => void retryOriginalAttach()}
                    >
                      {m.realm_appearance_retry()}
                    </Button>
                  )}
                </div>
              ) : null}
              {attachOutcome === 'denied' ? <p role="alert">{m.community_management_denied()}</p> : null}
              {attachOutcome === 'unavailable' ? <p role="status">{m.realm_appearance_unavailable()}</p> : null}
              {mode === 'review' ? (
                <div className="flex flex-wrap items-center gap-2">
                  {prepared?.kind === 'ready' && prepared.value.actions.attach.state === 'denied' ? (
                    <p role="status">{m.community_management_denied()}</p>
                  ) : null}
                  {prepared?.kind === 'ready' && prepared.value.actions.attach.state === 'unavailable' ? (
                    <p role="status">{m.realm_appearance_unavailable()}</p>
                  ) : null}
                  {attachOutcome === 'none' && !candidateAttached ? (
                    <Button
                      className="ui-control"
                      type="button"
                      disabled={
                        attaching ||
                        !canAttach ||
                        !matches ||
                        Boolean(lifetime && !lifetime.current()) ||
                        control.getSnapshot().phase === 'conflict'
                      }
                      onClick={() => void attachExactRevision()}
                    >
                      {attaching ? m.realm_appearance_saving() : m.realm_rules_authoring_attach()}
                    </Button>
                  ) : null}
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={attaching}
                    onClick={() => setMode('closed')}
                  >
                    {attachOutcome === 'none' && !candidateAttached
                      ? m.realm_rules_authoring_later()
                      : m.editor_cancel()}
                  </Button>
                </div>
              ) : (
                <Button
                  ref={returnToReview}
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={finishSettings}
                  onClick={openReview}
                >
                  {m.realm_rules_authoring_reopen()}
                </Button>
              )}
            </section>
          ) : null}

          {mode === 'create' && (
            <Button
              ref={cancelButton}
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => setConfirmExit(true)}
            >
              {m.thread_edit_cancel()}
            </Button>
          )}
          <AlertDialog open={confirmExit} onOpenChange={setConfirmExit}>
            <AlertDialogContent
              initialFocus={stayButton}
              finalFocus={() => cancelButton.current ?? createButton.current ?? undefined}
            >
              <AlertDialogHeader className="place-items-start gap-3 text-start">
                <AlertDialogTitle>{m.thread_authoring_discard_title()}</AlertDialogTitle>
                <AlertDialogDescription>{m.realm_rules_authoring_exit()}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="grid gap-3 sm:grid-cols-2">
                <AlertDialogCancel ref={stayButton} className="ui-control">
                  {m.thread_authoring_stay()}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  className="ui-control"
                  onClick={() => {
                    setConfirmExit(false);
                    setMode('closed');
                  }}
                >
                  {m.thread_authoring_discard()}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {prepared?.kind === 'ready' && current?.state === 'available' && mode === 'closed' ? (
            <div className="sr-only" aria-live="polite">
              {current.currentRevision ? '' : m.thread_edit_stale()}
            </div>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-3 empty:hidden" data-supporting-reading>
          {readable && (
            <details key={readable.reference.revisionId} className="min-w-0">
              <NativeDisclosureSummary className="cursor-pointer font-medium">
                {m.realm_rules_authoring_read()}
              </NativeDisclosureSummary>
              <CurrentRules current={readable} selectionChanged={selectionChanged} />
            </details>
          )}
          {published ? (
            <details
              className="min-w-0 border-t border-border pt-4"
              open={candidateReadingOpen}
              onToggle={(event) => setCandidateReadingOpen(event.currentTarget.open)}
            >
              <NativeDisclosureSummary className="cursor-pointer font-medium">
                {m.realm_rules_authoring_read_published()}
              </NativeDisclosureSummary>
              <div className="min-w-0 space-y-3 pt-2">
                <h4 className="break-words font-medium">
                  {published.title ?? m.realm_rules_authoring_title_unknown()}
                </h4>
                <dl className="grid min-w-0 gap-x-3 gap-y-1 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
                  <dt>{m.realm_rules_authoring_author()}</dt>
                  <dd className="min-w-0">
                    <ResourceIdentifier value={published.authorId} />
                  </dd>
                  <dt>{m.thread_history_licence()}</dt>
                  <dd className="break-words">{published.licence}</dd>
                  <dt>{m.realm_rules_authoring_language()}</dt>
                  <dd className="break-words">{published.language ?? m.realm_rules_authoring_language_unknown()}</dd>
                </dl>
                <div
                  lang={published.language ?? undefined}
                  className="max-h-96 min-w-0 overflow-auto break-words rounded-lg bg-muted/40 p-3"
                >
                  <DocumentBody
                    document={published.body}
                    locale={getLocale()}
                    renderImage={() => <span>{m.realm_rules_authoring_image_unavailable()}</span>}
                  />
                </div>
                <a
                  className="break-all text-sm text-primary underline"
                  href={exactHref(published.postId, published.revisionId)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {m.revision_history_open_exact()}
                </a>
              </div>
            </details>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
