import { getLocale } from '../../paraglide/runtime.js';
import { displayLibraryTitle } from '../title';
import { selectionIdentity } from '../selection-identity';
import type { ReactNode } from 'react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { EntryAnnotationCorrectionPage } from '@rezics/client';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useSession } from '../../session';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { PersonalShelfOrigin } from '../shelf/personal-shelf-origin';
import type { PersonalLibraryEntry } from '../shelf/entries-read';
import type { ShelfMutationLease } from '../shelf/shelf-rows';
import { AnnotationNote, AnnotationPriority } from '../rich-private-entry/annotation-review';
import { readPrivateEntryForSubject } from '../rich-private-entry/server';
import { SelectedCorrection } from './controller';
import {
  captureSelection,
  correctionInput,
  correctionIssues,
  initialDraft,
  intended,
  annotationNoteBytes,
  type CorrectionDraft,
  type SelectedEntry,
} from './contract';
import { captureCorrectionSender, readSelectedCorrection, sendSelectedCorrection } from './server';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';

const button = 'ui-control';
export const correctionOperations = [
  'library_entry_annotation_correction.create',
  'library_entry_annotation_correction.confirm_item',
  'library_entry_annotation_correction.read',
  'library_entry_annotation_correction.cancel',
] as const;

export async function openCorrection(
  viewer: string | null | undefined,
  current: () => boolean,
  refreshEntries: () => Promise<void>,
) {
  if (!viewer || !current()) return;
  const identity = await captureCorrectionSender();
  if (!current() || !identity || identity.viewer !== viewer) return;
  return new SelectedCorrection(
    {
      send: (command) => sendSelectedCorrection({ data: { identity, command } }),
      read: (reviewId, page) => readSelectedCorrection({ data: { viewer, reviewId, page } }),
      personal: async (subjectId) => {
        const result = await readPrivateEntryForSubject({ data: { subjectId } });
        return result.kind === 'ready' && result.viewer === viewer
          ? { kind: 'ready', entry: result.entry }
          : { kind: 'unavailable' };
      },
    },
    current,
    refreshEntries,
  );
}

export function useSelectedEntryCorrectionAccess() {
  const createAllowed = useOperation('library_entry_annotation_correction.create');
  const confirmAllowed = useOperation('library_entry_annotation_correction.confirm_item');
  const readAllowed = useOperation('library_entry_annotation_correction.read');
  const cancelAllowed = useOperation('library_entry_annotation_correction.cancel');
  return createAllowed && confirmAllowed && readAllowed && cancelAllowed;
}

/** Keep the correction visit mounted on the shelf when its selection dialog closes. */
export function useSelectedEntryCorrection({
  entries,
  selected,
  isCurrent,
  lease,
  refreshEntries,
  onClose,
}: {
  entries: readonly PersonalLibraryEntry[];
  selected: readonly string[];
  isCurrent: () => boolean;
  lease: ShelfMutationLease;
  refreshEntries: (() => Promise<void>) | undefined;
  onClose(): void;
}) {
  const origin = useContext(PersonalShelfOrigin);
  const session = useSession();
  const [visit, setVisit] = useState<{ selection: SelectedEntry[]; current: () => boolean } | null>(null);
  const latest = useRef({ isCurrent, subject: session.subject });
  latest.current = { isCurrent, subject: session.subject };
  useEffect(() => {
    if (!refreshEntries) setVisit(null);
  }, [refreshEntries]);
  const disabled =
    !refreshEntries ||
    selected.length === 0 ||
    selected.length > 16 ||
    !!lease.current ||
    !!visit ||
    !isCurrent() ||
    selected.some((id) => !entries.find((entry) => entry.subjectId === id)?.incarnationId);
  return {
    available: !!refreshEntries,
    disabled,
    open() {
      if (disabled || lease.current || !isCurrent()) return;
      const subject = session.subject;
      const captured = origin?.capture(...correctionOperations);
      setVisit({
        selection: captureSelection(entries, selected),
        current: () => latest.current.subject === subject && latest.current.isCurrent() && (captured?.() ?? true),
      });
    },
    editor:
      visit && refreshEntries ? (
        <CorrectionVisit
          viewer={session.subject}
          entries={entries}
          selection={visit.selection}
          isCurrent={visit.current}
          originWatch={origin?.watch}
          lease={lease}
          refreshEntries={refreshEntries}
          onClose={() => {
            setVisit(null);
            onClose();
          }}
        />
      ) : null,
  };
}

