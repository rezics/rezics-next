import { GroupIcon, PlusIcon, XIcon } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  FILTER_LIMITS,
  facetProperties,
  type FilterDocument,
  type FilterQualifier,
  type FilterRange,
} from '@rezics/filter';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { coverSrc } from '../media/cover-src';
import { localizedLabel } from './results';
import { useWorkspaceAdmission, useReaderAddress } from '../session/reader';
import { conditionPresetCatalogue, type ConditionPresetCatalogue } from './condition-preset-model';
import { ConditionPresetName } from './condition-preset';
import { ConditionRangeInput } from './condition-range-input';
import { quantityRange } from './refinement/range-draft';
import { ConditionCalendarRangeEditor } from './condition-calendar-range';
import { ConditionRangeMode } from './condition-range-mode';
import { quantityUnitChangeNeedsConfirmation, searchQuantityUnitText } from './condition-quantity';
import { ConditionLanguages } from './language-preferences';
import { ConditionSavedFilter, editSavedFilterTree, type SavedFilterEditMode } from './condition-saved-filter';
import {
  CONDITION_POINTER,
  conditionChoiceLabels,
  conditionFieldIssues,
  conditionTreeAdmission,
  type ConditionIssue,
  type ConditionMetadata,
} from './condition-editor-model';
import { findConditionErrorTarget, isConditionEditorPointer } from './condition-error-target';
import { conditionFieldChoices as buildConditionFieldChoices } from './condition-field-choices';
import { PredicateDescription } from './search-context/predicate';
import { changeConditionDirection, conditionDirection } from './condition-direction';
import {
  changeQualifierProperty,
  changeStatementProperty,
  resolveConditionPropertyChange,
  type ConditionPropertyTransition,
} from './condition-property-edit';
import { conditionDraftNodeAt, createConditionEditFocus } from './condition-edit-focus';
import { createRequestResourceConditionExtension } from './resource-condition-editor';
import type { RequestResourceInput } from './resource-condition-model';
import { conditionConceptProperty, type ConditionConceptLookup } from './condition-concept-model';
import { ConditionConceptPicker } from './condition-concept-picker';
import {
  appendConditionEntity,
  conditionEntityRequestIdentity,
  ConditionEntityLookupError,
  isConditionEntityIdentifier,
  resolveConditionEntityLabels,
  searchConditionEntities,
  type ConditionEntityContext,
  type ConditionEntityFailure,
  type ConditionEntityValueFailure,
  type ResolvedConditionEntity,
} from './condition-entity';
import {
  conditionTreeCanSubmit,
  createConditionDraftNode,
  editConditionDraftNode,
  editConditionTree,
  type ConditionDraftNode,
  type ConditionTreeEdit,
  type ConditionTreePath,
} from './condition-tree-edit';

type Choice = { value: string; labels: Record<string, string> };
/** Only authored operand text survives a Filters remount; reads and focus remain mounted-session state. */
export type ConditionEditorDraftState = {
  value: FilterDocument | undefined;
  node: ConditionDraftNode | undefined;
  owner: string;
  serial: number;
};

export function conditionEditorHasRawEdits(state: ConditionEditorDraftState | undefined): boolean {
  const edited = (node: ConditionDraftNode): boolean =>
    Boolean(node.calendar?.raw.invalid) ||
    Object.values(node.ranges).some(({ current }) =>
      current ? current.raw !== (current.value?.toString() ?? '') : false,
    ) ||
    node.children.some(edited);
  return state?.node ? edited(state.node) : false;
}

type MessageOptions = { locale: (typeof locales)[number] };
type PendingPropertyChange = {
  property: string;
  identity: string;
  occurrence: number;
  metadata: ConditionMetadata;
  transition: ConditionPropertyTransition;
};
type PendingUnitChange = {
  from: string | undefined;
  to: string | undefined;
  identity: string;
  magnitudes: readonly string[];
};
type EditorContext = {
  metadata: ConditionMetadata;
  identity: string;
  locale: string;
  options: MessageOptions;
  disabled: boolean;
  issues: readonly ConditionIssue[];
  values: Record<string, Choice[]>;
  entityLookup?: ConditionEntityContext | undefined;
  announce(message: string, pointer: string): void;
  canEditTree(path: ConditionTreePath, edit: ConditionTreeEdit): boolean;
  editTree(path: ConditionTreePath, edit: ConditionTreeEdit): boolean;
  changeCondition(path: ConditionTreePath, value: FilterDocument | undefined, retain: boolean): void;
  presets: ConditionPresetCatalogue;
  presetOwner: object;
  canSelectSavedFilter(path: ConditionTreePath, id: string, mode: SavedFilterEditMode): boolean;
  selectSavedFilter(path: ConditionTreePath, id: string, mode: SavedFilterEditMode): boolean;
  extension?: ConditionExtension | undefined;
  conceptLookup?: ConditionConceptLookup | undefined;
  preventImplicitSubmit?: ((event: KeyboardEvent<HTMLElement>) => void) | undefined;
};
/** A consumer can compose additional shared grammar leaves without a second tree editor or evaluator. */
export type ConditionExtension = {
  choices: { label: string; value: FilterDocument }[];
  label?(value: FilterDocument, context?: { locale: string }): string | undefined;
  render(
    value: FilterDocument,
    onChange: (value: FilterDocument) => void,
    context?: { pointer: string; locale: string; issues: readonly ConditionIssue[] },
  ): ReactNode;
};

const PRESET_OPERATIONS = [] as const;

const EMPTY_REQUEST_RESOURCES: RequestResourceInput = Object.freeze({});

