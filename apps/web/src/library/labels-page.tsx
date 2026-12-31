import { VisitedPageNavigation } from '../search/visited-page-navigation';
import type { PageTrail } from '../search/visited-pages';
import { DocumentMenu } from '../features/document-menu';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { ResultEmptyState } from '../search/result-empty-state';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
} from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { PageHeading } from '../shell/page-heading';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ListRow, ListRowControl } from '@rezics/ui/list-row';
import { ContentItemTitleLink } from '@rezics/ui/content-item';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisIcon,
  LockKeyholeIcon,
  PlusIcon,
  LoaderCircleIcon,
} from 'lucide-react';
import type { manageLabel } from './labels-actions';
import type { LabelInput, LabelsPage, LabelFeedback, LabelResult } from './labels-read';
import { shelfHref } from './shelf/shelf-params';
import type { LibraryLabelSummary } from './subject-labels.ts';
import type { ManagementGuard } from './management-current-origin';
import type { GatedOperation } from '../kernel/exposure';
import { hasUnsentLabelName, useLabelDraftNavigation } from './label-draft-navigation';
import { LabelNameReader } from './label-name-reader';
import { LabelDirectoryWorkspace } from './label-directory-workspace';
import { normalizeLibraryLabelName, libraryLabelNameIssue, type LibraryLabelNameIssue } from './subject-label-name';
import { LABELS_CURSOR_MAX_LENGTH } from './labels-address';
import type { LabelUndoReceipt, LabelsWindowDirection } from './labels-window-navigation';

