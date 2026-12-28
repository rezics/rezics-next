import { ExternalLink } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { WorkFactScope, WorkIdentity, workLink } from './work-identity';
import { WorkSections, workSectionTarget } from './work-sections';
import {
  CatalogueCurrentReading,
  catalogueEditor,
  useEditorLifetime,
  useCurrentReadingActive,
} from './editor-lifetime';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pickText } from '@rezics/composition';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { ViewHeading } from '../pages/view-heading';
import { subjectHref } from '../../subject/subject-href';
import type { CandidateTransport } from '../../subject/candidate-review';
import { createTypes, type CreateTransport, type CreatedReader, type InitialSubject } from './create-subject';
import { CreateSubjectForm, type CreateFormTransport } from './create-subject-form';
import { PublicationEditorEntry } from './publication-editor-entry';
import { bookDiscoveryHref } from '../../books/catalogue/model';
import { BookRealmPublication } from './book-realm-publication';
import { applyReuse, captureReuse, cloneReferenceGroup } from './reference-reuse';
import { ReferenceReusePanel } from './reference-reuse-view';
import {
  captureLiteraryReuse,
  literaryAdmitCreatedReader,
  literaryCreateFactsRead,
  literaryFactDrafts,
  literaryFactsFromDrafts,
  literaryHolder,
  type LiteraryReuseState,
} from './literary-create-review';
import { returnLiteraryReceipt } from './literary-return';
import { LiteraryCreateReview } from './literary-create-review-view';
import { EditorFailure, StatementFields, statementHolderKey, type StatementFieldsRead } from './statement-editor-view';
import { controlId, presentStatementViolations } from './statement-validation-presentation';
import {
  bookCountInput,
  creationStatement,
  emptyCreationStatement,
  type EditorRead,
  type SnakInput,
  type StatementInput,
} from './statement-editor';
import { SubjectFacts } from './subject-facts-view';
import type { FactsTransport } from './subject-facts';
import { LiteraryCurrentAssertionInspection } from './literary-current-visit-inspection';
import type { LiteraryCurrentVisit } from './literary-current-visit';
import {
  isLiteraryType,
  literaryFields,
  literaryInitialItem,
  type LiteraryItem,
  type LiteraryRead,
} from './literary-profile';

export type LiteraryTransport = Pick<CreateFormTransport, 'submit' | 'read'> & {
  load: () => Promise<LiteraryRead>;
  eligibility: NonNullable<CreateTransport['eligibility']>;
};
type Ready = Extract<LiteraryRead, { ok: true }>;
type InitialRow = { id: string; statement: StatementInput };
const editableInitialFacts = () => true;
const keyboardFocus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const disclosureSummary = `min-h-7 min-w-0 cursor-pointer break-words text-xl font-semibold ${keyboardFocus} [overflow-wrap:anywhere]`;

const initialAction = `ui-control ${keyboardFocus} max-md:w-full pointer-coarse:w-full`;
const initialPropertySelect = `w-full min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere] [&:focus-visible]:outline-2 [&:focus-visible]:outline-offset-2 [&:focus-visible]:outline-ring`;

/** Resolve native ordinals once; retained feedback must never follow a removed row's neighbour. */
function initialFactControl(pointer: string, rows: InitialRow[], read: Ready, type: string, locale: string) {
  if (!pointer.startsWith('/') || /~(?![01])/.test(pointer)) return;
  const segments = pointer
    .slice(1)
    .split('/')
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
  const [kind, property, ordinal, ...nested] = segments;
  if (kind !== 'statements' || !property || !ordinal || !/^(0|[1-9]\d*)$/.test(ordinal)) return;
  const index = Number(ordinal);
  const siblings = rows.filter((row) => row.statement.property.id === property);
  if (!Number.isSafeInteger(index) || index >= siblings.length) return;
  const row = siblings[index]!;
  if (!literaryFields(read.release, type, locale).scalars.includes(property)) return;
  const statement = creationStatement(row.statement, read.release);
  let part: StatementInput | SnakInput = statement;
  let address = 'fact';
  if (nested[0] === 'qualifiers' && /^(0|[1-9]\d*)$/.test(nested[1] ?? '')) {
    const qualifier = statement.qualifiers?.[Number(nested[1])];
    if (!qualifier) return;
    part = qualifier;
    address = `qualifier-${nested[1]}`;
  } else if (
    nested[0] === 'references' &&
    /^(0|[1-9]\d*)$/.test(nested[1] ?? '') &&
    nested[2] === 'parts' &&
    /^(0|[1-9]\d*)$/.test(nested[3] ?? '')
  ) {
    const citation = statement.references[Number(nested[1])]?.parts[Number(nested[3])];
    if (!citation) return;
    part = citation;
    address = `reference-${nested[1]}-part-${nested[3]}`;
  }
  const suffix = nested.length
    ? '/' + nested.map((segment) => segment.replaceAll('~', '~0').replaceAll('/', '~1')).join('/')
    : '';
  const id = `literary-fact-${row.id}`;
  if (suffix === '/references')
    return {
      id: `${id}-references`,
      label: `${pickText(read.release.properties[property]!.labels, locale).text} ${index + 1} · ${m.correction_references({}, { locale: locale as never })}`,
    };
  const presented = presentStatementViolations(
    [{ pointer: `/statement${suffix}`, code: 'invalid_format' }],
    statement,
    read.release,
    locale,
    id,
  )[0]!;
  let field: string | undefined = (
    ['state', 'value', 'date', 'amount', 'unit', 'lowerBound', 'upperBound', 'text', 'language'] as const
  ).find((candidate) => presented.target === controlId(id, address, candidate));
  let target = presented.target;
  if (read.release.properties[part.property.id]?.datatype === 'time') {
    if (suffix.endsWith('/value/content/precision')) {
      field = 'precision';
      target = controlId(id, address, 'precision');
    } else if (suffix.endsWith('/value/content/time')) {
      field = 'year';
      target = controlId(id, address, 'year');
    }
  }
  if (!field) return;
  if (part !== statement) {
    const key = statementHolderKey(part);
    if (key === undefined) return;
    target = controlId(id, `part-${key}`, field);
  }
  const definition = read.release.properties[property]!;
  if (field === 'amount' && part === statement && bookCountInput(statement, definition))
    return {
      id: target,
      label: `${pickText(definition.labels, locale).text} · ${m.correction_error_count({}, { locale: locale as never })}`,
    };
  return {
    id: target,
    label: `${pickText(definition.labels, locale).text} ${index + 1} · ${presented.label}`,
  };
}