function messageOptions(locale: string): MessageOptions {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

function fieldErrorText(code: string, field: string, options: MessageOptions) {
  if (code === 'required') return m.search_reader_condition_required({ field }, options);
  if (code === 'unsupported' || code === 'unknown_field')
    return m.search_reader_condition_unsupported({ field }, options);
  if (code === 'invalid_type') return m.search_reader_condition_type({ field }, options);
  if (code === 'invalid_format') return m.search_reader_condition_format({ field }, options);
  return m.search_reader_condition_invalid({ field }, options);
}

function summaryErrorText(issue: ConditionIssue, options: MessageOptions) {
  if (issue.pointer.startsWith('/text')) return m.condition_text_error({}, options);
  if (issue.pointer.startsWith('/cursor')) return m.condition_cursor_error({}, options);
  if (issue.code === 'out_of_range') return m.search_reader_condition_filter_review({}, options);
  return m.search_reader_condition_fields_review({}, options);
}

/** The existing Filters form composes shared fields; shadcn has no FilterDocument tree editor. */
export function ConditionEditor({
  value,
  onChange,
  metadata,
  locale,
  issues = [],
  values = {},
  disabled = false,
  entityLookup,
  languages,
  onLanguages,
  extension,
  conceptLookup,
  preventImplicitSubmit,
  requestResources,
  embedded = false,
  requestIdentity,
  showApply = true,
  submitCondition = true,
  framed = true,
  showHeading = true,
  draftState,
  onDraftInput,
  onResourceEditing,
}: {
  value?: FilterDocument | undefined;
  onChange(value: FilterDocument | undefined): void;
  metadata?: ConditionMetadata | undefined;
  locale: string;
  issues?: readonly ConditionIssue[];
  values?: Record<string, Choice[]>;
  disabled?: boolean;
  entityLookup?: ConditionEntityContext | undefined;
  languages?: string[] | undefined;
  onLanguages?(languages: string[]): void;
  extension?: ConditionExtension;
  conceptLookup?: ConditionConceptLookup;
  preventImplicitSubmit?: ((event: KeyboardEvent<HTMLElement>) => void) | undefined;
  /** Reader-bound choices for request-only resources. Supplied labels remain display data. */
  requestResources?: RequestResourceInput | false;
  embedded?: boolean;
  requestIdentity?: string | undefined;
  showApply?: boolean;
  submitCondition?: boolean;
  framed?: boolean;
  showHeading?: boolean;
  draftState?: { current: ConditionEditorDraftState | undefined };
  onDraftInput?: () => void;
  onResourceEditing?: (editing: boolean) => void;
}) {
  const options = messageOptions(locale);
  const { store, value: reader } = useWorkspaceAdmission(PRESET_OPERATIONS);
  const address = useReaderAddress(null, undefined, locale);
  const readerKey = JSON.stringify([reader.subject, reader.viewer, reader.observation?.id]);
  const root = useRef<HTMLDivElement>(null);
  const retainedDraft = draftState?.current;
  const serial = useRef(retainedDraft?.serial ?? 0);
  const nextKey = () => ++serial.current;
  let [session, setSession] = useState(() => ({
    value: retainedDraft ? retainedDraft.value : value,
    lifetime: {},
    node: retainedDraft ? retainedDraft.node : value ? createConditionDraftNode(value, nextKey) : undefined,
  }));
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const recovery = useRef(
    createConditionEditFocus({
      root: () => root.current,
      current: () => Boolean(root.current?.isConnected) && !disabledRef.current,
    }),
  );
  const focusOwner = JSON.stringify([
    locale,
    readerKey,
    address.key,
    requestIdentity,
    metadata?.digest,
    entityLookup ? conditionEntityRequestIdentity('condition-editor', '', [], entityLookup) : null,
    conceptLookup?.lifetimeKey,
  ]);
  const focusOwnerRef = useRef(focusOwner);
  const focusMetadataRef = useRef(metadata);
  if (focusOwnerRef.current !== focusOwner || focusMetadataRef.current !== metadata) {
    focusMetadataRef.current = metadata;
    recovery.current.cancel();
    focusOwnerRef.current = focusOwner;
  }
  // Only documents emitted by the current draft owner inherit its operand text. Revert and external
  // replacements start fresh, even when they reuse an earlier document object.
  const draftOwner = useRef(retainedDraft?.owner ?? focusOwner);
  if (session.value !== value || draftOwner.current !== focusOwner) {
    draftOwner.current = focusOwner;
    recovery.current.cancel();
    session = { value, lifetime: {}, node: value ? createConditionDraftNode(value, nextKey) : undefined };
    setSession(session);
  }
  if (draftState)
    draftState.current = { value: session.value, node: session.node, serial: serial.current, owner: focusOwner };
  useEffect(() => {
    const focus = recovery.current;
    return () => focus.cancel();
  }, []);
  useEffect(() => {
    if (disabled) recovery.current.cancel();
  }, [disabled]);
  const publish = (next: FilterDocument | undefined, node: ConditionDraftNode | undefined) => {
    session = { value: next, node, lifetime: session.lifetime };
    setSession(session);
    onChange(next);
  };
  const [announcement, setAnnouncement] = useState({ text: '', version: 0 });
  const announce = (message: string, pointer: string) => {
    setAnnouncement((previous) => ({ text: message, version: previous.version + 1 }));
    recovery.current.recover({
      pointer,
      nodeKey: conditionDraftNodeAt(session.node, pointer)?.key,
      source: root.current?.ownerDocument.activeElement ?? null,
    });
  };
  const canEditTree = (path: ConditionTreePath, edit: ConditionTreeEdit) =>
    value !== undefined && editConditionTree(value, path, edit).accepted;
  const editTree = (path: ConditionTreePath, edit: ConditionTreeEdit, retainReplacement = false) => {
    if (value === undefined) return false;
    const result = editConditionTree(value, path, edit);
    if (!result.accepted) return false;
    publish(result.value, editConditionDraftNode(session.node!, path, edit, nextKey, retainReplacement));
    return true;
  };
  const presets = useMemo(
    () => (metadata ? conditionPresetCatalogue(metadata, locale) : undefined),
    [metadata, locale],
  );
  const presetOwner = useMemo(() => ({}), [presets, focusOwner, session.lifetime]);
  const currentPresetOwner = useRef(presetOwner);
  currentPresetOwner.current = presetOwner;
  const presetCurrent = () => {
    const now = store.read();
    // Public address observation and the supplied locale own this editor. Ambient message locale may differ.
    return (
      currentPresetOwner.current === presetOwner &&
      readerKey === JSON.stringify([now.subject, now.viewer, now.observation?.id])
    );
  };
  const getSavedFilterEdit = (path: ConditionTreePath, id: string, mode: SavedFilterEditMode) => {
    if (!value || !admitsCondition || !presetCurrent()) return undefined;
    return editSavedFilterTree(value, path, id, mode, admitsCondition);
  };
  const canSelectSavedFilter = (path: ConditionTreePath, id: string, mode: SavedFilterEditMode) =>
    getSavedFilterEdit(path, id, mode) !== undefined;
  const selectSavedFilter = (path: ConditionTreePath, id: string, mode: SavedFilterEditMode) => {
    const next = getSavedFilterEdit(path, id, mode);
    if (!next) return false;
    const edit: ConditionTreeEdit =
      mode === 'append' ? { type: 'append', value: { saved: id } } : { type: 'replace', value: { saved: id } };
    publish(next, editConditionDraftNode(session.node!, path, edit, nextKey));
    return true;
  };
  const requestResourceInput = embedded
    ? undefined
    : requestResources === undefined
      ? !extension
        ? EMPTY_REQUEST_RESOURCES
        : undefined
      : requestResources || undefined;
  const [openResources, setOpenResources] = useState<string[]>([]);
  const editingResource = openResources.length > 0;
  const editResource = useCallback((id: string, open: boolean) => {
    setOpenResources((current) => {
      if (current.includes(id) === open) return current;
      return open ? [...current, id] : current.filter((field) => field !== id);
    });
  }, []);
  useLayoutEffect(() => {
    if (!editingResource || !onResourceEditing) return;
    onResourceEditing(true);
    return () => onResourceEditing(false);
  }, [editingResource, onResourceEditing]);
  const resourceExtension = useMemo(
    () =>
      requestResourceInput
        ? createRequestResourceConditionExtension(requestResourceInput, locale, editResource)
        : undefined,
    [requestResourceInput, locale, editResource],
  );
  const activeExtension = useMemo(() => {
    if (!extension) return resourceExtension;
    if (!resourceExtension) return extension;
    return {
      choices: [...extension.choices, ...resourceExtension.choices],
      label: (node: FilterDocument, detail?: { locale: string }) =>
        resourceExtension.label?.(node, detail) ?? extension.label?.(node, detail),
      render: (
        node: FilterDocument,
        change: (value: FilterDocument) => void,
        detail?: { pointer: string; locale: string; issues: readonly ConditionIssue[] },
      ) => resourceExtension.render(node, change, detail) ?? extension.render(node, change, detail),
    } satisfies ConditionExtension;
  }, [extension, resourceExtension]);
  const admissionOptions = useMemo(
    () =>
      requestResourceInput
        ? { requestResources: true, ...(extension ? { owner: true as const } : {}) }
        : extension
          ? { owner: true as const }
          : undefined,
    [requestResourceInput, extension],
  );
  const admitsCondition = useMemo(
    () => (metadata ? conditionTreeAdmission(metadata, admissionOptions) : undefined),
    [metadata, admissionOptions],
  );
  const context: EditorContext | undefined = metadata
    ? {
        metadata,
        identity: focusOwner,
        locale,
        options,
        disabled,
        issues,
        values,
        ...(entityLookup ? { entityLookup } : {}),
        announce,
        canEditTree,
        editTree,
        changeCondition: (path, next, retain) =>
          editTree(path, next ? { type: 'replace', value: next } : { type: 'remove' }, retain),
        presets: presets!,
        presetOwner,
        canSelectSavedFilter,
        selectSavedFilter,
        extension: activeExtension,
        conceptLookup,
        ...(preventImplicitSubmit ? { preventImplicitSubmit } : {}),
      }
    : undefined;
  return (
    <div
      ref={root}
      className={framed ? 'min-w-0 space-y-3 border-t border-border/60 pt-4' : 'min-w-0 space-y-3'}
      data-condition-editor
      onChange={onDraftInput}
    >
      {showHeading && <h2 className="font-medium">{m.condition_heading({}, options)}</h2>}
      {(!embedded || showHeading) && (
        <p className="text-sm text-muted-foreground">
          {embedded ? m.library_rule_hint({}, options) : m.condition_hint({}, options)}
        </p>
      )}
      {!embedded && (
        <details className="text-sm">
          <NativeDisclosureSummary className="cursor-pointer content-center rounded-sm px-1 text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            {m.search_reader_condition_limits_title({}, options)}
          </NativeDisclosureSummary>
          <p className="mt-1 text-muted-foreground">{m.search_reader_condition_limits({}, options)}</p>
        </details>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        <span key={announcement.version}>{announcement.text}</span>
      </p>
      {onLanguages && (
        <ConditionLanguages
          key={focusOwner}
          languages={languages ?? []}
          locale={locale}
          disabled={disabled}
          onChange={onLanguages}
        />
      )}
      {issues.length > 0 && (
        <div role="alert" tabIndex={-1} data-condition-errors className="space-y-1 text-sm text-destructive">
          {issues.map((issue, index) => (
            <p
              key={`${issue.pointer}:${issue.code}:${index}`}
              data-error-pointer={issue.pointer}
              data-error-code={issue.code}
            >
              {summaryErrorText(issue, options)}
              {isConditionEditorPointer(issue.pointer) && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="ml-2 ui-touch-target h-auto min-h-8 whitespace-normal"
                  onClick={() => findConditionErrorTarget(root.current, issue.pointer)?.element.focus()}
                >
                  {m.condition_error_jump_target({}, options)}
                </Button>
              )}
            </p>
          ))}
        </div>
      )}
      <fieldset disabled={disabled} className="min-w-0">
        {context ? (
          <>
            {value ? (
              <NodeEditor
                key={session.node!.key}
                draft={session.node!}
                value={value}
                pointer={CONDITION_POINTER}
                path={[]}
                context={context}
              />
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const next: FilterDocument = { and: [{ type: { in: [''] } }] };
                  publish(next, createConditionDraftNode(next, nextKey));
                  announce(m.condition_added({}, options), `${CONDITION_POINTER}/and/0`);
                }}
              >
                {m.condition_add({}, options)}
              </Button>
            )}
          </>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {m.condition_metadata_unavailable({}, options)}
          </p>
        )}
      </fieldset>
      {editingResource && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_resource_finish({}, options)}
        </p>
      )}
      {submitCondition && value && (
        <input type="hidden" name="condition" value={JSON.stringify(value)} disabled={editingResource} />
      )}
      {!embedded && showApply && (
        <Button
          type="submit"
          variant="outline"
          disabled={disabled || editingResource || !conditionTreeCanSubmit(value)}
        >
          {m.search_apply({}, options)}
        </Button>
      )}
    </div>
  );
}