export function CorrectionVisit({
  viewer,
  entries,
  selection,
  isCurrent,
  originWatch,
  lease,
  refreshEntries,
  onClose,
  makeController,
}: {
  viewer?: string | null | undefined;
  entries?: readonly PersonalLibraryEntry[];
  selection: readonly SelectedEntry[];
  isCurrent: () => boolean;
  originWatch?: ((listener: () => void) => () => void) | undefined;
  lease: ShelfMutationLease;
  refreshEntries: () => Promise<void>;
  onClose: () => void;
  makeController?: ((current: () => boolean) => SelectedCorrection) | undefined;
}) {
  const [works] = useState(() =>
    selection.map(({ subjectId, incarnationId }) => {
      const entry = entries?.find((item) => item.subjectId === subjectId && item.incarnationId === incarnationId);
      const title = entry?.subject ? displayLibraryTitle(entry.subject.label, getLocale()).text : '';
      return { subjectId, title, context: entry?.workContext };
    }),
  );
  const identity = selectionIdentity(works);
  const work = (subjectId: string) =>
    identity(works.find((item) => item.subjectId === subjectId) ?? { subjectId, title: '' });
  const [draft, setDraft] = useState(initialDraft);
  const [controller, setController] = useState<SelectedCorrection | null>(null);
  const [preparing, setPreparing] = useState(false);
  const alive = useRef(true);
  const current = () => alive.current && isCurrent();
  const latest = useRef({ current, controller });
  latest.current = { current, controller };
  useEffect(() => {
    alive.current = true;
    const retire = () => {
      if (!latest.current.current()) {
        latest.current.controller?.retire();
        onClose();
      }
    };
    const unwatch = originWatch?.(retire);
    return () => {
      alive.current = false;
      latest.current.controller?.retire();
      unwatch?.();
    };
  }, [originWatch]);
  const issues = correctionIssues(draft);
  const discard = () => {
    controller?.retire();
    setPreparing(true);
    void refreshEntries()
      .then(() => {
        if (current()) onClose();
      })
      .finally(() => {
        if (current()) setPreparing(false);
      });
  };
  const state = useSyncExternalStore(
    controller?.subscribe ?? (() => () => {}),
    controller?.snapshot ?? (() => null),
    controller?.snapshot ?? (() => null),
  );
  const departure = useAuthoringDeparture(
    () => current(),
    () => preparing || !!controller?.snapshot().command || !!controller?.snapshot().busy,
    JSON.stringify([draft, state?.page?.epoch, state?.command, preparing]),
    discard,
    discard,
    undefined,
    {
      title: m.library_annotation_leave_title(),
      unsaved: m.library_selected_correction_departure(),
      pending: m.library_annotation_unresolved_departure(),
    },
  );
  const review = async () => {
    if (!current() || lease.current || preparing) return;
    setPreparing(true);
    try {
      const visit = makeController ? makeController(current) : await openCorrection(viewer, current, refreshEntries);
      if (!current() || !visit) return;
      setController(visit);
      await visit.create(correctionInput(selection, draft));
    } finally {
      if (current()) setPreparing(false);
    }
  };
  return (
    <section
      aria-label={m.library_selected_correction_title()}
      className="h-auto min-w-0 space-y-4 rounded-md border p-3 [overflow-wrap:anywhere]"
    >
      <h3 className="font-semibold">{m.library_selected_correction_title()}</h3>
      <p>{m.library_selected_correction_help({ count: selection.length })}</p>
      {!controller ? (
        <>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <OperationField field="note" draft={draft} onChange={setDraft} disabled={preparing} />
            <OperationField field="priority" draft={draft} onChange={setDraft} disabled={preparing} />
          </div>
          {issues.note ? <p role="alert">{m.library_selected_correction_note_error()}</p> : null}
          {issues.priority ? <p role="alert">{m.library_annotation_priority_error()}</p> : null}
          <Button
            variant="outline"
            className={button}
            disabled={preparing || issues.note || issues.priority}
            onClick={() => void review()}
          >
            {m.library_annotation_review()}
          </Button>
        </>
      ) : (
        <CorrectionReview controller={controller} lease={lease} work={work} />
      )}
      <Button
        variant="outline"
        className={button}
        disabled={preparing || (!!state?.command && state.command.kind !== 'create') || !!state?.busy}
        onClick={() => departure.requestDiscard(discard)}
      >
        {m.library_selected_correction_return()}
      </Button>
    </section>
  );
}