/** Keep confirmation attached to the private row, including when its definition retires. */
function InitialFactRemoval({
  row,
  disabled,
  locale,
  onRemove,
}: {
  row: InitialRow;
  disabled: boolean;
  locale: string;
  onRemove: () => void;
}) {
  const o = { locale: locale as never };
  const holder = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [confirmingId, setConfirmingId] = useState<string>();
  const confirming = confirmingId === row.id;
  const current = useRef({ disabled, id: row.id, onRemove });
  current.current = { disabled, id: row.id, onRemove };
  const editable = () => !current.current.disabled && current.current.id === row.id;
  useLayoutEffect(() => {
    if (disabled) return;
    if (confirming) cancel.current?.focus();
    else if (restoreFocus.current) {
      trigger.current?.focus();
      restoreFocus.current = false;
    }
  }, [confirming, disabled]);
  const cancelRemoval = () => {
    restoreFocus.current = true;
    setConfirmingId(undefined);
  };
  const remove = () => {
    const section = holder.current?.closest('section');
    if (!editable() || !section?.isConnected) return;
    const controls = [
      ...((section.closest('form') ?? section.closest('fieldset'))?.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, [tabindex="0"], [contenteditable="true"]',
      ) ?? []),
    ];
    const first = controls.findIndex((control) => section.contains(control));
    const last = controls.findLastIndex((control) => section.contains(control));
    [...controls.slice(last + 1), ...controls.slice(0, first).reverse()]
      .find(
        (control) =>
          !control.matches(':disabled, [aria-disabled="true"], [type="hidden"]') &&
          !control.closest('[hidden], [inert]'),
      )
      ?.focus();
    current.current.onRemove();
  };
  const hasContent = (value: unknown): boolean => {
    if (typeof value === 'string') return !!value.trim();
    if (value == null) return false;
    if (typeof value === 'object') return Object.values(value).some(hasContent);
    return true;
  };
  const populatedPart = (part: StatementInput | StatementInput['references'][number]['parts'][number]) =>
    part.value.type !== 'value' || hasContent(part.value.content);
  const populated =
    populatedPart(row.statement) ||
    row.statement.qualifiers?.some(populatedPart) ||
    row.statement.references.some((reference) => reference.parts.some(populatedPart));
  return (
    <div ref={holder}>
      {confirming ? (
        <div
          role="group"
          aria-label={m.candidate_confirm_title({ action: m.literary_remove_fact({}, o) }, o)}
          className="space-y-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelRemoval();
            }
          }}
        >
          <p>{m.candidate_confirm_title({ action: m.literary_remove_fact({}, o) }, o)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              ref={cancel}
              className={initialAction}
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={cancelRemoval}
            >
              {m.candidate_cancel({}, o)}
            </Button>
            <Button className={initialAction} type="button" variant="destructive" disabled={disabled} onClick={remove}>
              {m.literary_remove_fact({}, o)}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          ref={trigger}
          className={initialAction}
          type="button"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            if (editable()) populated ? setConfirmingId(row.id) : remove();
          }}
        >
          {m.literary_remove_fact({}, o)}
        </Button>
      )}
    </div>
  );
}