function EditorField({
  context,
  pointer,
  label,
  children,
  exact = false,
  compact = false,
}: {
  context: EditorContext;
  pointer: string;
  label: string;
  exact?: boolean;
  compact?: boolean;
  children(props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }): ReactNode;
}) {
  const id = useId();
  const errors = conditionFieldIssues(context.issues, pointer).filter(
    (issue) => !exact || issue.pointer === pointer || pointer.startsWith(`${issue.pointer}/`),
  );
  const firstError = errors[0];
  const fieldSpecific = firstError && !exact && firstError.pointer === pointer && firstError.code !== 'out_of_range';
  return (
    <Field
      className="min-w-0 flex-1"
      data-invalid={errors.length > 0 || undefined}
      data-condition-field-pointer={pointer}
    >
      <FieldLabel htmlFor={id} className={compact ? 'sr-only' : 'wrap-anywhere'}>
        {label}
      </FieldLabel>
      {children({
        id,
        'aria-invalid': errors.length > 0,
        ...(errors.length ? { 'aria-describedby': `${id}-error` } : {}),
      })}
      {errors.length > 0 && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {fieldSpecific
            ? fieldErrorText(firstError!.code, label, context.options)
            : m.search_reader_condition_filter_review({}, context.options)}
        </p>
      )}
    </Field>
  );
}

type QualifierDraftIdentity = {
  draftKey: number;
  values: readonly FilterQualifier[];
  keys: string[];
};

function reconcileQualifierKeys(
  previous: QualifierDraftIdentity | undefined,
  draftKey: number,
  values: readonly FilterQualifier[],
  nextKey: () => string,
): QualifierDraftIdentity {
  if (!previous || previous.draftKey !== draftKey) return { draftKey, values, keys: values.map(() => nextKey()) };
  const used = new Set<number>();
  const keys = values.map((value, index) => {
    const sameOccurrence = previous.values.findIndex((candidate, at) => candidate === value && !used.has(at));
    if (sameOccurrence >= 0) {
      used.add(sameOccurrence);
      return previous.keys[sameOccurrence]!;
    }
    if (previous.values[index]?.property === value.property && !used.has(index)) {
      used.add(index);
      return previous.keys[index]!;
    }
    return nextKey();
  });
  return { draftKey, values, keys };
}