/** A catalogue label opens its complete personal shelf. */
export function LabelShelfLink({
  label,
  locale,
  onOpen,
}: {
  label: LibraryLabelSummary;
  locale: string;
  onOpen?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  return (
    <LabelNameReader
      key={label.name}
      name={label.name}
      locale={locale}
      renderName={(text) => (
        <ContentItemTitleLink
          id={`label-row-${label.id}`}
          onClick={onOpen}
          data-library-label-link
          lang={locale}
          href={shelfHref(locale, { label: label.id })}
          className="scroll-mt-24 scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)] before:inset-0"
        >
          {text}
        </ContentItemTitleLink>
      )}
    />
  );
}

// The private loader's Exposure snapshot also gates the server-rendered, no-script forms.
function LabelExposure({
  page,
  operation,
  children,
  current,
}: {
  page: LabelsPage;
  operation: 'create' | 'rename' | 'delete';
  children: ReactNode;
  current?: ManagementGuard['isCurrent'] | undefined;
}) {
  const name = `library_label.${operation}` as const;
  return page.operations.includes(name) && (!current || current(name)) ? children : null;
}
const fieldClass = 'min-w-0 max-w-full';
const actionClass =
  'ui-control text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
type LabelAction = {
  operation: 'rename' | 'delete';
  label: LabelsPage['labels'][number];
  name: string;
};

function failedAction(page: LabelsPage): LabelAction | null {
  const feedback = page.feedback;
  const label = page.labels.find((label) => label.id === feedback?.id);
  if (!feedback || feedback.ok || (feedback.operation !== 'rename' && feedback.operation !== 'delete')) return null;
  // A committed write can disappear from the refreshed prefix page before its reply arrives.
  // Keep its recovery form separate from the current catalogue, without inventing a live row.
  const captured = feedback.retry;
  const target =
    label ??
    (feedback.id && captured?.revision !== undefined
      ? {
          id: feedback.id,
          name: feedback.name ?? '',
          revision: captured.revision,
          renameKey: captured.idempotencyKey,
          deleteKey: captured.idempotencyKey,
        }
      : null);
  if (!target) return null;
  return {
    operation: feedback.operation,
    label: {
      ...target,
      ...(captured
        ? {
            revision: captured.revision ?? target.revision,
            [feedback.operation === 'rename' ? 'renameKey' : 'deleteKey']: captured.idempotencyKey,
          }
        : {}),
    },
    name: feedback.name ?? target.name,
  };
}

const alwaysCurrent = () => true;
const sameInput = (a: LabelInput, b: LabelInput) =>
  a.operation === b.operation &&
  a.id === b.id &&
  (a.operation === 'restore' || a.name === b.name) &&
  a.revision === b.revision;
type LabelSenderInput = NonNullable<Parameters<typeof manageLabel>[0]>;
type LabelSender = (input: LabelSenderInput) => Promise<LabelResult>;
async function defaultLabelSender(input: LabelSenderInput): Promise<LabelResult> {
  const { manageLabel } = await import('./labels-actions');
  return manageLabel(input);
}
type Attempt = {
  input: LabelInput;
  renderedKey: string;
  unresolved: boolean;
  headers: HeadersInit;
  send: LabelSender;
};

function deletionReceipt(page: LabelsPage): LabelUndoReceipt | undefined {
  const undo = page.feedback?.undo;
  return undo && { undo, undoKey: page.feedback?.undoKey ?? page.undoKey };
}

function withReceipt(page: LabelsPage, receipt?: LabelUndoReceipt): LabelsPage {
  if (!receipt || page.feedback?.undo || !page.signedIn || !page.operations.includes('library_label.delete'))
    return page;
  return { ...page, feedback: { ok: true, ...page.feedback, ...receipt } };
}

export function LabelsPageView({
  page: initial,
  sendLabel = defaultLabelSender,
  isCurrent = alwaysCurrent,
  refresh,
  originating,
  cursor,
  windowTrail,
  windowBusy = false,
  onWindowMove,
  windowReceipt,
  onReceiptChange,
  retryCurrent,
  headingRef,
  onOpenShelf,
  locale = getLocale(),
}: {
  page: LabelsPage;
  sendLabel?: LabelSender;
  isCurrent?: () => boolean;
  refresh?: () => Promise<LabelsPage | null>;
  originating?: ManagementGuard | undefined;
  cursor?: string;
  windowTrail?: PageTrail;
  windowBusy?: boolean;
  onWindowMove?: (
    direction: LabelsWindowDirection,
    restoreHeadingFocus: boolean,
    receipt?: LabelUndoReceipt,
    requested?: string,
  ) => void;
  windowReceipt?: LabelUndoReceipt | undefined;
  onReceiptChange?: (receipt: LabelUndoReceipt | undefined) => void;
  retryCurrent?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  onOpenShelf?: (id: string, event: React.MouseEvent<HTMLAnchorElement>) => void;
  locale?: string;
}) {
  const [page, setPage] = useState(() => withReceipt(initial, windowReceipt));
  const [source, setSource] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [action, setAction] = useState<LabelAction | null>(() => failedAction(initial));
  const [createName, setCreateName] = useState(() =>
    initial.feedback?.operation === 'create' && !initial.feedback.ok ? (initial.feedback.name ?? '') : '',
  );
  const [nameError, setNameError] = useState<{
    operation: 'create' | 'rename';
    id?: string;
    issue: LibraryLabelNameIssue;
  } | null>(null);
  const [dismissed, setDismissed] = useState<LabelFeedback>();
  const [creating, setCreating] = useState(initial.feedback?.operation === 'create' && !initial.feedback.ok);
  const createField = useRef<HTMLInputElement>(null);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const createFocus = useRef<'field' | 'trigger' | null>(null);
  useLayoutEffect(() => {
    if (!createFocus.current || busy) return;
    (createFocus.current === 'field' ? createField : createTrigger).current?.focus();
    createFocus.current = null;
  });
  const renameField = useRef<HTMLInputElement>(null);
  const locked = useRef<{ current: () => boolean; sending: boolean } | null>(null);
  const mounted = useRef(false);
  const attempts = useRef(new Map<string, Attempt>());
  const undoButton = useRef<HTMLButtonElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const restoreReceipt = useRef<HTMLParagraphElement>(null);
  const resultFocus = useRef<{ id?: string; origin: Element | null } | null>(null);
  useLayoutEffect(() => {
    const pending = resultFocus.current;
    if (!pending || busy) return;
    resultFocus.current = null;
    // The confirming control unmounts. Leave a reader who moved elsewhere alone.
    if (document.activeElement !== pending.origin && document.activeElement !== document.body) return;
    if (!pending.id) {
      const failure = page.feedback?.operation === 'restore' && !page.feedback.ok;
      const error = failure ? pageRef.current?.querySelector<HTMLElement>('#label-error') : null;
      (undoButton.current ?? error)?.focus({ preventScroll: true });
      error?.scrollIntoView?.({ block: 'center' });
      return;
    }
    const link = document.getElementById(`label-row-${pending.id}`);
    const target = link && pageRef.current?.contains(link) ? link : restoreReceipt.current;
    target?.focus();
    target?.scrollIntoView?.({ block: 'nearest' });
  }, [busy, page]);
  const keyboardIntent = useRef<HTMLButtonElement | null>(null);
  const onWindowMoveRef = useRef(onWindowMove);
  onWindowMoveRef.current = onWindowMove;
  const actionTriggers = useRef(new Map<string, HTMLButtonElement>());
  const latestPage = useRef(page);
  const path = `/${locale}/library/labels`;
  const alive = () => mounted.current && isCurrent();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => setHydrated(true), []);
  function preserveAttempts(fresh: LabelsPage, previous: LabelsPage): LabelsPage {
    let next = fresh;
    for (const { input, unresolved } of attempts.current.values()) {
      if (!unresolved) continue;
      if (input.operation === 'create') next = { ...next, createKey: previous.createKey };
      if (input.operation === 'restore' && previous.feedback?.undo)
        next = { ...next, feedback: previous.feedback, undoKey: previous.undoKey };
    }
    return next;
  }
  // Reconcile during render: a loader replacement must never expose an effect-delayed old page.
  if (source !== initial) {
    const next = preserveAttempts(withReceipt(initial, deletionReceipt(page) ?? windowReceipt), page);
    setSource(initial);
    setPage(next);
    // An open confirmation owns the revision it showed, even after a newer read.
    setAction((selected) => selected ?? failedAction(next));
  }
  latestPage.current = page;
  if (locked.current && !locked.current.current() && !locked.current.sending) {
    locked.current = null;
    setBusy(false);
  }
  const operationOf = (input: LabelInput) =>
    `library_label.${input.operation === 'restore' ? 'delete' : input.operation}` as GatedOperation;
  function admitted(input: LabelInput) {
    const current = latestPage.current;
    return (
      alive() &&
      current.signedIn &&
      (!current.state || current.state === 'loaded') &&
      (originating
        ? originating.isCurrent(operationOf(input)) && !!originating.headers(operationOf(input))
        : !!current.csrfToken) &&
      current.operations.includes('library_label.list') &&
      current.operations.includes(`library_label.${input.operation === 'restore' ? 'delete' : input.operation}`)
    );
  }
  function originalName(operation: 'create' | 'rename', id = '') {
    const attempt = attempts.current.get(`${operation}:${id}`);
    if (attempt) return attempt.unresolved ? attempt.input.name : undefined;
    const feedback = page.feedback;
    return feedback?.operation === operation &&
      (feedback.id ?? '') === id &&
      !feedback.ok &&
      feedback.reason === 'unavailable'
      ? feedback.name
      : undefined;
  }
  const createDirty = hasUnsentLabelName(createName, '', originalName('create'));
  const renameDirty =
    action?.operation === 'rename' &&
    hasUnsentLabelName(action.name, action.label.name, originalName('rename', action.label.id));
  const navigation = useLabelDraftNavigation({
    dirty: createDirty || renameDirty,
    isCurrent: () =>
      (createDirty && admitted({ operation: 'create', idempotencyKey: page.createKey })) ||
      (renameDirty && admitted({ operation: 'rename', idempotencyKey: action!.label.renameKey })),
    focus: () =>
      renameDirty
        ? renameField.current
        : createField.current?.form?.hidden
          ? createTrigger.current
          : createField.current,
  });
  const unresolvedCommand = [...attempts.current.values()].some((attempt) => attempt.unresolved);
  function leave(direction: LabelsWindowDirection, trigger: HTMLButtonElement, target?: string, keyboard = false) {
    const restoreHeadingFocus =
      (keyboardIntent.current === trigger || (keyboard && trigger.getAttribute('aria-expanded') !== null)) &&
      trigger.ownerDocument.activeElement === trigger;
    keyboardIntent.current = null;
    void navigation.leave(() => {
      if (!alive() || busy || windowBusy || unresolvedCommand) return;
      return onWindowMoveRef.current?.(direction, restoreHeadingFocus, deletionReceipt(latestPage.current), target);
    });
  }
  function restartControl() {
    const label = m.library_collections_first_page();

    if (!onWindowMove)
      return (
        <a
          href={firstPagePath}
          className={buttonVariants({ variant: 'outline', className: actionClass })}
          onClick={(event) => {
            if (!alive()) event.preventDefault();
          }}
        >
          {label}
        </a>
      );
    return (
      <Button
        type="button"
        variant="outline"
        className={actionClass}
        disabled={busy || windowBusy || unresolvedCommand || !alive()}
        onKeyDown={(event) => {
          if (!event.repeat && (event.key === 'Enter' || event.key === ' '))
            keyboardIntent.current = event.currentTarget;
        }}
        onBlur={() => {
          keyboardIntent.current = null;
        }}
        onClick={(event) => leave('first', event.currentTarget)}
      >
        {label}
      </Button>
    );
  }
  function chooseAction(next: LabelAction | null) {
    void navigation.confirm(renameDirty).then((discard) => {
      if (
        discard &&
        alive() &&
        !locked.current &&
        (!originating || originating.isCurrent(`library_label.${next?.operation ?? action?.operation ?? 'rename'}`))
      ) {
        setNameError((error) => (error?.operation === 'rename' ? null : error));
        setAction(next);
      }
    });
  }
  async function submit(supplied: LabelInput) {
    if (!admitted(supplied) || locked.current) return;
    const slot = `${supplied.operation}:${supplied.id ?? ''}`;
    const previous = attempts.current.get(slot);
    const input =
      previous &&
      (previous.unresolved ||
        (sameInput(previous.input, supplied) &&
          (previous.renderedKey === supplied.idempotencyKey ||
            previous.input.idempotencyKey === supplied.idempotencyKey)))
        ? previous.input
        : {
            ...supplied,
            idempotencyKey:
              previous &&
              (previous.input.idempotencyKey === supplied.idempotencyKey ||
                previous.renderedKey === supplied.idempotencyKey) &&
              !sameInput(previous.input, supplied)
                ? crypto.randomUUID()
                : supplied.idempotencyKey,
          };
    // An uncertain attempt still owns its original operands, even if the draft is now invalid.
    if (!previous?.unresolved && (input.operation === 'create' || input.operation === 'rename')) {
      const issue = libraryLabelNameIssue(input.name ?? '');
      if (issue) {
        setNameError({ operation: input.operation, ...(input.id ? { id: input.id } : {}), issue });
        (input.operation === 'create' ? createField : renameField).current?.focus();
        return;
      }
    }
    const headers = originating
      ? originating.headers(operationOf(input))
      : { 'X-CSRF-Token': latestPage.current.csrfToken };
    if (!headers) return;
    const attempt: Attempt = previous?.unresolved
      ? previous
      : {
          input,
          renderedKey: supplied.idempotencyKey,
          unresolved: true,
          headers: new Headers(headers),
          send: sendLabel,
        };
    attempts.current.set(slot, attempt);
    const origin = document.activeElement;
    const lock = { current: () => admitted(input), sending: true };
    locked.current = lock;
    setBusy(true);
    const page = latestPage.current;
    try {
      if (!admitted(input)) return;
      let result: LabelResult;
      try {
        result = await attempt.send({ data: attempt.input, headers: attempt.headers });
      } finally {
        lock.sending = false;
      }
      if (!admitted(input)) return;
      attempt.unresolved = !result.ok && result.reason === 'unavailable';
      if (!result.ok && input.operation === 'create') createFocus.current = 'field';
      if (result.ok && input.operation === 'create' && createName === input.name) {
        setCreateName('');
        setCreating(false);
        createFocus.current = 'trigger';
      }
      if (result.ok && input.operation === 'rename')
        setAction((selected) =>
          !selected || selected.label.id !== input.id
            ? selected
            : selected.name === input.name
              ? null
              : { ...selected, label: { ...selected.label, name: input.name ?? selected.label.name } },
        );
      const feedback: LabelFeedback = {
        ...result,
        operation: input.operation,
        ...(!result.ok
          ? {
              retry: {
                idempotencyKey: input.idempotencyKey,
                ...(input.revision === undefined ? {} : { revision: input.revision }),
              },
            }
          : {}),
        ...(input.id !== undefined ? { id: input.id } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(result.ok && input.operation === 'delete' && result.revision !== undefined
          ? { undo: { id: input.id!, name: input.name ?? '', revision: result.revision }, undoKey: crypto.randomUUID() }
          : {}),
      };
      const previousUndo = page.feedback?.undo;
      const undoUnavailable =
        input.operation === 'restore' &&
        ['library_label_restore_stale', 'library_label_restore_expired', 'not_found'].includes(result.reason ?? '');
      const restored =
        result.ok &&
        input.operation === 'restore' &&
        previousUndo &&
        previousUndo.id === input.id &&
        previousUndo.revision === input.revision;
      if (restored) feedback.name = previousUndo.name;
      const retained =
        feedback.undo || undoUnavailable || restored
          ? feedback
          : {
              ...feedback,
              ...(previousUndo ? { undo: previousUndo, undoKey: page.feedback?.undoKey ?? page.undoKey } : {}),
            };
      if (feedback.undo || restored || undoUnavailable) {
        onReceiptChange?.(feedback.undo ? { undo: feedback.undo, undoKey: feedback.undoKey! } : undefined);
      }
      let current: LabelsPage | null;
      try {
        if (!admitted(input)) return;
        current = refresh
          ? await refresh()
          : await import('./labels-read-route').then(({ readLabelsPage }) =>
              readLabelsPage({ data: { query: page.query, cursor } }),
            );
        if (!admitted(input) || !current) return;
      } catch {
        if (!admitted(input)) return;
        current = result.ok ? { ...page, state: 'unavailable' } : latestPage.current;
      }
      if (!admitted(input)) return;
      // A failed refresh must not discard the form or its draft after a refused write.
      if (!result.ok && (current.state === 'unavailable' || current.state === 'preparing'))
        current = latestPage.current;
      if (
        !current.signedIn ||
        !current.operations.includes('library_label.list') ||
        (current.state && current.state !== 'loaded')
      ) {
        setPage({ ...current, feedback: retained, undoKey: retained.undoKey ?? current.undoKey });
        setAction(null);
        return;
      }
      if (feedback.undo || (input.operation === 'restore' && !result.ok)) resultFocus.current = { origin };
      else if (restored) resultFocus.current = { id: previousUndo.id, origin };
      current = preserveAttempts(current, latestPage.current);
      setPage({ ...current, feedback: retained, undoKey: retained.undoKey ?? current.undoKey });
      if (input.operation === 'rename' || input.operation === 'delete') {
        setAction((selected) =>
          !selected || selected.label.id !== input.id
            ? selected
            : result.ok && (input.operation === 'delete' || selected.name === input.name)
              ? null
              : selected,
        );
      }
    } catch {
      if (!admitted(input)) return;
      if (input.operation === 'restore') resultFocus.current = { origin };
      setPage((current) => ({
        ...current,
        feedback: {
          ...current.feedback,
          ...input,
          ok: false,
          reason: 'unavailable',
          retry: {
            idempotencyKey: input.idempotencyKey,
            ...(input.revision === undefined ? {} : { revision: input.revision }),
          },
        },
      }));
    } finally {
      lock.sending = false;
      if (mounted.current && locked.current === lock) {
        locked.current = null;
        setBusy(false);
      }
    }
  }
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!alive()) return;
    const form = new FormData(event.currentTarget);
    void submit({
      operation: String(form.get('operation')) as LabelInput['operation'],
      idempotencyKey: String(form.get('idempotencyKey')),
      ...(form.has('id') ? { id: String(form.get('id')) } : {}),
      ...(form.has('name') ? { name: String(form.get('name')) } : {}),
      ...(form.has('library_label_revision') ? { revision: Number(form.get('library_label_revision')) } : {}),
    });
  }
  const hidden = (operation: LabelInput['operation'], key: string, id?: string, revision?: number) => (
    <>
      <input type="hidden" name="operation" value={operation} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="csrf_token" value={page.csrfToken} />
      {id ? <input type="hidden" name="id" value={id} /> : null}
      {revision !== undefined ? <input type="hidden" name="library_label_revision" value={revision} /> : null}
      {page.feedback?.undo ? (
        <>
          <input type="hidden" name="undoId" value={page.feedback.undo.id} />
          <input type="hidden" name="undoName" value={page.feedback.undo.name} />
          <input type="hidden" name="undoRevision" value={page.feedback.undo.revision} />
          <input type="hidden" name="undoKey" value={page.feedback.undoKey ?? page.undoKey} />
        </>
      ) : null}
    </>
  );
  const feedback = page.feedback === dismissed ? undefined : page.feedback;
  const staleCursor =
    feedback?.reason === 'stale_cursor' && (!page.state || page.state === 'loaded' || page.state === 'unavailable');
  const invalidCursor = feedback?.reason === 'invalid_cursor' && page.state === 'unavailable';
  const cursorRecovery = staleCursor || invalidCursor;
  const firstPageSearch = new URLSearchParams(page.query !== undefined ? { q: page.query } : {});
  const firstPagePath = firstPageSearch.size ? `${path}?${firstPageSearch}` : path;
  const search = new URLSearchParams({
    ...(page.query !== undefined ? { q: page.query } : {}),
    ...(cursor !== undefined ? { cursor } : {}),
  });
  const mutationPath = search.size ? `${path}?${search}` : path;
  const fieldIssue = (operation: string, id?: string) =>
    nameError?.operation === operation && nameError.id === id ? nameError.issue : undefined;
  const fieldError = (operation: string, id?: string) =>
    !!fieldIssue(operation, id) || (feedback && !feedback.ok && feedback.operation === operation && feedback.id === id);
  const error = (id: string, issue?: LibraryLabelNameIssue) => (
    <p id={id} tabIndex={-1} role="alert" className="break-words [overflow-wrap:anywhere] text-sm text-destructive">
      {issue
        ? labelNameError(issue)
        : feedback?.reason === 'conflict' &&
            feedback.operation === 'rename' &&
            page.labels.some(
              (label) => label.id !== feedback.id && label.name === normalizeLibraryLabelName(feedback.name ?? ''),
            )
          ? m.library_label_restore_occupied()
          : labelError(feedback!)}
    </p>
  );
  function actionForm(selected: LabelAction, fallback = false) {
    const { operation } = selected;
    const failed = fallback ? failedAction(page) : null;
    const label =
      failed?.operation === operation && failed.label.id === selected.label.id ? failed.label : selected.label;
    const currentLabel = page.labels.find((item) => item.id === label.id);
    const invalid = fieldError(operation, label.id);
    const errorId = `${operation}-error-${label.id}`;
    const helpId = `rename-help-${label.id}`;
    return (
      <form
        method="post"
        action={mutationPath}
        onSubmit={onSubmit}
        noValidate
        className="min-w-0 space-y-4"
        aria-busy={busy}
      >
        {hidden(operation, operation === 'rename' ? label.renameKey : label.deleteKey, label.id, label.revision)}
        {invalid && !currentLabel ? (
          <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
            {m.library_labels_recovery_off_page()}
          </p>
        ) : null}
        {operation === 'rename' &&
        currentLabel &&
        (invalid || currentLabel.name !== selected.label.name) &&
        currentLabel.name !== selected.name ? (
          <p className="min-w-0 rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere]" data-label-current-name>
            {m.library_labels_current_name({ name: currentLabel.name })}
          </p>
        ) : null}
        {operation === 'delete' ? (
          <p className="text-sm text-muted-foreground">{m.library_labels_delete_effect()}</p>
        ) : null}
        {operation === 'rename' ? (
          <Field>
            <FieldLabel htmlFor={`label-${label.id}`}>{m.library_label_name()}</FieldLabel>
            <Input
              ref={fallback ? undefined : renameField}
              id={`label-${label.id}`}
              name="name"
              required
              maxLength={1000}
              className={fieldClass}
              disabled={busy}
              {...(fallback
                ? { defaultValue: selected.name }
                : {
                    value: selected.name,
                    onChange: (event) => {
                      if (
                        alive() &&
                        (!originating || originating.isCurrent(`library_label.${selected.operation}`)) &&
                        !locked.current
                      ) {
                        setNameError((error) => (error?.operation === 'rename' ? null : error));
                        setAction({ ...selected, name: event.target.value });
                      }
                    },
                  })}
              aria-invalid={invalid || undefined}
              aria-describedby={`${helpId}${invalid ? ` ${errorId}` : ''}`}
            />
            <p id={helpId} className="text-sm text-muted-foreground">
              {m.library_label_name_input_help()}
            </p>
          </Field>
        ) : (
          <input type="hidden" name="name" value={label.name} />
        )}
        {invalid ? error(errorId, fieldIssue(operation, label.id)) : null}
        <div className="flex flex-wrap justify-end gap-2">
          {fallback ? (
            <a
              onClick={(event) => {
                if (!alive()) event.preventDefault();
              }}
              href={mutationPath}
              className={buttonVariants({ variant: 'outline', className: actionClass })}
            >
              {m.action_cancel()}
            </a>
          ) : (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              disabled={busy}
              onClick={() => {
                if (
                  alive() &&
                  (!originating || originating.isCurrent(`library_label.${selected.operation}`)) &&
                  !locked.current
                )
                  chooseAction(null);
              }}
            >
              {m.action_cancel()}
            </Button>
          )}
          <Button
            type="submit"
            variant={operation === 'rename' ? 'outline' : 'destructive'}
            className={actionClass}
            disabled={busy}
          >
            {operation === 'rename' ? m.library_label_rename() : m.library_label_delete()}
          </Button>
        </div>
      </form>
    );
  }
  const undoForm = page.feedback?.undo ? (
    <LabelExposure current={hydrated ? originating?.isCurrent : undefined} page={page} operation="delete">
      <form
        method="post"
        action={mutationPath}
        onSubmit={onSubmit}
        className="flex items-center gap-3 rounded-xl bg-muted px-3 py-2 focus-within:sticky focus-within:top-[var(--shell-header-height,0px)] focus-within:z-10 focus-within:shadow-sm"
        role="status"
      >
        {hidden('restore', page.feedback.undoKey ?? page.undoKey, page.feedback.undo.id, page.feedback.undo.revision)}
        <input type="hidden" name="name" value={page.feedback.undo.name} />
        <span id="label-deletion" className="min-w-0 flex-1 text-sm wrap-anywhere">
          {m.library_label_deleted({ name: page.feedback.undo.name })}
        </span>
        <Button
          ref={undoButton}
          aria-describedby={
            feedback?.operation === 'restore' && !feedback.ok ? 'label-deletion label-error' : 'label-deletion'
          }
          type="submit"
          variant="outline"
          className={`${actionClass} scroll-mt-24 scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)]`}
          disabled={busy || windowBusy || (!!page.state && page.state !== 'loaded')}
        >
          {m.library_label_undo()}
        </Button>
      </form>
    </LabelExposure>
  ) : null;
  const prefixField = useRef<HTMLInputElement>(null);
  const emptyDirectory = !page.labels.length && !page.query && cursor === undefined && !page.next;
  const canSearch =
    page.signedIn &&
    (!page.state || page.state === 'loaded') &&
    page.operations.includes('library_label.list') &&
    !emptyDirectory;
  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(
      () =>
        canSearch
          ? {
              isCurrent,
              list: {
                label: m.library_labels_prefix(),
                scopeLabel: m.library_labels_address_prefix_label(),
                clearLabel: m.library_clear_state(),
                query: page.query ?? '',
                onSubmit(query: string) {
                  const field = prefixField.current;
                  if (!field) return;
                  field.value = query;
                  field.disabled = !query;
                  field.form?.requestSubmit();
                },
              },
            }
          : null,
      [canSearch, isCurrent, page.query, locale],
    ),
  );
  const pageHeading = (
    <PageHeading
      ref={headingRef}
      tabIndex={-1}
      className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {m.library_labels_heading()}
    </PageHeading>
  );
  if (page.state && page.state !== 'loaded')
    return (
      <LabelDirectoryWorkspace
        locale={locale}
        heading={pageHeading}
        state={
          <>
            <p role={page.state === 'unavailable' ? 'alert' : 'status'}>
              {cursorRecovery
                ? staleCursor
                  ? m.library_labels_stale_cursor()
                  : m.library_labels_invalid_cursor()
                : page.state === 'preparing'
                  ? m.library_labels_preparing()
                  : page.state === 'denied'
                    ? m.library_labels_denied()
                    : page.state === 'closed'
                      ? m.library_subject_label_closed()
                      : m.library_labels_unavailable()}
            </p>
            {feedback && !feedback.ok && feedback.operation ? error('label-error') : null}
            {undoForm}
            <nav aria-label={m.library_labels_heading()} className="flex flex-wrap gap-2">
              {!cursorRecovery && retryCurrent ? (
                <Button
                  type="button"
                  variant="outline"
                  className={actionClass}
                  disabled={!alive() || windowBusy}
                  onClick={() => {
                    if (alive() && !windowBusy) retryCurrent();
                  }}
                >
                  {m.subject_view_retry()}
                </Button>
              ) : !cursorRecovery ? (
                <a
                  onClick={(event) => {
                    if (!alive()) event.preventDefault();
                  }}
                  href={mutationPath}
                  className={buttonVariants({ variant: 'outline', className: actionClass })}
                >
                  {m.subject_view_retry()}
                </a>
              ) : null}
              {cursorRecovery && cursor !== undefined ? restartControl() : null}
            </nav>
          </>
        }
      />
    );
  if (!page.signedIn)
    return (
      <LabelDirectoryWorkspace
        locale={locale}
        heading={pageHeading}
        state={
          <a
            href={`/auth/sign-in?return_to=${encodeURIComponent(mutationPath)}`}
            className={buttonVariants({ className: actionClass })}
          >
            {m.library_sign_in()}
          </a>
        }
      />
    );
  if (!page.operations.includes('library_label.list'))
    return (
      <LabelDirectoryWorkspace locale={locale} heading={pageHeading} state={<p>{m.library_labels_unavailable()}</p>} />
    );
  const privacy = (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <LockKeyholeIcon aria-hidden="true" className="size-4 shrink-0" />
      {m.library_labels_private()}
    </p>
  );
  const canCreate =
    page.operations.includes('library_label.create') &&
    (!hydrated || !originating || originating.isCurrent('library_label.create'));
  const retryCreate = !busy && originalName('create') !== undefined;
  const showCreate = canCreate && (!hydrated || emptyDirectory || creating || retryCreate);
  const directoryTools = (
    <form
      method="get"
      role="search"
      aria-label={m.library_labels_prefix()}
      action={path}
      onSubmit={(event) => {
        if (!alive()) event.preventDefault();
      }}
      hidden={inHeader}
      className="flex min-w-0 flex-wrap items-end gap-2 [&[hidden]]:hidden"
    >
      {inHeader ? (
        <input type="hidden" ref={prefixField} name="q" />
      ) : (
        <>
          <Field className="min-w-0 flex-1 basis-36">
            <FieldLabel htmlFor="label-prefix">{m.library_labels_prefix()}</FieldLabel>
            <Input id="label-prefix" name="q" className={fieldClass} defaultValue={page.query ?? ''} />
          </Field>
          <Button type="submit" variant="outline" className={actionClass}>
            {m.library_labels_filter()}
          </Button>
          {page.query ? (
            <a
              onClick={(event) => {
                if (!alive()) event.preventDefault();
              }}
              href={path}
              className={buttonVariants({ variant: 'ghost', className: actionClass })}
            >
              {m.library_clear_state()}
            </a>
          ) : null}
        </>
      )}
    </form>
  );
  function cancelCreate() {
    setCreateName('');
    setCreating(false);
    setNameError(null);
    if (feedback?.operation === 'create' && !feedback.ok) setDismissed(feedback);
    createFocus.current = 'trigger';
  }
  const createForm = canCreate ? (
    <form
      key={page.createKey}
      method="post"
      action={mutationPath}
      onSubmit={onSubmit}
      noValidate
      className="min-w-0 space-y-3"
      aria-label={m.library_label_create()}
      hidden={!showCreate}
      aria-busy={busy}
      id="label-create-form"
      data-label-create
    >
      {hidden('create', page.createKey)}
      <Field>
        <FieldLabel htmlFor="new-label">{m.library_label_name()}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          <Input
            ref={createField}
            id="new-label"
            name="name"
            required
            maxLength={1000}
            className={`${fieldClass} min-w-0 flex-1 basis-full sm:basis-36`}
            readOnly={busy || retryCreate}
            value={createName}
            onChange={(event) => {
              if (alive() && (!originating || originating.isCurrent('library_label.create'))) {
                setNameError((error) => (error?.operation === 'create' ? null : error));
                if (feedback?.operation === 'create' && feedback.reason === 'conflict') setDismissed(feedback);
                setCreateName(event.target.value);
              }
            }}
            aria-invalid={fieldError('create') || undefined}
            aria-describedby={`create-name-help${fieldError('create') ? ' create-error' : ''}`}
          />
          <Button type="submit" variant="default" className={actionClass} disabled={busy}>
            {busy && <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />}
            {retryCreate ? m.subject_view_retry() : m.library_label_create()}
          </Button>
          {hydrated && !emptyDirectory && !retryCreate && (
            <Button type="button" variant="outline" className={actionClass} disabled={busy} onClick={cancelCreate}>
              {m.action_cancel()}
            </Button>
          )}
        </div>
        <details className="text-sm text-muted-foreground">
          <LibraryDisclosureSummary className={`${actionClass} w-fit cursor-pointer text-start`}>
            {m.library_labels_name_guidance()}
          </LibraryDisclosureSummary>
          <p id="create-name-help" className="pt-2">
            {m.library_label_name_input_help()}
          </p>
        </details>
        {fieldError('create') ? error('create-error', fieldIssue('create')) : null}
      </Field>
    </form>
  ) : null;
  const feedbackContent = (
    <>
      {feedback &&
      !feedback.ok &&
      !fieldError('create') &&
      !fieldError('rename', feedback.id) &&
      !fieldError('delete', feedback.id)
        ? error('label-error')
        : null}
      {undoForm}
      {feedback?.ok && feedback.operation === 'restore' && feedback.name ? (
        <p ref={restoreReceipt} role="status" tabIndex={-1} className="text-sm wrap-anywhere">
          {m.library_label_restored({ name: feedback.name })}
        </p>
      ) : null}
      {!hydrated && failedAction(page) && !page.labels.some((label) => label.id === feedback?.id) ? (
        <LabelExposure page={page} operation={failedAction(page)!.operation}>
          {actionForm(failedAction(page)!, true)}
        </LabelExposure>
      ) : null}
    </>
  );
  const catalogue = (
    <>
      {inHeader && page.query && !page.labels.length ? (
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {m.library_labels_prefix()} <bdi className="font-medium text-foreground">{page.query}</bdi>
        </p>
      ) : null}
      {page.labels.length ? (
        <h2 className="border-b pb-2 text-sm font-medium text-muted-foreground" data-label-directory-count>
          {m.library_labels_directory_count({ count: page.labels.length })}
        </h2>
      ) : null}
      {page.labels.length ? (
        <ul className="divide-y" aria-label={m.library_labels_heading()}>
          {page.labels.map((label) => {
            const entries: MenuEntry[] = [];
            if (
              page.operations.includes('library_label.rename') &&
              (!originating || originating.isCurrent('library_label.rename'))
            )
              entries.push({
                type: 'item',
                label: m.library_label_rename(),
                onSelect: () => {
                  if (alive() && (!originating || originating.isCurrent('library_label.rename')) && !locked.current)
                    chooseAction({ operation: 'rename', label, name: label.name });
                },
              });
            if (
              page.operations.includes('library_label.delete') &&
              (!originating || originating.isCurrent('library_label.delete'))
            )
              entries.push({
                type: 'destructive',
                label: m.library_label_delete(),
                onSelect: () => {
                  if (alive() && (!originating || originating.isCurrent('library_label.delete')) && !locked.current)
                    chooseAction({ operation: 'delete', label, name: label.name });
                },
              });
            return (
              <ListRow key={label.id} className="flex min-w-0 flex-wrap items-center gap-2 px-1 py-3 sm:px-2 sm:py-4">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="min-w-0 flex-1 self-center [overflow-wrap:anywhere]">
                    <LabelShelfLink label={label} locale={locale} onOpen={(event) => onOpenShelf?.(label.id, event)} />
                  </div>
                  <ChevronRightIcon className="size-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
                  {hydrated && entries.length ? (
                    <ListRowControl className="shrink-0 self-start">
                      <Menu
                        title={m.library_labels_heading()}
                        trigger={
                          <Button
                            ref={(element) => {
                              if (element) actionTriggers.current.set(label.id, element);
                              else actionTriggers.current.delete(label.id);
                            }}
                            variant="ghost"
                            size="icon"
                            className="ui-touch-target"
                            disabled={busy}
                            aria-label={m.library_label_actions({ name: label.name })}
                          >
                            <EllipsisIcon aria-hidden="true" />
                          </Button>
                        }
                        entries={entries}
                      />
                    </ListRowControl>
                  ) : null}
                </div>
                {!hydrated &&
                  (['rename', 'delete'] as const).map((operation) => {
                    const title = operation === 'rename' ? m.library_label_rename() : m.library_label_delete();
                    const failed = fieldError(operation, label.id);
                    const content = (
                      <div className="space-y-3 py-3">
                        {operation === 'delete' ? (
                          <p className="wrap-anywhere">{m.library_label_delete_confirmation({ name: label.name })}</p>
                        ) : (
                          <p className="wrap-anywhere">{label.name}</p>
                        )}
                        {actionForm(
                          { operation, label, name: failed ? (feedback?.name ?? label.name) : label.name },
                          true,
                        )}
                      </div>
                    );
                    return (
                      <LabelExposure
                        current={hydrated ? originating?.isCurrent : undefined}
                        key={operation}
                        page={page}
                        operation={operation}
                      >
                        <ListRowControl className={failed ? 'min-w-0 basis-full' : 'min-w-0'}>
                          {failed ? (
                            <details open>
                              <LibraryDisclosureSummary>{title}</LibraryDisclosureSummary>
                              {content}
                            </details>
                          ) : (
                            <DocumentMenu
                              title={title}
                              label={
                                <>
                                  {title}
                                  <span className="sr-only"> · {label.name}</span>
                                </>
                              }
                            >
                              {content}
                            </DocumentMenu>
                          )}
                        </ListRowControl>
                      </LabelExposure>
                    );
                  })}
              </ListRow>
            );
          })}
        </ul>
      ) : !feedback || feedback.ok || feedback.operation ? (
        <ResultEmptyState
          locale={getLocale()}
          headingLevel={2}
          title={
            cursor !== undefined || page.next
              ? m.library_labels_page_empty()
              : page.query
                ? m.library_subject_label_no_results()
                : m.library_labels_empty()
          }
        />
      ) : null}
      {hydrated &&
      action &&
      page.operations.includes(`library_label.${action.operation}`) &&
      (!originating || originating.isCurrent(`library_label.${action.operation}`)) ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (
              alive() &&
              (!originating || originating.isCurrent(`library_label.${action.operation}`)) &&
              !open &&
              !locked.current
            )
              chooseAction(null);
          }}
        >
          <DialogContent
            showCloseButton={false}
            finalFocus={() => {
              if (!alive()) return false;
              if (action.operation === 'delete' && latestPage.current.feedback?.undo?.id === action.label.id)
                return undoButton.current;
              return actionTriggers.current.get(action.label.id) ?? pageRef.current;
            }}
            className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto"
          >
            <DialogTitle className="break-words [overflow-wrap:anywhere]">
              {action.operation === 'rename' ? m.library_label_rename() : m.library_label_delete()}
            </DialogTitle>
            <DialogDescription className="break-words [overflow-wrap:anywhere]">
              {action.operation === 'rename'
                ? action.label.name
                : m.library_label_delete_confirmation({ name: action.label.name })}
            </DialogDescription>
            {actionForm(action)}
          </DialogContent>
        </Dialog>
      ) : null}
      {cursor !== undefined || page.next || cursorRecovery ? (
        <div
          className="flex flex-wrap gap-2"
          onKeyDownCapture={(event) => {
            const button = (event.target as HTMLElement).closest('button');
            keyboardIntent.current = !event.repeat && (event.key === 'Enter' || event.key === ' ') ? button : null;
          }}
          onPointerDownCapture={() => {
            keyboardIntent.current = null;
          }}
          onBlurCapture={() => {
            keyboardIntent.current = null;
          }}
        >
          {staleCursor && retryCurrent ? (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              disabled={!alive() || windowBusy}
              onClick={() => {
                if (alive() && !windowBusy) retryCurrent();
              }}
            >
              {m.subject_view_retry()}
            </Button>
          ) : null}
          {cursorRecovery ? (
            restartControl()
          ) : (
            <VisitedPageNavigation
              section={m.library_labels_heading()}
              current={cursor}
              offered={page.next && page.next.length <= LABELS_CURSOR_MAX_LENGTH ? page.next : null}
              trail={windowTrail}
              busy={busy || windowBusy || unresolvedCommand || !alive()}
              {...(onWindowMove
                ? {
                    onSelect: (
                      target: string | undefined,
                      move: LabelsWindowDirection,
                      trigger: HTMLButtonElement,
                      keyboard: boolean,
                    ) => leave(move, trigger, target, keyboard),
                  }
                : {
                    href: (target: string | undefined) =>
                      target === undefined
                        ? firstPagePath
                        : `${path}?${new URLSearchParams({ ...(page.query !== undefined ? { q: page.query } : {}), cursor: target })}`,
                    onMove: () => (alive() ? (false as const) : undefined),
                  })}
            />
          )}
        </div>
      ) : null}
    </>
  );
  return (
    <LabelDirectoryWorkspace
      locale={locale}
      articleRef={pageRef}
      busy={busy}
      prelude={navigation.boundary}
      heading={pageHeading}
      description={
        emptyDirectory ? (
          <p className="max-w-prose text-sm text-muted-foreground">
            {createForm ? m.library_labels_create_hint() : m.library_labels_directory_description()}
          </p>
        ) : null
      }
      privacy={privacy}
      createAction={
        canCreate &&
        hydrated &&
        !emptyDirectory && (
          <Button
            type="button"
            ref={createTrigger}
            aria-controls="label-create-form"
            aria-label={m.library_label_create()}
            aria-expanded={showCreate}
            variant="ghost"
            className={`${actionClass} w-full justify-start gap-2 px-0`}
            disabled={busy || retryCreate}
            onClick={() => {
              if (!showCreate) createFocus.current = 'field';
              setCreating(!showCreate);
            }}
          >
            <PlusIcon aria-hidden="true" />
            {m.library_label_create()}
            {!showCreate && createName && <span className="truncate text-muted-foreground">{createName}</span>}
            <ChevronDownIcon aria-hidden className={showCreate ? 'rotate-180' : undefined} />
          </Button>
        )
      }
      directoryTools={emptyDirectory ? null : directoryTools}
      createForm={createForm}
      feedback={feedbackContent}
      catalogue={catalogue}
    />
  );
}
function labelNameError(issue: LibraryLabelNameIssue): string {
  if (issue === 'empty') return m.library_label_name_input_empty();
  if (issue === 'controls') return m.library_label_name_input_controls();
  if (issue === 'surrogates') return m.library_label_name_input_surrogates();
  return m.library_label_name_input_too_long();
}
function labelError(feedback: LabelFeedback): string {
  const reason = feedback.reason;
  if (
    reason === 'invalid_request' &&
    (feedback.operation === 'create' || feedback.operation === 'rename') &&
    feedback.name !== undefined
  ) {
    const issue = libraryLabelNameIssue(feedback.name);
    if (issue) return labelNameError(issue);
  }
  if (reason === 'library_label_restore_stale') return m.library_label_restore_stale();
  if (reason === 'library_label_restore_expired') return m.library_label_restore_expired();
  if (reason === 'library_label_restore_occupied') return m.library_label_restore_occupied();
  if (reason === 'library_label_restore_capacity') return m.library_subject_label_restore_capacity();
  if (reason === 'library_label_capacity') return m.library_subject_label_capacity();
  if (reason === 'conflict' && feedback.operation === 'create') return m.library_label_restore_occupied();
  if (feedback.detail) return feedback.detail;
  if (reason === 'conflict') return m.library_label_stale();
  if (reason === 'stale_cursor') return m.library_labels_stale_cursor();
  if (reason === 'unavailable')
    return feedback.operation ? m.library_label_unconfirmed() : m.library_labels_unavailable();
  if (reason === 'unauthorized') return m.library_labels_unavailable();
  return m.library_label_invalid();
}