function OperationField({
  field,
  draft,
  onChange,
  disabled,
}: {
  field: 'note' | 'priority';
  draft: CorrectionDraft;
  onChange: (draft: CorrectionDraft) => void;
  disabled: boolean;
}) {
  const id = useId();
  const fieldOperationOptions = [
    { value: 'preserve', label: m.library_annotation_unchanged() },
    { value: 'set', label: m.library_annotation_set() },
    { value: 'clear', label: m.library_annotation_clear() },
  ];
  return (
    <div className="min-w-0 space-y-2">
      <Field className="min-w-0 gap-2">
        <FieldLabel id={`${id}-label`} htmlFor={id}>
          {field === 'note' ? m.library_rich_entry_note() : m.library_rich_entry_priority()}
        </FieldLabel>
        <Select<string, false>
          items={fieldOperationOptions}
          disabled={disabled}
          value={draft[field]}
          onValueChange={(value) => {
            if (value !== null) onChange({ ...draft, [field]: value });
          }}
        >
          <SelectTrigger id={id} aria-labelledby={`${id}-label`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {fieldOperationOptions.map(({ value, label, ...itemProps }) => (
                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {draft[field] === 'set' ? (
        field === 'note' ? (
          <>
            <label htmlFor={id + '-value'}>{m.library_annotation_proposed()}</label>
            <Textarea
              id={id + '-value'}
              className="min-h-32 w-full"
              value={draft.noteValue}
              disabled={disabled}
              onChange={(event) => onChange({ ...draft, noteValue: event.target.value })}
            />
            <p>{m.library_rich_entry_note_bytes({ count: annotationNoteBytes(draft.noteValue) })}</p>
          </>
        ) : (
          <>
            <label htmlFor={id + '-value'}>{m.library_annotation_proposed()}</label>
            <Input
              id={id + '-value'}
              className="w-full"
              inputMode="numeric"
              value={draft.priorityValue}
              disabled={disabled}
              onChange={(event) => onChange({ ...draft, priorityValue: event.target.value })}
            />
            <p>{m.library_annotation_priority_help()}</p>
          </>
        )
      ) : null}
    </div>
  );
}

export function CorrectionReview({
  controller,
  lease,
  work,
}: {
  controller: SelectedCorrection;
  lease: ShelfMutationLease;
  work?: (subjectId: string) => ReactNode;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [state.page?.epoch, state.page?.page]);
  const run = async (action: () => Promise<void>) => {
    if (lease.current) return;
    const owner = Symbol();
    lease.current = true;
    lease.owner = owner;
    lease.listeners.forEach((fn) => fn());
    try {
      await action();
    } finally {
      if (lease.owner === owner) {
        lease.current = false;
        delete lease.owner;
        lease.listeners.forEach((fn) => fn());
      }
    }
  };
  const page = state.page;
  return (
    <div className="min-w-0 space-y-4">
      <h4 tabIndex={-1} ref={heading}>
        {m.library_annotation_review_title()}
      </h4>
      {state.uncertain ? <p role="alert">{m.library_annotation_unresolved_departure()}</p> : null}
      {state.rejected ? <p role="alert">{m.library_selected_correction_rejected()}</p> : null}
      {state.cancellation ? (
        <p role="status">
          {m.library_selected_correction_cancel()} · {state.cancellation.state}
        </p>
      ) : null}
      {state.command && state.command.kind !== 'create' ? (
        <Button
          variant="outline"
          className={button}
          disabled={state.busy}
          onClick={() => void run(() => controller.retry())}
        >
          {state.command.kind === 'cancel' ? m.library_retry_cancellation() : m.library_selected_correction_retry()}
        </Button>
      ) : null}
      {state.command?.kind === 'create' && state.uncertain ? (
        <p role="status">{m.library_selected_correction_create_unknown()}</p>
      ) : null}
      {page ? (
        <>
          <p>
            {m.library_selected_correction_page({ page: page.page + 1, count: page.pageCount })} · {page.state} ·{' '}
            {page.expiresAt}
          </p>
          {page.items.map((item, index) => (
            <Comparison
              key={item.selected.subjectId}
              title={
                work?.(item.selected.subjectId) ??
                selectionIdentity([])({ subjectId: item.selected.subjectId, title: '' })
              }
              page={page}
              index={index}
              current={state.current[item.selected.subjectId]}
              disabled={state.busy || !!state.command || !!state.cancellation}
              confirm={() => void run(() => controller.confirm(page.page * 4 + index))}
            />
          ))}
          <nav aria-label={m.library_selected_correction_pages()} className="flex flex-wrap gap-2">
            {Array.from({ length: page.pageCount }, (_, number) => (
              <Button
                key={number}
                aria-current={number === page.page ? 'page' : undefined}
                variant="outline"
                className={button}
                disabled={state.busy}
                onClick={() => void controller.reopen(number)}
              >
                {number + 1}
              </Button>
            ))}
          </nav>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className={button} disabled={state.busy} onClick={() => void controller.reopen()}>
              {m.library_selected_correction_reopen()}
            </Button>
            <Button
              variant="outline"
              className={button}
              disabled={state.busy || page.state !== 'open' || !!state.cancellation}
              onClick={() => void run(() => controller.cancel())}
            >
              {m.library_selected_correction_cancel()}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Comparison({
  title,
  page,
  index,
  current,
  disabled,
  confirm,
}: {
  title: ReactNode;
  page: EntryAnnotationCorrectionPage;
  index: number;
  current: ReturnType<SelectedCorrection['snapshot']>['current'][string] | undefined;
  disabled: boolean;
  confirm: () => void;
}) {
  const item = page.items[index]!;
  return (
    <article className="min-w-0 space-y-3 border-t border-border pt-3">
      <h5 className="wrap-anywhere font-medium">{title}</h5>
      <p role="status">
        {item.eligibility} · {item.outcome}
      </p>
      {item.current && item.operation ? (
        <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div>
            <dt>
              {m.library_annotation_received()} · {m.library_rich_entry_note()}
            </dt>
            <dd>
              <AnnotationNote value={item.current.note} />
            </dd>
          </div>
          <div>
            <dt>
              {m.library_annotation_proposed()} · {item.operation.note.op}
            </dt>
            <dd>
              <AnnotationNote value={intended(item.current.note, item.operation.note)} />
            </dd>
          </div>
          <div>
            <dt>
              {m.library_annotation_received()} · {m.library_rich_entry_priority()}
            </dt>
            <dd>
              <AnnotationPriority value={item.current.priority} />
            </dd>
          </div>
          <div>
            <dt>
              {m.library_annotation_proposed()} · {item.operation.priority.op}
            </dt>
            <dd>
              <AnnotationPriority value={intended(item.current.priority, item.operation.priority)} />
            </dd>
          </div>
        </dl>
      ) : (
        <p>{m.library_selected_correction_fresh_review()}</p>
      )}
      {current?.kind === 'ready' ? (
        <div>
          <p>{m.library_selected_correction_current()}</p>
          <AnnotationNote value={current.entry.note} />
          <AnnotationPriority value={current.entry.priority} />
        </div>
      ) : (
        <p>{m.library_subject_unavailable()}</p>
      )}
      {item.eligibility !== 'ready' ? <p>{m.library_selected_correction_fresh_review()}</p> : null}
      <Button
        variant="outline"
        className={button}
        disabled={disabled || page.state !== 'open' || item.eligibility !== 'ready' || item.outcome !== 'not-started'}
        onClick={confirm}
      >
        {m.library_selected_correction_confirm()}
      </Button>
    </article>
  );
}