function QualifierRangeFields({
  qualifier,
  context,
  pointer,
  onChange,
}: {
  qualifier: Extract<FilterQualifier, { range: unknown }>;
  context: EditorContext;
  pointer: string;
  onChange(qualifier: FilterQualifier): void;
}) {
  const drafts = useRef({ gte: {}, lte: {} });
  const [pendingUnit, setPendingUnit] = useState<{ qualifier: typeof qualifier; unit: string }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogId = useId();
  const currentUnitChange = pendingUnit?.qualifier === qualifier ? pendingUnit : undefined;
  useEffect(() => {
    if (currentUnitChange && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [currentUnitChange]);
  const replaceUnit = (unit: string) =>
    onChange({
      property: qualifier.property,
      range: quantityRange(qualifier.property, unit, qualifier.range.gte?.toString(), qualifier.range.lte?.toString()),
    });
  return (
    <>
      {(['gte', 'lte'] as const).map((bound) => {
        const label =
          bound === 'gte' ? m.refinement_lower({}, context.options) : m.refinement_upper({}, context.options);
        return (
          <EditorField key={bound} context={context} pointer={`${pointer}/range/${bound}`} label={label}>
            {(props) => (
              <ConditionRangeInput
                {...props}
                datatype="quantity"
                draft={drafts.current[bound]}
                locale={context.locale}
                label={label}
                value={qualifier.range[bound]}
                onValue={(value) => {
                  const gte = bound === 'gte' ? value : qualifier.range.gte;
                  const lte = bound === 'lte' ? value : qualifier.range.lte;
                  onChange({
                    property: qualifier.property,
                    range: quantityRange(
                      qualifier.property,
                      qualifier.range.unit ?? '',
                      gte?.toString(),
                      lte?.toString(),
                    ),
                  });
                }}
              />
            )}
          </EditorField>
        );
      })}
      <EditorField context={context} pointer={`${pointer}/range/unit`} label={m.refinement_unit({}, context.options)}>
        {(props) => (
          <Select
            value={(qualifier.range.unit ?? '') === '' ? null : (qualifier.range.unit ?? '')}
            onValueChange={(nextSelectValue) =>
              quantityUnitChangeNeedsConfirmation(
                qualifier.range.unit,
                nextSelectValue ?? '',
                (['gte', 'lte'] as const).map((bound) => qualifier.range[bound]?.toString() ?? ''),
              )
                ? setPendingUnit({ qualifier, unit: nextSelectValue ?? '' })
                : replaceUnit(nextSelectValue ?? '')
            }
          >
            <SelectTrigger {...props} className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={null}>{m.refinement_choose_property({}, context.options)}</SelectItem>
                {context.metadata.properties[qualifier.property]?.units?.map((unit) => (
                  <SelectItem key={unit} value={unit}>
                    {unit}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
      </EditorField>
      {currentUnitChange && (
        <dialog
          ref={dialog}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={`${dialogId}-title`}
          aria-describedby={`${dialogId}-description`}
          className="max-w-lg rounded-xl bg-popover p-4 text-popover-foreground ring-1 ring-foreground/10 backdrop:bg-black/50"
          onCancel={(event) => {
            event.preventDefault();
            setPendingUnit(undefined);
          }}
        >
          <h2 id={`${dialogId}-title`} className="font-semibold">
            {m.search_quantity_unit_change_title({}, context.options)}
          </h2>
          <p id={`${dialogId}-description`} className="mt-2 text-sm text-muted-foreground">
            {m.search_quantity_unit_change_message(
              { from: qualifier.range.unit ?? '', to: currentUnitChange.unit },
              context.options,
            )}
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" autoFocus onClick={() => setPendingUnit(undefined)}>
              {m.search_quantity_unit_change_cancel({}, context.options)}
            </Button>
            <Button
              type="button"
              onClick={() => {
                replaceUnit(currentUnitChange.unit);
                setPendingUnit(undefined);
              }}
            >
              {m.search_quantity_unit_change_confirm({}, context.options)}
            </Button>
          </div>
        </dialog>
      )}
    </>
  );
}

function NodeEditor({
  value,
  draft,
  pointer,
  path,
  context,
}: {
  value: FilterDocument;
  draft: ConditionDraftNode;
  pointer: string;
  path: ConditionTreePath;
  context: EditorContext;
}) {
  const { options } = context;
  const qualifierIdentity = useRef<QualifierDraftIdentity | undefined>(undefined);
  const qualifierSerial = useRef(0);
  const qualifiers = 'statement' in value ? (value.statement.qualifiers ?? []) : [];
  const qualifierDraft = reconcileQualifierKeys(
    qualifierIdentity.current,
    draft.key,
    qualifiers,
    () => `qualifier-${++qualifierSerial.current}`,
  );
  qualifierIdentity.current = qualifierDraft;
  const onChange = (next: FilterDocument | undefined) => {
    const replacesRange =
      next &&
      'statement' in value &&
      'statement' in next &&
      value.statement.property !== next.statement.property &&
      (('range' in value.statement && value.statement.range.type === 'time') ||
        ('range' in value.statement ? value.statement.range : undefined) !==
          ('range' in next.statement ? next.statement.range : undefined));
    context.changeCondition(path, next, !replacesRange);
  };
  const groupOperator = 'and' in value ? 'and' : 'or' in value ? 'or' : undefined;
  const operator = groupOperator ?? ('not' in value ? 'not' : '');
  const group = 'and' in value ? value.and : 'or' in value ? value.or : undefined;
  const extensionLabel = context.extension?.label?.(value, { locale: context.locale });
  const label =
    extensionLabel ??
    (operator === 'and' ? (
      m.condition_and({}, options)
    ) : operator === 'or' ? (
      m.condition_or({}, options)
    ) : operator === 'not' ? (
      m.condition_not({}, options)
    ) : 'saved' in value ? (
      <>
        {m.condition_saved_filter_reference({}, options)}:{' '}
        <ConditionPresetName id={value.saved} catalogue={context.presets} />
      </>
    ) : 'type' in value ? (
      m.search_type({}, options)
    ) : 'statement' in value ? (
      m.condition_statement({}, options)
    ) : (
      m.condition_leaf({}, options)
    ));
  const extensionLeaf = context.extension?.render(value, onChange, {
    pointer,
    locale: context.locale,
    issues: context.issues,
  });
  const name = (labels: Record<string, string> | undefined, fallback: string) =>
    localizedLabel(labels ?? {}, context.locale).text || fallback;
  const property = 'statement' in value ? value.statement.property : undefined;
  const definition = property ? context.metadata.properties[property] : undefined;
  const statementValue = 'statement' in value ? value.statement : undefined;
  const [resolvedOperands, setResolvedOperands] = useState<
    { request: string; labels: Record<string, ResolvedConditionEntity> } | undefined
  >();
  const operandRequest =
    property && statementValue && 'in' in statementValue && context.entityLookup
      ? conditionEntityRequestIdentity(
          `${draft.key}:statement`,
          property,
          definition?.targets ?? [],
          context.entityLookup,
        )
      : undefined;
  const reportResolvedOperands = useCallback(
    (request: string, labels: Record<string, ResolvedConditionEntity>) => setResolvedOperands({ request, labels }),
    [],
  );
  const relationDirectionVisible = Boolean(
    statementValue &&
    (('inverse' in statementValue && statementValue.inverse === true) ||
      ('in' in statementValue && definition?.datatype === 'wikibase-item' && definition.relation)),
  );
  const selectedOperandLabels =
    statementValue && 'in' in statementValue
      ? statementValue.in.filter(Boolean).map((id) => {
          const resolved =
            operandRequest && resolvedOperands?.request === operandRequest
              ? resolvedOperands.labels[id.toLowerCase()]?.label
              : undefined;
          if (resolved) return resolved;
          if (!context.entityLookup)
            return name(context.values[property ?? '']?.find((choice) => choice.value === id)?.labels, id);
          return m.condition_entity_unresolved({}, options);
        })
      : [];
  const relationOperandLabel = selectedOperandLabels.length
    ? new Intl.ListFormat(messageOptions(context.locale).locale, { style: 'long', type: 'conjunction' }).format(
        selectedOperandLabels,
      )
    : m.condition_relation_operand_missing({}, options);
  const relationPropertyLabel = property
    ? name(definition?.labels, property)
    : m.refinement_choose_property({}, options);
  const direction = statementValue ? conditionDirection(statementValue) : 'direct';
  const relationChoices = relationDirectionVisible
    ? [
        {
          value: 'direct',
          label: m.condition_relation_direct(
            { property: relationPropertyLabel, values: relationOperandLabel },
            options,
          ),
        },
        {
          value: 'inverse',
          label: m.condition_relation_inverse(
            { property: relationPropertyLabel, values: relationOperandLabel },
            options,
          ),
        },
      ]
    : [];
  const range = 'statement' in value && 'range' in value.statement ? value.statement.range : undefined;
  const unitMessages = {
    missing: () => m.search_quantity_unit_missing({}, context.options),
    unitless: () => m.search_quantity_unitless_count({}, context.options),
    marker: (unit: string) => m.search_quantity_unit_marker({ unit }, context.options),
    notAdmitted: (unit: string) => m.search_quantity_unit_not_admitted({ unit }, context.options),
    unavailable: (unit: string) => m.search_quantity_unit_label_unavailable({ unit }, context.options),
  };
  const unitText = (unit: string | undefined, admitted: readonly string[] = definition?.units ?? []) =>
    searchQuantityUnitText(unit, admitted, context.locale, unitMessages);
  const rangeMagnitudes = (['gte', 'lte'] as const).map(
    (bound) => draft.ranges[bound].current?.raw ?? range?.[bound]?.toString() ?? '',
  );
  const rangeMagnitudeIdentity = JSON.stringify(rangeMagnitudes);
  const [pendingPropertyChange, setPendingPropertyChange] = useState<PendingPropertyChange>();
  const currentPropertyChange =
    pendingPropertyChange?.identity === context.identity &&
    pendingPropertyChange.occurrence === draft.key &&
    pendingPropertyChange.metadata === context.metadata &&
    pendingPropertyChange.transition.original === value
      ? pendingPropertyChange
      : undefined;
  const propertyChangeDialog = useRef<HTMLDialogElement>(null);
  const propertyChangeId = useId();
  const [pendingUnitChange, setPendingUnitChange] = useState<PendingUnitChange>();
  const unitChangeDialog = useRef<HTMLDialogElement>(null);
  const unitChangeId = useId();
  useEffect(() => {
    if (currentPropertyChange && propertyChangeDialog.current && !propertyChangeDialog.current.open) {
      propertyChangeDialog.current.showModal();
    }
  }, [currentPropertyChange]);
  useEffect(() => {
    if (
      pendingUnitChange?.identity === context.identity &&
      unitChangeDialog.current &&
      !unitChangeDialog.current.open
    ) {
      unitChangeDialog.current.showModal();
    }
  }, [context.identity, pendingUnitChange]);
  useEffect(() => {
    if (
      pendingUnitChange &&
      (context.disabled ||
        pendingUnitChange.identity !== context.identity ||
        range?.unit !== pendingUnitChange.from ||
        JSON.stringify(pendingUnitChange.magnitudes) !== rangeMagnitudeIdentity)
    ) {
      setPendingUnitChange(undefined);
    }
    if (pendingPropertyChange && (context.disabled || !currentPropertyChange)) setPendingPropertyChange(undefined);
  }, [
    context.disabled,
    context.identity,
    pendingPropertyChange,
    currentPropertyChange,
    pendingUnitChange,
    range?.unit,
    rangeMagnitudeIdentity,
  ]);
  const properties = facetProperties(context.metadata, Object.keys(context.metadata.types));
  const emptyPropertyChoice = { value: null, label: m.refinement_choose_property({}, options) };
  const fieldChoices = (ids: readonly string[], selected: string) => {
    const choices = ids.map((id) => ({
      value: id,
      label: name(context.metadata.properties[id]?.labels, id),
    }));
    return [
      emptyPropertyChoice,
      ...buildConditionFieldChoices(choices, selected, name(context.metadata.properties[selected]?.labels, selected)),
    ];
  };
  const statementPropertyChoices = statementValue ? fieldChoices(properties, statementValue.property) : [];
  const qualifierPropertyChoices = qualifiers.map(({ property }) =>
    fieldChoices(definition?.qualifiers ?? [], property),
  );
  const replaceStatement = (
    next: Partial<{
      property: string;
      in: readonly string[];
      range: FilterRange;
      qualifiers: readonly FilterQualifier[];
    }>,
  ) => {
    if (!('statement' in value)) return;
    onChange({ statement: { ...value.statement, ...next } });
  };
  const selectStatementProperty = (nextProperty: string) => {
    const transition = changeStatementProperty(value, nextProperty, context.metadata);
    setPendingPropertyChange(undefined);
    setPendingUnitChange(undefined);
    if (transition.requiresConfirmation)
      setPendingPropertyChange({
        property: nextProperty,
        identity: context.identity,
        occurrence: draft.key,
        metadata: context.metadata,
        transition,
      });
    else onChange(transition.next);
  };
  const selectQualifierProperty = (index: number, nextProperty: string) => {
    const transition = changeQualifierProperty(value, index, nextProperty, context.metadata.properties);
    setPendingPropertyChange(undefined);
    if (transition.requiresConfirmation)
      setPendingPropertyChange({
        property: nextProperty,
        identity: context.identity,
        occurrence: draft.key,
        metadata: context.metadata,
        transition,
      });
    else onChange(transition.next);
  };
  const resolvePendingPropertyChange = (confirmed: boolean) => {
    if (!currentPropertyChange || context.disabled) {
      setPendingPropertyChange(undefined);
      return;
    }
    onChange(resolveConditionPropertyChange(currentPropertyChange.transition, confirmed));
    setPendingPropertyChange(undefined);
    setPendingUnitChange(undefined);
  };
  const replaceRangeUnit = (unit: string | undefined) => {
    if (!range || range.type === 'time') return;
    if (property && (definition?.datatype === 'quantity' || range.type === 'quantity')) {
      replaceStatement({ range: quantityRange(property, unit ?? '', range.gte?.toString(), range.lte?.toString()) });
      return;
    }
    if (range.type === 'quantity') return;
    const next = { ...range };
    if (unit === undefined) delete next.unit;
    else next.unit = unit;
    replaceStatement({ range: next });
  };
  const resolvePendingUnitChange = (confirmed: boolean) => {
    if (!pendingUnitChange) return;
    if (
      confirmed &&
      pendingUnitChange.identity === context.identity &&
      range?.unit === pendingUnitChange.from &&
      JSON.stringify(pendingUnitChange.magnitudes) === rangeMagnitudeIdentity
    )
      replaceRangeUnit(pendingUnitChange.to);
    setPendingUnitChange(undefined);
  };
  const remove = () => {
    if (context.editTree(path, { type: 'remove' }))
      context.announce(m.condition_removed({}, options), pointer.replace(/\/(and|or)\/\d+$|\/not$/, ''));
  };
  return (
    <FieldSet
      className={
        path.length === 0
          ? 'min-w-0 gap-2'
          : operator
            ? 'min-w-0 gap-2 border-s-2 border-border ps-2'
            : 'min-w-0 gap-2 border-t border-border/70 py-1'
      }
      data-condition-pointer={pointer}
      data-condition-node={draft.key}
      tabIndex={-1}
    >
      <FieldLegend variant="label" className="sr-only">
        {label}
      </FieldLegend>
      <div className="flex min-w-0 items-center gap-2">
        {!operator && (
          <div aria-hidden="true" className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">
            {label}
          </div>
        )}
        <div className={operator ? 'min-w-0 flex-1' : 'shrink-0'}>
          <EditorField context={context} pointer={pointer} label={m.condition_group({}, options)} compact exact>
            {(props) => (
              <Select
                items={[
                  { value: 'and', label: m.condition_and({}, options) },
                  { value: 'or', label: m.condition_or({}, options) },
                  { value: 'not', label: m.condition_not({}, options) },
                ]}
                value={operator === '' ? null : operator}
                onValueChange={(nextSelectValue) => {
                  const next = nextSelectValue ?? '';
                  const changed =
                    next === 'and' || next === 'or' || next === 'not'
                      ? context.editTree(path, { type: 'operator', operator: next })
                      : next === '' && 'not' in value
                        ? context.editTree(path, { type: 'unwrap' })
                        : false;
                  if (changed) context.announce(m.condition_group_changed({}, options), pointer);
                }}
              >
                <SelectTrigger
                  {...props}
                  title={m.condition_group({}, options)}
                  className={
                    operator
                      ? 'w-full min-w-0'
                      : 'border-transparent bg-transparent px-2 text-muted-foreground hover:bg-muted'
                  }
                >
                  {operator ? <SelectValue /> : <GroupIcon aria-hidden="true" className="size-4" />}
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null} disabled={!!group}>
                      {operator === 'not' ? m.condition_unwrap({}, options) : m.condition_leaf({}, options)}
                    </SelectItem>
                    <SelectItem
                      value="and"
                      disabled={!context.canEditTree(path, { type: 'operator', operator: 'and' })}
                    >
                      {m.condition_and({}, options)}
                    </SelectItem>
                    <SelectItem value="or" disabled={!context.canEditTree(path, { type: 'operator', operator: 'or' })}>
                      {m.condition_or({}, options)}
                    </SelectItem>
                    <SelectItem
                      value="not"
                      disabled={operator === 'not' || !context.canEditTree(path, { type: 'operator', operator: 'not' })}
                    >
                      {m.condition_not({}, options)}
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </EditorField>
        </div>
        <Button type="button" variant="ghost" size="icon" title={m.condition_remove({}, options)} onClick={remove}>
          <XIcon aria-hidden="true" className="size-4" />
          <span className="sr-only">{m.condition_remove({}, options)}</span>
        </Button>
      </div>
      {group && (
        <>
          {group.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.condition_tree_empty_group({}, options)}
            </p>
          )}
          {group.map((child, index) => (
            <NodeEditor
              key={draft.children[index]!.key}
              draft={draft.children[index]!}
              value={child}
              pointer={`${pointer}/${operator}/${index}`}
              path={[...path, groupOperator!, index]}
              context={context}
            />
          ))}
          <details className="min-w-0 space-y-2 border-t border-border/70 text-sm">
            <NativeDisclosureSummary className="w-fit cursor-pointer content-center rounded-sm py-2 font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">
              {m.condition_add({}, options)}
            </NativeDisclosureSummary>
            <div className="flex flex-wrap gap-2">
              {(['type', 'statement'] as const).map((kind) => {
                const node: FilterDocument =
                  kind === 'type' ? { type: { in: [''] } } : { statement: { property: '', in: [''] } };
                const edit = { type: 'append', value: node } as const;
                return (
                  <Button
                    key={kind}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!context.canEditTree(path, edit)}
                    onClick={() => {
                      if (context.editTree(path, edit))
                        context.announce(m.condition_added({}, options), `${pointer}/${operator}/${group.length}`);
                    }}
                  >
                    {kind === 'type' ? m.condition_add_type({}, options) : m.condition_add_statement({}, options)}
                  </Button>
                );
              })}
              {context.extension?.choices.map((choice, index) => (
                <Button
                  key={index}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!context.canEditTree(path, { type: 'append', value: choice.value })}
                  onClick={() => {
                    if (context.editTree(path, { type: 'append', value: choice.value }))
                      context.announce(m.condition_added({}, options), `${pointer}/${operator}/${group.length}`);
                  }}
                >
                  {choice.label}
                </Button>
              ))}
            </div>
            <ConditionSavedFilter
              catalogue={context.presets}
              owner={context.presetOwner}
              locale={context.locale}
              canSelect={(id) => context.canSelectSavedFilter(path, id, 'append')}
              onSelect={(id) => {
                const added = context.selectSavedFilter(path, id, 'append');
                if (added) context.announce(m.condition_added({}, options), `${pointer}/${operator}/${group.length}`);
                return added;
              }}
            />
          </details>
        </>
      )}
      {'not' in value && (
        <NodeEditor
          key={draft.children[0]!.key}
          draft={draft.children[0]!}
          value={value.not}
          pointer={`${pointer}/not`}
          path={[...path, 'not']}
          context={context}
        />
      )}
      {extensionLeaf}
      {'type' in value && (
        <ValueFields
          context={context}
          closed
          pointer={`${pointer}/type/in`}
          values={value.type.in}
          choices={Object.entries(context.metadata.types).map(([value, definition]) => ({
            value,
            labels: definition.labels ?? {},
          }))}
          onChange={(selected) => onChange({ type: { in: selected } })}
        />
      )}
      {'statement' in value && (
        <>
          <EditorField
            context={context}
            pointer={`${pointer}/statement/property`}
            label={m.refinement_property({}, options)}
          >
            {(props) => (
              <Select
                items={statementPropertyChoices}
                value={property === '' ? null : property}
                onValueChange={(nextSelectValue) => {
                  selectStatementProperty(nextSelectValue ?? '');
                }}
              >
                <SelectTrigger {...props} className="w-full min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {statementPropertyChoices.map(({ value, label }) => (
                      <SelectItem key={value ?? ''} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </EditorField>

          {relationDirectionVisible && (
            <EditorField
              context={context}
              pointer={`${pointer}/statement/inverse`}
              label={m.condition_relation_direction({}, options)}
            >
              {(props) => (
                <Select
                  items={relationChoices}
                  value={direction}
                  onValueChange={(nextSelectValue) => {
                    const next = nextSelectValue ?? '';
                    if (next !== 'direct' && next !== 'inverse') return;
                    onChange(changeConditionDirection(value, next));
                    context.announce(
                      m.condition_relation_direction_changed({}, options),
                      `${pointer}/statement/inverse`,
                    );
                  }}
                >
                  <SelectTrigger
                    {...props}
                    className="min-h-11 w-full min-w-0 rounded-xl text-start whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none"
                  >
                    <SelectValue className="min-w-0 wrap-anywhere" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {relationChoices.map(({ value, label }) => (
                        <SelectItem
                          key={value}
                          value={value}
                          className="min-w-0 *:min-w-0 *:whitespace-normal *:wrap-anywhere"
                        >
                          {label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </EditorField>
          )}
          {range ? (
            <>
              {definition?.datatype === 'time' && (
                <ConditionRangeMode
                  key={`mode:${property}`}
                  range={range}
                  locale={context.locale}
                  onChange={(next) => {
                    context.changeCondition(path, { statement: { ...value.statement, range: next } }, false);
                    context.announce(m.condition_range_replace_title({}, options), pointer);
                  }}
                />
              )}
              {range.type === 'time' ? (
                <ConditionCalendarRangeEditor
                  key={`calendar:${property}`}
                  range={range}
                  property={property!}
                  draft={draft}
                  locale={context.locale}
                  onChange={(next) => replaceStatement({ range: next })}
                  field={(bound, input) => (
                    <EditorField
                      key={bound}
                      context={context}
                      pointer={`${pointer}/statement/range/${bound}`}
                      label={bound === 'gte' ? m.refinement_lower({}, options) : m.refinement_upper({}, options)}
                    >
                      {input}
                    </EditorField>
                  )}
                />
              ) : (
                (['gte', 'lte'] as const).map((bound) => {
                  const label = bound === 'gte' ? m.refinement_lower({}, options) : m.refinement_upper({}, options);
                  return (
                    <EditorField
                      key={bound}
                      context={context}
                      pointer={`${pointer}/statement/range/${bound}`}
                      label={label}
                    >
                      {(props) => (
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <ConditionRangeInput
                            {...props}
                            draft={draft.ranges[bound]}
                            datatype={definition?.datatype === 'time' ? 'time' : 'quantity'}
                            locale={context.locale}
                            label={label}
                            value={range[bound]}
                            onValue={(value) => {
                              if (definition?.datatype === 'quantity') {
                                const gte = bound === 'gte' ? value : range.gte;
                                const lte = bound === 'lte' ? value : range.lte;
                                replaceStatement({
                                  range: quantityRange(property!, range.unit ?? '', gte?.toString(), lte?.toString()),
                                });
                                return;
                              }
                              if (range.type === 'quantity' || typeof value === 'string') return;
                              const next = { ...range };
                              if (value === undefined) delete next[bound];
                              else next[bound] = value;
                              replaceStatement({ range: next });
                            }}
                          />
                          {definition?.datatype === 'quantity' && (
                            <span
                              className="min-w-0 max-w-full wrap-anywhere text-sm text-muted-foreground"
                              title={range.unit}
                              data-unit-id={range.unit}
                            >
                              {unitText(range.unit, definition.units ?? [])}
                            </span>
                          )}
                        </div>
                      )}
                    </EditorField>
                  );
                })
              )}
              {definition?.datatype === 'quantity' && range.type !== 'time' && (
                <p className="text-sm text-muted-foreground">{m.search_quantity_range_help({}, options)}</p>
              )}
              {definition?.datatype === 'time' && range.type !== 'time' && (
                <p className="text-sm text-muted-foreground">{m.refinement_year_hint({}, options)}</p>
              )}
              {range.type !== 'time' && (definition?.datatype !== 'time' || range.unit !== undefined) && (
                <EditorField
                  context={context}
                  pointer={`${pointer}/statement/range/unit`}
                  label={m.refinement_unit({}, options)}
                >
                  {(props) => (
                    <Select
                      value={(range.unit ?? '') === '' ? null : (range.unit ?? '')}
                      onValueChange={(nextSelectValue) => {
                        const nextUnit = (nextSelectValue ?? '') || undefined;
                        if (quantityUnitChangeNeedsConfirmation(range.unit, nextUnit, rangeMagnitudes)) {
                          setPendingUnitChange({
                            from: range.unit,
                            to: nextUnit,
                            identity: context.identity,
                            magnitudes: rangeMagnitudes,
                          });
                        } else replaceRangeUnit(nextUnit);
                      }}
                    >
                      <SelectTrigger {...props} className="w-full min-w-0">
                        <SelectValue>{unitText(range.unit, definition?.units ?? [])}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={null}>{unitText(undefined, definition?.units ?? [])}</SelectItem>
                          {range.unit && !definition?.units?.includes(range.unit) && (
                            <SelectItem value={range.unit} title={range.unit}>
                              {unitText(range.unit, definition?.units ?? [])}
                            </SelectItem>
                          )}
                          {definition?.units?.map((unit) => (
                            <SelectItem key={unit} value={unit} title={unit}>
                              {unitText(unit, definition.units ?? [])}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                </EditorField>
              )}
            </>
          ) : (
            'in' in value.statement && (
              <>
                <ValueFields
                  context={context}
                  pointer={`${pointer}/statement/in`}
                  values={value.statement.in}
                  choices={context.values[property ?? '']}
                  entity={
                    definition?.datatype === 'wikibase-item' && property
                      ? {
                          property,
                          targets: definition.targets ?? [],
                          occurrence: `${draft.key}:statement`,
                          nodeKey: draft.key,
                        }
                      : undefined
                  }
                  onResolvedLabels={reportResolvedOperands}
                  onChange={(selected) => replaceStatement({ in: selected })}
                />
                {context.conceptLookup && (value.statement.concept || conditionConceptProperty(definition)) && (
                  <ConditionConceptPicker
                    key={`${context.conceptLookup.lifetimeKey ?? context.conceptLookup.key}:${pointer}:${property}`}
                    value={value}
                    lookup={context.conceptLookup}
                    locale={context.locale}
                    disabled={context.disabled}
                    preventImplicitSubmit={context.preventImplicitSubmit}
                    onChange={(next) => onChange(next)}
                  />
                )}
              </>
            )
          )}
          {value.statement.qualifiers?.map((qualifier, index) => (
            <FieldSet
              key={qualifierDraft.keys[index]}
              className="min-w-0 gap-3 border-t border-border/60 pt-3"
              data-condition-pointer={`${pointer}/statement/qualifiers/${index}`}
              tabIndex={-1}
            >
              <FieldLegend variant="label" className="min-w-0 wrap-anywhere">
                {m.condition_qualifier({}, options)}
              </FieldLegend>
              <EditorField
                context={context}
                pointer={`${pointer}/statement/qualifiers/${index}/property`}
                label={m.refinement_property({}, options)}
              >
                {(props) => (
                  <Select
                    items={qualifierPropertyChoices[index]!}
                    value={qualifier.property === '' ? null : qualifier.property}
                    onValueChange={(nextSelectValue) => selectQualifierProperty(index, nextSelectValue ?? '')}
                  >
                    <SelectTrigger {...props} className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {qualifierPropertyChoices[index]!.map(({ value, label }) => (
                          <SelectItem key={value ?? ''} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              </EditorField>
              {'range' in qualifier ? (
                <QualifierRangeFields
                  key={qualifier.property}
                  qualifier={qualifier}
                  context={context}
                  pointer={`${pointer}/statement/qualifiers/${index}`}
                  onChange={(next) =>
                    replaceStatement({
                      qualifiers: value.statement.qualifiers!.map((entry, at) => (at === index ? next : entry)),
                    })
                  }
                />
              ) : (
                <ValueFields
                  context={context}
                  pointer={`${pointer}/statement/qualifiers/${index}/in`}
                  values={qualifier.in}
                  choices={context.values[qualifier.property]}
                  entity={
                    context.metadata.properties[qualifier.property]?.datatype === 'wikibase-item'
                      ? {
                          property: qualifier.property,
                          targets: context.metadata.properties[qualifier.property]?.targets ?? [],
                          occurrence: `${draft.key}:${qualifierDraft.keys[index]}`,
                          nodeKey: draft.key,
                        }
                      : undefined
                  }
                  onChange={(selected) =>
                    replaceStatement({
                      qualifiers: value.statement.qualifiers!.map((entry, at) =>
                        at === index ? { property: entry.property, in: selected } : entry,
                      ),
                    })
                  }
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const qualifiers = value.statement.qualifiers!.filter((_, at) => at !== index);
                  const { qualifiers: _old, ...statement } = value.statement;
                  onChange({ statement: { ...statement, ...(qualifiers.length ? { qualifiers } : {}) } });
                  context.announce(m.condition_removed({}, options), pointer);
                }}
              >
                {m.condition_remove({}, options)}
              </Button>
            </FieldSet>
          ))}
          {!!definition?.qualifiers?.length && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={(value.statement.qualifiers?.length ?? 0) >= FILTER_LIMITS.qualifiers}
              onClick={() => {
                replaceStatement({ qualifiers: [...(value.statement.qualifiers ?? []), { property: '', in: [''] }] });
                context.announce(m.condition_added({}, options), pointer);
              }}
            >
              {m.condition_add_qualifier({}, options)}
            </Button>
          )}
        </>
      )}
      {'saved' in value && !extensionLeaf && (
        <ConditionSavedFilter
          catalogue={context.presets}
          owner={context.presetOwner}
          value={value.saved}
          locale={context.locale}
          canSelect={(id) => context.canSelectSavedFilter(path, id, 'replace')}
          onSelect={(id) => {
            const replaced = context.selectSavedFilter(path, id, 'replace');
            if (replaced)
              context.announce(m.condition_saved_filter_label({ id: context.presets.display(id) }, options), pointer);
            return replaced;
          }}
        />
      )}
      {'owner' in value && !extensionLeaf && (
        <p className="text-sm text-muted-foreground">{m.condition_retained({}, options)}</p>
      )}
      {currentPropertyChange && (
        <dialog
          ref={propertyChangeDialog}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={`${propertyChangeId}-title`}
          aria-describedby={`${propertyChangeId}-description`}
          className="max-w-lg rounded-xl bg-popover p-4 text-popover-foreground ring-1 ring-foreground/10 backdrop:bg-black/50"
          onCancel={(event) => {
            event.preventDefault();
            resolvePendingPropertyChange(false);
          }}
        >
          <h2 id={`${propertyChangeId}-title`} className="font-semibold">
            {m.condition_property_change_title({}, options)}
          </h2>
          <p className="mt-2 font-medium">
            {currentPropertyChange.property
              ? name(
                  context.metadata.properties[currentPropertyChange.property]?.labels,
                  currentPropertyChange.property,
                )
              : m.refinement_choose_property({}, options)}
          </p>
          <p id={`${propertyChangeId}-description`} className="mt-2 text-sm text-muted-foreground">
            {m.condition_property_change_message({}, options)}
          </p>
          {'statement' in currentPropertyChange.transition.original &&
            'inverse' in currentPropertyChange.transition.original.statement &&
            currentPropertyChange.transition.original.statement.inverse === true &&
            'statement' in currentPropertyChange.transition.next &&
            conditionDirection(currentPropertyChange.transition.next.statement) === 'direct' && (
              <p className="mt-2 text-sm">{m.condition_property_change_direction_reset({}, options)}</p>
            )}
          <div className="mt-2 space-y-2" data-property-change-review>
            {[currentPropertyChange.transition.original, currentPropertyChange.transition.next].map(
              (condition, index) => (
                <div key={index} data-property-change-version={index === 0 ? 'original' : 'next'}>
                  <PredicateDescription
                    value={condition}
                    locale={context.locale}
                    presentation={{
                      property: (id) => name(context.metadata.properties[id]?.labels, id),
                      catalogueType: (id) => name(context.metadata.types[id]?.labels, id),
                      discoveryType: (id) => id,
                      value: (id, operand) =>
                        (id === property && operandRequest && resolvedOperands?.request === operandRequest
                          ? resolvedOperands.labels[operand.toLowerCase()]?.label
                          : undefined) ??
                        name(context.values[id]?.find((choice) => choice.value === operand)?.labels, operand),
                      conceptScheme: (id) => id,
                    }}
                  />
                </div>
              ),
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" autoFocus onClick={() => resolvePendingPropertyChange(false)}>
              {m.condition_property_change_cancel({}, options)}
            </Button>
            <Button type="button" onClick={() => resolvePendingPropertyChange(true)}>
              {m.condition_property_change_confirm({}, options)}
            </Button>
          </div>
        </dialog>
      )}
      {pendingUnitChange?.identity === context.identity && (
        <dialog
          ref={unitChangeDialog}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={`${unitChangeId}-title`}
          aria-describedby={`${unitChangeId}-description`}
          className="max-w-lg rounded-xl bg-popover p-4 text-popover-foreground ring-1 ring-foreground/10 backdrop:bg-black/50"
          onCancel={(event) => {
            event.preventDefault();
            resolvePendingUnitChange(false);
          }}
        >
          <h2 id={`${unitChangeId}-title`} className="font-semibold">
            {m.search_quantity_unit_change_title({}, options)}
          </h2>
          <p id={`${unitChangeId}-description`} className="mt-2 text-sm text-muted-foreground">
            {m.search_quantity_unit_change_message(
              {
                from: unitText(pendingUnitChange.from, definition?.units ?? []),
                to: unitText(pendingUnitChange.to, definition?.units ?? []),
              },
              options,
            )}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            <code title={pendingUnitChange.from} className="wrap-anywhere">
              {pendingUnitChange.from ?? ''}
            </code>
            {' → '}
            <code title={pendingUnitChange.to} className="wrap-anywhere">
              {pendingUnitChange.to ?? ''}
            </code>
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" autoFocus onClick={() => resolvePendingUnitChange(false)}>
              {m.search_quantity_unit_change_cancel({}, options)}
            </Button>
            <Button type="button" onClick={() => resolvePendingUnitChange(true)}>
              {m.search_quantity_unit_change_confirm({}, options)}
            </Button>
          </div>
        </dialog>
      )}
    </FieldSet>
  );
}

function conditionEntityFailure(error: unknown): ConditionEntityFailure {
  if (error instanceof ConditionEntityLookupError) return error.failure;
  throw error;
}

function conditionEntityFailureText(failure: ConditionEntityFailure, options: MessageOptions): string {
  if (failure === 'restart') return m.search_suggestions_restart({}, options);
  if (failure === 'credentials') return m.search_suggestions_credentials({}, options);
  if (failure === 'invalid') return m.search_suggestions_invalid({}, options);
  if (failure === 'metadata') return m.condition_metadata_unavailable({}, options);
  if (failure === 'preparing') return m.search_suggestions_preparing({}, options);
  return m.search_suggestions_unavailable({}, options);
}

function conditionEntityValueFailureText(failure: ConditionEntityValueFailure, options: MessageOptions): string {
  if (failure === 'invalid') return m.condition_entity_invalid({}, options);
  if (failure === 'preparing') return m.condition_entity_preparing({}, options);
  return m.condition_entity_label_unavailable({}, options);
}

function ConditionEntityValues({
  values,
  onChange,
  pointer,
  property,
  targets,
  occurrence,
  nodeKey,
  lookup,
  onResolvedLabels,
  context,
}: {
  values: readonly string[];
  onChange(values: string[]): void;
  pointer: string;
  property: string;
  targets: readonly string[];
  occurrence: string;
  nodeKey: number;
  lookup: ConditionEntityContext;
  onResolvedLabels?: ((request: string, labels: Record<string, ResolvedConditionEntity>) => void) | undefined;
  context: EditorContext;
}) {
  const { options } = context;
  const targetsKey = JSON.stringify(targets);
  const valuesKey = JSON.stringify(values);
  const requestIdentity = conditionEntityRequestIdentity(occurrence, property, targets, lookup);
  const requestContext = useMemo(() => lookup, [requestIdentity]);
  const targetTypes = useMemo(() => targets, [targetsKey]);
  const identifiers = [
    ...new Set(values.filter(isConditionEntityIdentifier).map((value) => value.toLowerCase())),
  ].slice(0, FILTER_LIMITS.in);
  const [resolved, setResolved] = useState<Record<string, { label: string; type: string }>>({});
  const [resolveFailure, setResolveFailure] = useState<ConditionEntityFailure>();
  const [suggestionFailure, setSuggestionFailure] = useState<ConditionEntityFailure>();
  const [resolvingIds, setResolvingIds] = useState<string[]>(() => (context.disabled ? [] : identifiers));
  const [valueFailures, setValueFailures] = useState<Record<string, ConditionEntityValueFailure>>({});
  const [retry, setRetry] = useState(0);
  const attempted = useRef(new Set<string>());
  const [withheld, setWithheld] = useState<string[]>([]);
  const emptyValueIndex = values.findIndex((value) => value === '');
  const pickerNumber = emptyValueIndex >= 0 ? emptyValueIndex + 1 : values.length + 1;
  const chooserPointer = `${pointer}/chooser`;

  useEffect(() => {
    const current = new Set(identifiers);
    for (const id of attempted.current) if (!current.has(id)) attempted.current.delete(id);
    setResolved((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => current.has(id))));
    setWithheld((previous) => previous.filter((id) => current.has(id)));
    setValueFailures((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => current.has(id))));
    setSuggestionFailure(undefined);
  }, [identifiers.join('|')]);

  useEffect(() => onResolvedLabels?.(requestIdentity, resolved), [onResolvedLabels, requestIdentity, resolved]);

  useEffect(() => {
    if (context.disabled) {
      setResolvingIds([]);
      return;
    }
    if (resolveFailure) {
      setResolvingIds([]);
      return;
    }
    const needed = identifiers.filter((id) => !resolved[id] && !attempted.current.has(id));
    if (!needed.length) {
      setResolvingIds([]);
      return;
    }
    if (!requestContext.available || targetTypes.length === 0) {
      setResolveFailure(requestContext.available ? 'metadata' : 'unavailable');
      setResolvingIds([]);
      return;
    }

    const controller = new AbortController();
    let active = true;
    let completed = false;
    for (const id of needed) attempted.current.add(id);
    setResolvingIds(needed);
    void resolveConditionEntityLabels(needed, targetTypes, requestContext, controller.signal)
      .then(({ labels, withheld: hidden, failures }) => {
        if (!active) return;
        completed = true;
        setResolved((previous) => ({ ...previous, ...labels }));
        setWithheld((previous) => [...new Set([...previous.filter((id) => !needed.includes(id)), ...hidden])]);
        setValueFailures((previous) => ({
          ...Object.fromEntries(Object.entries(previous).filter(([id]) => !needed.includes(id))),
          ...failures,
        }));
      })
      .catch((error) => {
        if (!active || controller.signal.aborted) return;
        completed = true;
        const failure = conditionEntityFailure(error);
        if (failure === 'credentials' || failure === 'restart' || failure === 'metadata') {
          onResolvedLabels?.(requestIdentity, {});
          setResolved({});
          setWithheld([]);
          setValueFailures({});
          setResolveFailure(failure);
          return;
        }
        throw error;
      })
      .finally(() => {
        if (active) setResolvingIds((previous) => previous.filter((id) => !needed.includes(id)));
      });
    return () => {
      active = false;
      controller.abort();
      if (!completed) for (const id of needed) attempted.current.delete(id);
    };
  }, [context.disabled, identifiers.join('|'), requestContext, retry, resolveFailure, resolved, targetTypes]);

  const search = useCallback(
    async (query: string, signal: AbortSignal) => {
      setSuggestionFailure(undefined);
      try {
        return await searchConditionEntities(query, targetTypes, requestContext, signal);
      } catch (error) {
        if (!signal.aborted) setSuggestionFailure(conditionEntityFailure(error));
        throw error;
      }
    },
    [requestContext, targetTypes],
  );

  const removeValue = (index: number) => {
    const next = values.filter((_, at) => at !== index);
    onChange(next.length ? next : ['']);
    context.announce(
      m.condition_removed({}, options),
      requestContext.available && targetTypes.length > 0
        ? chooserPointer
        : pointer.replace(/\/(type|statement).*$/, ''),
    );
  };
  const canResolve = requestContext.available && targetTypes.length > 0 && !context.disabled;
  const retryLabel = (id: string, index: number) => {
    if (!canResolve || resolveFailure || resolvingIds.length > 0 || !identifiers.includes(id) || resolved[id]) return;
    attempted.current.delete(id);
    setWithheld((previous) => previous.filter((value) => value !== id));
    setValueFailures((previous) => Object.fromEntries(Object.entries(previous).filter(([value]) => value !== id)));
    context.announce(m.condition_entity_resolving({}, options), `${pointer}/${index}`);
    setRetry((version) => version + 1);
  };
  const resolving = resolvingIds.length > 0;
  const peers = identityPeers(
    values,
    (value) => value,
    (value) => {
      const item = resolved[value.toLowerCase()];
      return [item?.label, item?.type];
    },
  );

  return (
    <div
      className="min-w-0 space-y-2"
      data-condition-entity-property={property}
      data-condition-pointer={pointer}
      data-condition-node={nodeKey}
      aria-busy={resolving}
    >
      {values.map((value, index) => {
        const id = value.toLowerCase();
        const selected = resolved[id];
        const invalid = value !== '' && !isConditionEntityIdentifier(value);
        const hidden = withheld.includes(id);
        const valueFailure = valueFailures[id];
        const loading = resolvingIds.includes(id);
        const feedback = invalid
          ? m.condition_entity_invalid({}, options)
          : hidden
            ? m.condition_entity_unresolved({}, options)
            : valueFailure
              ? conditionEntityValueFailureText(valueFailure, options)
              : loading
                ? m.condition_entity_resolving({}, options)
                : undefined;
        const retryable = hidden || valueFailure === 'unavailable' || valueFailure === 'preparing';
        return (
          <div key={`${occurrence}:${index}`} className="flex min-w-0 flex-wrap items-end gap-2">
            <EditorField
              context={context}
              pointer={`${pointer}/${index}`}
              label={m.condition_value({ number: index + 1 }, options)}
            >
              {(props) => (
                <div className="min-w-0 flex-1 space-y-1">
                  {selected ? (
                    <div className="flex min-h-11 items-center gap-1">
                      <output {...props} dir="auto" className="min-w-0 wrap-anywhere text-sm font-medium">
                        {selected.label}
                        <span className="ms-2 text-xs font-normal text-muted-foreground">{selected.type}</span>
                      </output>
                      {peers.has(value) ? (
                        <ResourceIdentifier value={value} peers={peers.get(value)} locale={context.locale} />
                      ) : (
                        <ResourceDetails
                          label={`${m.catalogue_technical_details({}, options)} · ${selected.label}`}
                          locale={context.locale}
                        >
                          <ResourceIdentifier locale={context.locale} value={value} full />
                        </ResourceDetails>
                      )}
                    </div>
                  ) : value ? (
                    <output {...props} className="flex min-h-11 items-center">
                      <ResourceIdentifier value={value} peers={peers.get(value)} locale={context.locale} />
                    </output>
                  ) : (
                    <Input {...props} readOnly value="" placeholder={m.condition_choose_value({}, options)} />
                  )}
                  {feedback ? (
                    <p role={loading ? 'status' : 'alert'} className="text-sm text-destructive">
                      {feedback}
                    </p>
                  ) : null}
                </div>
              )}
            </EditorField>
            {retryable && canResolve && !resolveFailure ? (
              <Button
                type="button"
                variant="outline"
                aria-label={m.condition_entity_retry_label({ number: index + 1 }, options)}
                disabled={resolving}
                onClick={() => retryLabel(id, index)}
              >
                {m.subject_view_retry({}, options)}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              aria-label={m.refinement_remove({ value: m.condition_value({ number: index + 1 }, options) }, options)}
              onClick={() => removeValue(index)}
            >
              {m.condition_remove({}, options)}
            </Button>
          </div>
        );
      })}
      {values.length === 0 ? (
        <div className="flex items-end gap-1">
          <EditorField context={context} pointer={`${pointer}/0`} label={m.condition_value({ number: 1 }, options)}>
            {(props) => <Input {...props} readOnly value="" placeholder={m.condition_choose_value({}, options)} />}
          </EditorField>
        </div>
      ) : null}
      {requestContext.available && targetTypes.length > 0 ? (
        <Field className="min-w-0" data-condition-pointer={chooserPointer} data-condition-node={nodeKey} tabIndex={-1}>
          <FieldLabel>{m.condition_value({ number: pickerNumber }, options)}</FieldLabel>
          <EntityPicker
            key={`${occurrence}:${valuesKey}`}
            search={search}
            src={coverSrc}
            label={m.condition_value({ number: pickerNumber }, options)}
            placeholder={m.condition_choose_value({}, options)}
            value={[]}
            onValueChange={(selected) => {
              const candidate = selected[0];
              if (!candidate) return;
              const next = appendConditionEntity(values, candidate.id);
              if (next.some((entry, index) => entry !== values[index])) {
                onChange(next);
                context.announce(m.condition_added({}, options), chooserPointer);
              }
            }}
            disabled={context.disabled || (values.length >= FILTER_LIMITS.in && !values.includes(''))}
            className="min-w-0"
          />
        </Field>
      ) : null}
      {resolveFailure ? (
        <p role="alert" className="text-sm text-destructive">
          {conditionEntityFailureText(resolveFailure, options)}
        </p>
      ) : null}
      {suggestionFailure ? (
        <p role="alert" className="text-sm text-destructive">
          {conditionEntityFailureText(suggestionFailure, options)}
        </p>
      ) : null}
      {!requestContext.available && !resolveFailure ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_suggestions_unavailable({}, options)}
        </p>
      ) : null}
      {requestContext.available && targetTypes.length === 0 && !resolveFailure ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.condition_metadata_unavailable({}, options)}
        </p>
      ) : null}
    </div>
  );
}

function ValueFields({
  values,
  choices,
  onChange,
  pointer,
  context,
  closed = false,
  entity,
  onResolvedLabels,
}: {
  values: readonly string[];
  choices?: Choice[] | undefined;
  onChange(values: string[]): void;
  pointer: string;
  context: EditorContext;
  closed?: boolean;
  entity?: { property: string; targets: readonly string[]; occurrence: string; nodeKey: number } | undefined;
  onResolvedLabels?: ((request: string, labels: Record<string, ResolvedConditionEntity>) => void) | undefined;
}) {
  if (entity && context.entityLookup)
    return (
      <ConditionEntityValues
        key={conditionEntityRequestIdentity(entity.occurrence, entity.property, entity.targets, context.entityLookup)}
        values={values}
        onChange={onChange}
        pointer={pointer}
        property={entity.property}
        targets={entity.targets}
        occurrence={entity.occurrence}
        nodeKey={entity.nodeKey}
        lookup={context.entityLookup}
        onResolvedLabels={onResolvedLabels}
        context={context}
      />
    );
  const choicesId = useId();
  const options = closed
    ? conditionChoiceLabels(
        (choices ?? []).map(({ value, labels }) => ({ value, label: localizedLabel(labels, context.locale).text })),
      )
    : [];
  const addValue = () => {
    onChange([...values, '']);
    context.announce(m.condition_added({}, context.options), pointer.replace(/\/(type|statement).*$/, ''));
  };
  return (
    <div className="min-w-0 space-y-2">
      {!closed && !!choices?.length && (
        <datalist id={choicesId}>
          {choices.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {localizedLabel(entry.labels, context.locale).text || entry.value}
            </option>
          ))}
        </datalist>
      )}
      {values.map((value, index) => (
        <div key={index} className="flex min-w-0 items-end gap-2">
          <EditorField
            context={context}
            compact={values.length === 1 && pointer.endsWith('/type/in')}
            pointer={`${pointer}/${index}`}
            label={m.condition_value({ number: index + 1 }, context.options)}
          >
            {(props) =>
              closed && choices?.length ? (
                <Select
                  items={options}
                  value={value === '' ? null : value}
                  onValueChange={(nextSelectValue) =>
                    onChange(values.map((entry, at) => (at === index ? (nextSelectValue ?? '') : entry)))
                  }
                >
                  <SelectTrigger {...props} className="w-full min-w-0">
                    <SelectValue placeholder={m.condition_choose_value({}, context.options)} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={null}>{m.condition_choose_value({}, context.options)}</SelectItem>
                      {value && !choices.some((entry) => entry.value === value) && (
                        <SelectItem value={value}>{value}</SelectItem>
                      )}
                      {options.map((entry) => (
                        <SelectItem key={entry.value} value={entry.value}>
                          {entry.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  {...props}
                  value={value}
                  list={choices?.length ? choicesId : undefined}
                  onChange={(event) =>
                    onChange(values.map((entry, at) => (at === index ? event.currentTarget.value : entry)))
                  }
                />
              )
            }
          </EditorField>
          {values.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={m.refinement_remove(
                { value: m.condition_value({ number: index + 1 }, context.options) },
                context.options,
              )}
              onClick={() => {
                onChange(values.filter((_, at) => at !== index));
                context.announce(
                  m.condition_removed({}, context.options),
                  pointer.replace(/\/(type|statement).*$/, ''),
                );
              }}
            >
              <XIcon aria-hidden="true" className="size-4" />
            </Button>
          )}
          {index === values.length - 1 && (
            <Button
              type="button"
              variant="ghost"
              title={m.condition_add_value({}, context.options)}
              size="icon"
              disabled={values.length >= FILTER_LIMITS.in}
              onClick={addValue}
            >
              <PlusIcon aria-hidden="true" className="size-4" />
              <span className="sr-only">{m.condition_add_value({}, context.options)}</span>
            </Button>
          )}
        </div>
      ))}
      {!values.length && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={values.length >= FILTER_LIMITS.in}
          onClick={addValue}
        >
          {m.condition_add_value({}, context.options)}
        </Button>
      )}
    </div>
  );
}