/** Optional initial facts share the scalar codecs. A row exists only after an explicit Add action. */
export function InitialFacts({
  type,
  read,
  locale,
  disabled,
  rows,
  change,
  canEdit = editableInitialFacts,
  reuse = null,
  focusCopy,
  onReuse,
  onReuseSelected,
  onReuseApply,
  onReuseCancel,
  onReuseRefresh,
  onReuseOpen,
}: {
  type: string;
  read: Ready;
  locale: string;
  disabled: boolean;
  rows: InitialRow[];
  change: (rows: InitialRow[]) => void;
  canEdit?: () => boolean;
  reuse?: LiteraryReuseState | null;
  focusCopy?: { holder: string; index: number; nonce: number };
  onReuse?: (row: InitialRow, index: number) => void;
  onReuseSelected?: (holders: string[]) => void;
  onReuseApply?: () => void;
  onReuseCancel?: () => void;
  onReuseRefresh?: () => void;
  onReuseOpen?: (holder: string, index: number) => void;
}) {
  const o = { locale: locale as never };
  const [property, setProperty] = useState('');
  const propertyId = useId();
  const latest = useRef({ rows, change });
  latest.current = { rows, change };
  const holders = useRef(new WeakMap<InitialRow, { row: object; statement: object }>());
  for (const row of rows) if (!holders.current.has(row)) holders.current.set(row, { row: {}, statement: {} });
  const observation = useMemo(() => ({}), [type, locale, read.release, disabled, canEdit]);
  const current = useRef<object | null>(observation);
  current.current = observation;
  const addFocus = useRef<{
    observation: object;
    row: InitialRow;
    source: HTMLButtonElement;
    release: () => void;
  } | null>(null);
  const cancelAddFocus = () => {
    addFocus.current?.release();
    addFocus.current = null;
  };
  useLayoutEffect(() => {
    current.current = observation;
    return () => {
      current.current = null;
      cancelAddFocus();
    };
  }, [observation]);
  const admitted = () => current.current === observation && !disabled && canEdit();
  useLayoutEffect(() => {
    const intent = addFocus.current;
    if (!intent) return;
    // Consume once: a missing, replaced or retired row cannot regain this intent later.
    cancelAddFocus();
    const row = latest.current.rows.find((row) => row.id === intent.row.id);
    const document = intent.source.ownerDocument;
    if (
      intent.observation !== observation ||
      !admitted() ||
      !row ||
      holders.current.get(row)?.row !== holders.current.get(intent.row)?.row ||
      (document.activeElement !== intent.source && document.activeElement !== document.body)
    )
      return;
    const target = document.getElementById(controlId(`literary-fact-${row.id}`, 'fact', 'state'));
    if (target?.isConnected && !target.matches(':disabled') && !target.closest('[hidden], [inert]')) target.focus();
  });
  if (!isLiteraryType(type)) return null;
  const fields = literaryFields(read.release, type, locale).scalars;
  const context: StatementFieldsRead = {
    release: read.release,
    source: null,
    public: { related: {}, subject: { type } },
  };
  const admittedRows = rows.filter((row) => fields.includes(row.statement.property.id));
  const reuseDrafts = literaryFactDrafts(admittedRows);
  const editable = () => canEdit();
  const currentRow = (row: InitialRow) => {
    const holder = holders.current.get(row);
    return admitted()
      ? latest.current.rows.find(
          (candidate) => candidate.id === row.id && holders.current.get(candidate)?.row === holder?.row,
        )
      : undefined;
  };
  const update = (row: InitialRow, statement: StatementInput) => {
    const next = currentRow(row);
    if (!next || holders.current.get(next)?.statement !== holders.current.get(row)?.statement) return;
    const replacement = { ...next, statement };
    holders.current.set(replacement, { row: holders.current.get(next)!.row, statement: {} });
    const updated = latest.current.rows.map((candidate) => (candidate === next ? replacement : candidate));
    latest.current = { ...latest.current, rows: updated };
    latest.current.change(updated);
  };
  return (
    <fieldset disabled={disabled} className="min-w-0 max-w-full">
      <legend className="max-w-full px-1 font-semibold [overflow-wrap:anywhere]">
        <span role="heading" aria-level={2}>
          {m.literary_bibliography({}, o)}
        </span>
      </legend>
      <ContentItemFrame as="div" className="min-w-0 space-y-4 rounded-xl bg-card p-4 sm:p-6 [overflow-wrap:anywhere]">
        <p className="text-sm text-muted-foreground">{m.literary_initial_help({}, o)}</p>
        {rows.map((row) => {
          const { id, statement } = row;
          const definition = read.release.properties[statement.property.id];
          const label = pickText(definition?.labels ?? {}, locale);
          return (
            <section id={`literary-fact-${id}`} key={id} aria-label={label.text} className="min-w-0">
              <ContentItemFrame
                as="div"
                className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4 [overflow-wrap:anywhere]"
              >
                {definition ? (
                  <StatementFields
                    creation
                    localDraft
                    stablePartAddresses
                    draft={statement}
                    current={context}
                    locale={locale}
                    feedback={{ id: `literary-fact-${id}`, errors: [] }}
                    guideReturn={`/${locale}/catalogue/literary`}
                    heading="h3"
                    change={(next) => update(row, next)}
                    reuse={
                      onReuse && editable() && admittedRows.length > 1
                        ? { disabled, onReuse: (index) => onReuse(row, index) }
                        : undefined
                    }
                    focusReference={focusCopy && focusCopy.holder === `literary-fact-${id}` ? focusCopy : undefined}
                  />
                ) : (
                  <EditorFailure locale={locale} reason="stale" />
                )}
                <InitialFactRemoval
                  row={row}
                  disabled={disabled}
                  locale={locale}
                  onRemove={() => {
                    const next = currentRow(row);
                    if (!next) return;
                    const updated = latest.current.rows.filter((candidate) => candidate !== next);
                    latest.current = { ...latest.current, rows: updated };
                    latest.current.change(updated);
                  }}
                />
              </ContentItemFrame>
            </section>
          );
        })}
        <div
          data-literary-property
          className="flex flex-wrap items-end gap-3 max-md:flex-col max-md:items-stretch pointer-coarse:flex-col pointer-coarse:items-stretch"
        >
          <Field className="w-full min-w-0 flex-1">
            <FieldLabel
              className="min-w-0 max-w-full flex-wrap whitespace-normal [overflow-wrap:anywhere]"
              htmlFor={propertyId}
            >
              {m.refinement_property({}, o)}
            </FieldLabel>
            <Select
              value={fields.includes(property) ? property : null}
              onValueChange={(nextSelectValue) => setProperty(nextSelectValue ?? '')}
            >
              <SelectTrigger id={propertyId} className={initialPropertySelect}>
                <SelectValue placeholder={m.refinement_choose_property({}, o)} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                  {fields
                    .filter(
                      (id) =>
                        read.release.properties[id]!.multivalued ||
                        !rows.some((row) => row.statement.property.id === id),
                    )
                    .map((id) => (
                      <SelectItem key={id} value={id}>
                        {pickText(read.release.properties[id]!.labels, locale).text}
                      </SelectItem>
                    ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Button
            type="button"
            variant="outline"
            className={initialAction}
            disabled={
              !fields.includes(property) ||
              rows.length >= 12 ||
              (!read.release.properties[property]?.multivalued &&
                rows.some((row) => row.statement.property.id === property))
            }
            onClick={(event) => {
              cancelAddFocus();
              const currentRows = latest.current.rows;
              if (
                !admitted() ||
                !fields.includes(property) ||
                currentRows.length >= 12 ||
                (!read.release.properties[property]?.multivalued &&
                  currentRows.some((row) => row.statement.property.id === property))
              )
                return;
              const row: InitialRow = {
                id: crypto.randomUUID(),
                statement: {
                  ...emptyCreationStatement(property, read.release),
                },
              };
              holders.current.set(row, { row: {}, statement: {} });
              const source = event.currentTarget;
              const document = source.ownerDocument;
              if (event.detail === 0 && document.activeElement === source) {
                const moved = (event: FocusEvent) => {
                  if (event.target !== source) cancelAddFocus();
                };
                document.addEventListener('focusin', moved);
                document.addEventListener('pointerdown', cancelAddFocus);
                addFocus.current = {
                  observation,
                  row,
                  source,
                  release: () => {
                    document.removeEventListener('focusin', moved);
                    document.removeEventListener('pointerdown', cancelAddFocus);
                  },
                };
              }
              const updated = [...currentRows, row];
              latest.current = { ...latest.current, rows: updated };
              latest.current.change(updated);
              setProperty('');
            }}
          >
            {m.correction_add({}, o)}
          </Button>
        </div>
        {reuse && onReuseSelected && onReuseApply && onReuseCancel && onReuseRefresh && onReuseOpen && (
          <ReferenceReusePanel
            source={reuse.source}
            drafts={reuseDrafts}
            selected={reuse.selected}
            read={literaryCreateFactsRead(read.release, type)}
            locale={locale}
            capture={reuse.capture}
            applied={reuse.applied}
            refused={reuse.refused}
            onSelected={onReuseSelected}
            onApply={onReuseApply}
            onCancel={onReuseCancel}
            onRefresh={onReuseRefresh}
            onOpen={onReuseOpen}
          />
        )}
      </ContentItemFrame>
    </fieldset>
  );
}

export const LiteraryProfile = catalogueEditor(LiteraryProfileLive);

function LiteraryProfileLive({
  id,
  visit,
  locale,
  session,
  transport,
  facts,
  review,
  relations,
  authored,
}: {
  id?: string | undefined;
  visit?: LiteraryCurrentVisit | undefined;
  address?: string | undefined;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  transport: LiteraryTransport;
  facts: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  relations?: ReactNode;
  authored?: ReactNode;
}) {
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const client = useQueryClient();
  const queryKey = ['literary-profile', id, locale, lifetime.generation];
  const query = useQuery({
    queryKey,
    queryFn: transport.load,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const readingKey = JSON.stringify([id, locale, lifetime.generation]);
  const refreshSequence = useRef(0);
  const [refresh, setRefresh] = useState({ key: readingKey, sequence: 0, pending: false });
  const readingRefresh = refresh.key === readingKey ? refresh : { key: readingKey, sequence: 0, pending: false };
  const [creationRetry, setCreationRetry] = useState<'pending' | 'settled'>();
  const creationRoot = useRef<HTMLElement>(null);
  const creationHeading = useRef<HTMLHeadingElement>(null);
  const creationOpener = useRef<HTMLButtonElement>(null);
  const creationAttempt = useRef<
    | {
        pending: boolean;
        keyboard: boolean;
        completed: boolean;
        session: string;
        release: () => void;
      }
    | undefined
  >(undefined);
  const creationSession = useRef(session);
  creationSession.current = session;
  if (creationAttempt.current && creationAttempt.current.session !== session) creationAttempt.current.keyboard = false;
  useLayoutEffect(() => () => creationAttempt.current?.release(), []);
  const creationPending = query.isPending || query.isFetching || creationRetry === 'pending';
  const creationMetadata = useRef<{ id: string | undefined; locale: string; value: Ready } | undefined>(undefined);
  if (!id && creationRetry !== 'pending' && !query.isError && query.data?.ok)
    creationMetadata.current = { id, locale, value: query.data };
  // A failed metadata refresh must not unmount the entered terms, facts or sealed create command.
  const previous = creationMetadata.current;
  const read = !id && previous?.locale === locale ? previous.value : undefined;
  const creationRecoverable = useRef(false);
  creationRecoverable.current = !id && !read && !creationPending;
  const retryCreation = (opener: HTMLButtonElement, detail: number) => {
    if (!lifetime.active() || !creationRecoverable.current || creationAttempt.current?.pending) return;
    const document = opener.ownerDocument;
    const attempt = {
      pending: true,
      keyboard: detail === 0 && document.activeElement === opener,
      completed: false,
      session,
      release: () => {
        document.removeEventListener('focusin', moved);
        document.removeEventListener('pointerdown', pointed, true);
      },
    };
    const moved = (event: FocusEvent) => {
      if (event.target !== opener) attempt.keyboard = false;
    };
    const pointed = () => {
      attempt.keyboard = false;
    };
    creationAttempt.current = attempt;
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', pointed, true);
    const settle = () => {
      if (!lifetime.active() || creationAttempt.current !== attempt) {
        attempt.release();
        return;
      }
      attempt.keyboard &&= document.activeElement === opener && creationSession.current === session;
      attempt.pending = false;
      attempt.completed = true;
      setCreationRetry('settled');
    };
    flushSync(() => setCreationRetry('pending'));
    try {
      void query.refetch({ cancelRefetch: false }).then(settle, settle);
    } catch {
      settle();
    }
  };
  useLayoutEffect(() => {
    const attempt = creationAttempt.current;
    if (!attempt?.completed || creationPending) return;
    attempt.completed = false;
    attempt.release();
    if (attempt.keyboard && lifetime.active()) (read ? creationHeading.current : creationOpener.current)?.focus();
  });
  const [drafts, setDrafts] = useState<Record<string, InitialRow[]>>({});
  const [reuse, setReuse] = useState<LiteraryReuseState | null>(null);
  const [focusCopy, setFocusCopy] = useState<{ holder: string; index: number; nonce: number }>();
  const [returnToStudio, setReturnToStudio] = useState(false);
  const expectedCreateType = useRef<string | undefined>(undefined);
  // Keep independently entered facts when switching Types; only the currently chosen Type is submitted.
  const latest = useRef(drafts);
  latest.current = drafts;
  function jump(id: string) {
    const target = creationRoot.current?.querySelector<HTMLElement>(`[id="${id}"]`);
    if (!target) return;
    for (let parent = target.parentElement; parent; parent = parent.parentElement)
      if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
    const focus =
      target.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ??
      (target.matches('input, select, textarea, button')
        ? target
        : target.querySelector<HTMLElement>(
            'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
          ));
    if (focus) focus.focus();
    else {
      target.setAttribute('tabindex', '-1');
      target.focus();
    }
  }
  function admitReader(id: string, reader: CreatedReader, expectedType: string): CreatedReader {
    return literaryAdmitCreatedReader(reader, id, expectedType);
  }
  const heading = (
    <header className="space-y-3">
      <ViewHeading
        label={id ? m.literary_title({}, o) : m.literary_create({}, o)}
        headingClassName={!id ? `font-sans ${keyboardFocus}` : 'font-sans text-lg sm:text-xl'}
        headingRef={!id ? creationHeading : undefined}
        headingTabIndex={!id ? -1 : undefined}
      />
    </header>
  );
  if (!id && !read)
    return (
      <article className="mx-auto max-w-4xl space-y-5 py-6">
        {heading}
        {creationPending ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : (
          <EditorFailure locale={locale} reason={query.data && !query.data.ok ? query.data.reason : 'unavailable'} />
        )}
        {(!query.isPending || creationRetry) && (
          <Button
            className="ui-control"
            ref={creationOpener}
            variant="outline"
            aria-disabled={creationPending}
            onBlur={() => {
              if (creationAttempt.current) creationAttempt.current.keyboard = false;
            }}
            onClick={(event) => retryCreation(event.currentTarget, event.detail)}
          >
            {m.catalogue_create_retry({}, o)}
          </Button>
        )}
      </article>
    );
  if (!id && read)
    return (
      <section ref={creationRoot} className="mx-auto max-w-3xl space-y-6 py-6">
        {heading}
        <CreateSubjectForm
          locale={locale}
          session={session}
          onNavigate={null}
          onAcknowledged={(subjectId) => setReturnToStudio(returnLiteraryReceipt(lifetime.reader, subjectId))}
          transport={{
            ...transport,
            definitions: async (refresh) => {
              // Query errors can retain successful data. Only the result of this read can admit new intent.
              let metadata = query.isError ? undefined : query.data;
              if (refresh || query.data?.ok === false) {
                const result = await query.refetch();
                metadata = result.isError ? undefined : result.data;
              }
              if (!lifetime.active()) return { ok: false as const, reason: 'denied' as const };
              if (!metadata?.ok) return { ok: false };
              // Keep preparation in sync with this successful release before the form can submit again.
              creationMetadata.current = { id, locale, value: metadata };
              return {
                ok: true,
                types: createTypes(metadata.release, locale).filter((type) => isLiteraryType(type.id)),
              };
            },
            submit: async (command) => {
              expectedCreateType.current = command.item.type;
              const result = await transport.submit(command);
              if (!lifetime.active()) return { ok: false as const, reason: 'denied' as const };
              if (!result.ok) return result;
              const expectedType = command.item.type;
              const reader = result.reader;
              return 'then' in reader
                ? { ...result, reader: reader.then((value) => admitReader(result.id, value, expectedType)) }
                : { ...result, reader: admitReader(result.id, reader, expectedType) };
            },
            read: async (created) => {
              const expectedType = expectedCreateType.current;
              return expectedType
                ? admitReader(created, await transport.read(created), expectedType)
                : { state: 'stale' as const };
            },
          }}
          profile={{
            scope: 'literary',
            retainTypeDrafts: true,
            initialLanguage: locale,
            titleChoices: {
              question: m.manga_grain({}, o),
              choice: (type) =>
                type === 'schema:BookSeries'
                  ? {
                      label: m.work_franchise_kind_book_series({}, o),
                      hint: m.literary_choice_series({}, o),
                      href: bookDiscoveryHref(locale, 'schema:BookSeries'),
                    }
                  : {
                      label: m.work_franchise_kind_book({}, o),
                      hint: m.literary_choice_book({}, o),
                      href: bookDiscoveryHref(locale, 'schema:Book'),
                    },
              more: (
                <p className="text-sm text-muted-foreground">
                  {m.literary_create_hint({}, o)}{' '}
                  {session !== 'signed-out' && (
                    <a
                      className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
                      href={bookDiscoveryHref(locale, 'schema:Book')}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {m.book_curate_search({}, o)} <ExternalLink aria-hidden className="inline size-3.5" />
                      <span className="sr-only"> {m.books_catalogue_new_tab({}, o)}</span>
                    </a>
                  )}
                </p>
              ),
              lookup: (type, title) =>
                title && isLiteraryType(type) ? (
                  <a
                    className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
                    href={bookDiscoveryHref(locale, type, title)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {m.literary_lookup({}, o)}
                    <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                    <span className="sr-only">{m.guide_new_tab({}, o)}</span>
                  </a>
                ) : null,
            },
            afterCreation: (id, item) => (
              <>
                {returnToStudio ? <p className="basis-full text-sm">{m.studio_opening_subject_return({}, o)}</p> : null}
                {item.type === 'schema:Book' && <PublicationEditorEntry work={id} locale={locale} />}
              </>
            ),
            metadata: {
              ready: !query.isError && query.data?.ok === true && !query.isFetching,
              pending: query.isFetching,
              failure: <p>{m.catalogue_create_unavailable({}, o)}</p>,
              // Retained choices support private drafts, including a Type that was subsequently retired.
              types: createTypes(read.release, locale).filter((type) => isLiteraryType(type.id)),
            },
            title: m.literary_create({}, o),
            hideHeading: true,
            href: `/${locale}/catalogue/literary`,
            labelLanguage: (type) => pickText(read.release.types[type]?.labels ?? {}, locale).lang ?? undefined,
            descriptionLanguage: (type) =>
              pickText(read.release.types[type]?.descriptions ?? {}, locale).lang ?? undefined,
            control: (pointer, type) => initialFactControl(pointer, latest.current[type] ?? [], read, type, locale),
            fields: (type, disabled, canEdit, invalidate) => {
              const rows = drafts[type] ?? [];
              const touch = () => invalidate?.();
              return (
                <InitialFacts
                  type={type}
                  read={read}
                  locale={locale}
                  disabled={disabled}
                  canEdit={canEdit}
                  rows={rows}
                  change={(next) => {
                    setDrafts((previous) => ({ ...previous, [type]: next }));
                    setReuse((currentReuse) =>
                      currentReuse &&
                      currentReuse.type === type &&
                      next.some((row) => literaryHolder(row) === currentReuse.source.holder)
                        ? currentReuse
                        : currentReuse?.type === type
                          ? null
                          : currentReuse,
                    );
                    touch();
                  }}
                  reuse={reuse && reuse.type === type ? reuse : null}
                  {...(focusCopy ? { focusCopy } : {})}
                  onReuse={(row, index) => {
                    if (!lifetime.active() || !canEdit()) return;
                    const next = captureLiteraryReuse(rows, type, row, index);
                    if (next) setReuse(next);
                  }}
                  onReuseSelected={(selected) => {
                    if (!lifetime.active() || !reuse) return;
                    setReuse({ ...reuse, selected, applied: [], refused: [] });
                  }}
                  onReuseApply={() => {
                    if (!lifetime.active() || !canEdit() || !reuse || reuse.type !== type) return;
                    const result = applyReuse(literaryFactDrafts(rows), reuse.source, reuse.selected, read.release);
                    setDrafts((previous) => ({
                      ...previous,
                      [type]: literaryFactsFromDrafts(result.drafts, previous[type] ?? []),
                    }));
                    setReuse({ ...reuse, applied: result.applied, refused: result.refused });
                    const first = result.applied[0];
                    if (first) setFocusCopy({ holder: first.holder, index: first.index, nonce: Date.now() });
                    touch();
                  }}
                  onReuseCancel={() => setReuse(null)}
                  onReuseRefresh={() => {
                    if (!lifetime.active() || !reuse) return;
                    const origin = rows.find((row) => literaryHolder(row) === reuse.source.holder);
                    const group = origin?.statement.references[reuse.source.groupIndex];
                    if (!origin || !group) return;
                    const source = { ...reuse.source, snapshot: cloneReferenceGroup(group) };
                    setReuse({
                      ...reuse,
                      source,
                      capture: captureReuse(source, literaryFactDrafts(rows)),
                      applied: [],
                      refused: [],
                    });
                  }}
                  onReuseOpen={(holder, index) => setFocusCopy({ holder, index, nonce: Date.now() })}
                />
              );
            },
            prepare: (item: InitialSubject) => {
              return literaryInitialItem(
                creationMetadata.current!.value.release,
                item,
                (latest.current[item.type] ?? []).map((row) => row.statement),
                locale,
              );
            },
            review: ({ item, stale, editTerm }) => (
              <LiteraryCreateReview
                item={item as LiteraryItem}
                release={creationMetadata.current?.value.release ?? read.release}
                locale={locale}
                stale={stale}
                editTerm={editTerm}
                onJump={jump}
                factId={(property, index) => {
                  const match = (latest.current[item.type] ?? []).filter(
                    (row) => row.statement.property.id === property,
                  )[index];
                  return match ? literaryHolder(match) : `literary-fact-${property}`;
                }}
              />
            ),
          }}
        />
      </section>
    );
  // A previous successful subject read is never authority for the current public page.
  const admitted =
    !readingRefresh.pending &&
    !query.isError &&
    query.data?.ok &&
    query.data.current?.public.subject.id === id &&
    (!visit ||
      (query.data.current?.public.subject.type === visit.type &&
        query.data.current?.public.subject.context === visit.context))
      ? query.data
      : undefined;
  const reload = () => {
    if (!id || !lifetime.active() || query.isFetching || readingRefresh.pending) return;
    const sequence = ++refreshSequence.current;
    const settle = () =>
      setRefresh((current) =>
        current.key === readingKey && current.sequence === sequence ? { ...current, pending: false } : current,
      );
    flushSync(() => setRefresh({ key: readingKey, sequence, pending: true }));
    try {
      void query.refetch().then(settle, settle);
    } catch {
      settle();
    }
  };
  return (
    <LiteraryCorrection
      read={admitted}
      locale={locale}
      session={session}
      visit={visit}
      reader={lifetime.reader}
      facts={facts}
      review={review}
      relations={relations}
      authored={authored}
      heading={heading}
      failure={query.isError ? 'unavailable' : query.data && !query.data.ok ? query.data.reason : undefined}
      pending={query.isPending || readingRefresh.pending}
      fetching={query.isFetching || readingRefresh.pending}
      revision={JSON.stringify([id, readingRefresh.sequence])}
      reload={reload}
      observe={(next) => {
        if (!lifetime.active()) return;
        const current =
          next.ok &&
          next.public.subject.id === id &&
          (!visit || (next.public.subject.type === visit.type && next.public.subject.context === visit.context));
        client.setQueryData<LiteraryRead>(
          queryKey,
          current
            ? { ok: true, release: next.release, current: next }
            : next.ok
              ? { ok: false, reason: 'stale' }
              : next,
        );
      }}
    />
  );
}

/** Only the holders retain a previous reading, so drafts and sealed commands survive refusal. */
function LiteraryCorrection({
  read,
  locale,
  session,
  visit,
  reader,
  facts,
  review,
  relations,
  authored,
  heading,
  failure,
  pending,
  fetching,
  revision,
  reload,
  observe,
}: {
  read: Ready | undefined;
  locale: string;
  session: string;
  visit?: LiteraryCurrentVisit | undefined;
  reader: string;
  facts: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  relations: ReactNode;
  authored: ReactNode;
  heading: ReactNode;
  failure: Parameters<typeof EditorFailure>[0]['reason'] | undefined;
  pending: boolean;
  fetching: boolean;
  revision: string;
  reload: () => void;
  observe: (next: EditorRead) => void;
}) {
  const o = { locale: locale as never };
  const retained = useRef<Ready | undefined>(undefined);
  if (read) retained.current = read;
  const privateRead = retained.current;
  const [opened, setOpened] = useState({ relations: false, authored: false });
  const current = read?.current;
  const subject = current?.public.subject;
  const title = pickText(subject?.labels ?? {}, locale);
  const section = useId();
  const href = subject ? subjectHref({ id: subject.id, label: title.text }, locale).href : '';
  const visible = !!current && session === 'signed-in';
  const lifetime = useEditorLifetime();
  const observation = useRef({ visible, token: {} });
  if (observation.current.visible !== visible) observation.current = { visible, token: {} };
  const token = observation.current.token;
  const canOpen = () => lifetime.active() && visible && observation.current.token === token;
  const reloadButton = useRef<HTMLButtonElement>(null);
  const keyboardReload = useRef(false);
  useLayoutEffect(() => {
    if (!keyboardReload.current || pending || fetching) return;
    keyboardReload.current = false;
    const button = reloadButton.current;
    if (button && button.ownerDocument.activeElement === button.ownerDocument.body) button.focus();
  }, [pending, fetching]);
  const reloadFields = (
    <Button
      ref={reloadButton}
      variant="ghost"
      size="sm"
      className="ui-control-sm"
      disabled={fetching || pending}
      onClick={(event) => {
        keyboardReload.current = event.detail === 0;
        reload();
      }}
    >
      {m.correction_reload({}, o)}
    </Button>
  );
  const privateFields = privateRead?.current
    ? literaryFields(privateRead.release, privateRead.current.public.subject.type, locale)
    : undefined;
  return (
    <CatalogueCurrentReading visible={visible} ready={visible} revision={revision}>
      <article className="mx-auto min-w-0 w-full max-w-4xl space-y-3 py-3">
        {!subject && (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            {heading}
            {reloadFields}
          </div>
        )}
        {pending && <p role="status">{m.candidate_loading({}, o)}</p>}
        {!current && !pending && <EditorFailure locale={locale} reason={failure ?? 'unavailable'} />}
        {subject && read && (
          <WorkIdentity
            summary={current?.public?.summary}
            heading="h1"
            actions={reloadFields}
            subject={subject}
            release={read.release}
            locale={locale}
            name={m.literary_identity({}, o)}
            href={href}
            help={
              <>
                {subject.type === 'schema:Book' && <p>{m.literary_grain({}, o)}</p>}
                {subject.type !== 'schema:Book' && <p>{m.facts_intro({}, o)}</p>}
              </>
            }
          >
            {visit && (
              <a className={workLink} href={visit.source}>
                {m.literary_visit_return({}, o)}
              </a>
            )}
            <a className={workLink} href={`${href}/changes`}>
              {m.changes_title({}, o)}
            </a>
            {subject.type === 'schema:Book' && <PublicationEditorEntry work={subject.id} locale={locale} />}
          </WorkIdentity>
        )}
        {current && session !== 'signed-in' && (
          <EditorFailure locale={locale} reason={session === 'signed-out' ? 'denied' : 'unavailable'} />
        )}
        {session === 'signed-in' && privateRead?.current && (
          <>
            {visible && current && privateFields && subject && (
              <div className="relative grid min-w-0 border-y border-border divide-y divide-border">
                <WorkSections
                  compact
                  title={title.text || m.subject_value_unlabelled({}, o)}
                  locale={locale}
                  sections={[
                    { id: section + '-bibliography', label: m.literary_bibliography({}, o) },
                    ...(privateFields.relations.length
                      ? [{ id: section + '-relations', label: m.literary_relations({}, o) }]
                      : []),
                    ...(privateFields.authored.length
                      ? [{ id: section + '-authored', label: m.authored_title({}, o) }]
                      : []),
                    ...(subject.type === 'schema:Book'
                      ? [{ id: section + '-publication', label: m.rw_works_publication({}, o) }]
                      : []),
                  ]}
                />
                <LiteraryCurrentAssertionInspection
                  read={current}
                  locale={locale}
                  visit={visit}
                  reader={reader}
                  effectiveReader={() => lifetime.reader}
                  revision={revision}
                  active={canOpen}
                  refresh={facts.read}
                  observe={observe}
                />
              </div>
            )}
            <section
              aria-label={visible ? m.literary_bibliography({}, o) : undefined}
              className="min-w-0 space-y-3 [&>article]:p-0"
            >
              {visible && current && (
                <>
                  <h2
                    id={section + '-bibliography'}
                    tabIndex={-1}
                    className={`${workSectionTarget} text-xl font-semibold`}
                  >
                    {m.literary_bibliography({}, o)}
                  </h2>
                  <WorkFactScope read={current} locale={locale} href={href} />
                </>
              )}
              <LiteraryFacts
                initial={privateRead.current}
                locale={locale}
                transport={facts}
                review={review}
                observe={observe}
              />
            </section>
            {!!privateFields?.relations.length && (
              <details
                onToggle={(event) => {
                  if (canOpen() && event.currentTarget.open)
                    setOpened((previous) => ({ ...previous, relations: true }));
                }}
                className="min-w-0 border-t border-border pt-4"
              >
                {visible && (
                  <>
                    <NativeDisclosureSummary
                      id={section + '-relations'}
                      className={`${workSectionTarget} ${disclosureSummary}`}
                    >
                      {m.literary_relations({}, o)}
                    </NativeDisclosureSummary>
                    <p className="my-4 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                      {m.literary_relations_help({}, o)}
                    </p>
                  </>
                )}
                {opened.relations && relations}
              </details>
            )}
            {!!privateFields?.authored.length && (
              <details
                onToggle={(event) => {
                  if (canOpen() && event.currentTarget.open) setOpened((previous) => ({ ...previous, authored: true }));
                }}
                className="min-w-0 border-t border-border pt-4"
              >
                {visible && (
                  <>
                    <NativeDisclosureSummary
                      id={section + '-authored'}
                      className={`${workSectionTarget} ${disclosureSummary}`}
                    >
                      {m.authored_title({}, o)}
                    </NativeDisclosureSummary>
                    <p className="my-4 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                      {m.literary_authored_help({}, o)}
                    </p>
                  </>
                )}
                {opened.authored && authored}
              </details>
            )}
          </>
        )}
        {visible && subject?.type === 'schema:Book' && (
          <div
            tabIndex={-1}
            role="group"
            aria-label={m.rw_works_publication({}, o)}
            id={section + '-publication'}
            className={workSectionTarget}
          >
            <BookRealmPublication
              key={subject.id}
              work={subject.id}
              title={title.text || m.subject_value_unlabelled({}, o)}
            />
          </div>
        )}
      </article>
    </CatalogueCurrentReading>
  );
}

/** Scalar reloads observe the same subject authority as the page reload, without another read. */
function LiteraryFacts({
  observe,
  transport,
  ...props
}: {
  initial: EditorRead;
  locale: string;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  observe: (next: EditorRead) => void;
}) {
  const active = useCurrentReadingActive();
  return (
    <SubjectFacts
      embedded
      {...props}
      transport={{
        ...transport,
        observeCounts: observe,
        read: async () => {
          if (!active()) throw new Error('Retired catalogue editor');
          let next: EditorRead;
          try {
            next = await transport.read();
          } catch {
            next = { ok: false, reason: 'unavailable' };
          }
          if (!active()) throw new Error('Retired catalogue editor');
          observe(next);
          return next;
        },
      }}
    />
  );
}
