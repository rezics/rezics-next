import { EditionCorrectionIdentity } from './edition-correction-identity';
import { CatalogueLanguageInput } from './catalogue-name-fields';
import { CorrectionEntry } from './correction-entry';
import type { CorrectionSubjectIdentity } from './correction-subject';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { cn } from '@rezics/ui/utils';
import { galleryItemHref } from './subject-gallery/placement';
import { defaultReader } from '../../subject/reader';
import { isPostPlacement } from '@rezics/definitions/about-post';
import { EventFields, eventFields } from './event-fields';
import { AboutPostFields } from './about-post-fields';
import { usePendingProperty } from './pending-property';
import { fallbackFieldName } from './field-name';
import { InitialStatement } from './initial-statement';
import { CitedWorkPicker, citedWorkProperty, referenceProperties } from './cited-work-picker';
import {
  ArtworkProposal,
  ArtworkStatementPreview,
  GalleryProposalImage,
  SubjectArtworkEditor,
  artworkQualifiers,
  cropCaptionIncludes,
  cropControlIncludes,
} from '../../subject/artwork-editor';
import { assetCodeLabel, assetCodeOptions, releasedCodeOptions } from './asset-codes';
import { workRoles } from './work-roles';
import { assetMeasurementUnit } from './asset-measurement';
import { FileSourceFields } from './file-source-fields';
import { ProposalOutcomeLink } from './proposal-outcome-link';
import { ReportedSourceCitation } from './reported-source-citation';
import { firstStatementControl } from './statement-focus';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { FormActions } from '@rezics/ui/form-layout';
import { SubjectEditHeading } from './subject-edit-layout';
import { watchDestinations } from './watch-evidence';
import { StatementReferenceGroups } from './statement-reference-groups';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import type { MouseEvent, ReactNode } from 'react';
import type { PropertyDefinition } from '@rezics/definitions';
import { isGameReleaseWorkLink } from '@rezics/definitions/contract';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import {
  AuthoringDepartureBoundary,
  useAuthoringDeparture,
  type AuthoringLocation,
} from '../../threads/authoring-departure';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { CandidateValue } from '../pages/scalar-value';
import { pageText, isRecord } from '../pages/shared';
import { m } from '../../paraglide/messages.js';
import { canSaveCounts, isBookCount } from './book-counts';
import { DefinitionGuideLink } from './definition-guide-view';
import { DefinitionMeaning } from './definition-meaning';
import { CandidateReview } from '../../subject/candidate-review';
import type { CandidateTransport } from '../../subject/candidates';
import { subjectHref } from '../../subject/load-subject';
import { ContributionLifecycle } from './contribution-lifecycle-view';
import type { ContributionAddress, ContributionTransport } from './contribution-lifecycle';
import {
  applyEditorReload,
  bookCountInput,
  correctionInspectionAvailability,
  correctionProposalAvailability,
  editableScalar,
  gregorianCalendar,
  statementCalendars,
  initialEditorDraft,
  proposalDecision,
  proposalFromDraft,
  type EditorRead,
  type EditorTransport,
  type ProposalCommand,
  type ProposalResult,
  type SnakInput,
  type StatementInput,
} from './statement-edit-application';
import type { StatementFieldsRead, StatementScalarRead } from './statement-editor-contract';
import { PartValue, StatementReadingProvider, type StatementReadingPort } from './statement-reading';
import { quantityUnitLabel, unitSymbols } from '../../subject/quantity-presentation';

import {
  controlId,
  presentStatementViolations,
  type ScalarFeedback,
  type ScalarField,
  type StatementFeedback,
} from './statement-validation-presentation';
import { statementDraftChanged } from './statement-editor-navigation';
import { citesUrl, duplicateReferenceGroups, localStatementAdditions, referenceGroupLimit } from './reference-reuse';

type StatementRemovalKind = 'qualifier' | 'reference' | 'part';
const statementHolderKeys = new WeakMap<object, number>();
export function statementHolderKey(value: object): number | undefined {
  return statementHolderKeys.get(value);
}
export { PartValue };
export type { StatementFieldsRead };

const actionClassName = 'ui-control text-center';
const inputClassName = 'min-w-0';
// Size shared Select triggers with their neighboring editable fields.
const selectClassName = 'w-full min-w-0 max-w-full';
const labelClassName = 'min-w-0 max-w-full flex-wrap whitespace-normal [overflow-wrap:anywhere]';
const sectionClassName =
  'min-w-0 space-y-3 [overflow-wrap:anywhere] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const headingClassName = 'min-w-0 text-lg font-semibold leading-snug [overflow-wrap:anywhere]';
const linkClassName =
  'inline-flex max-w-full items-center whitespace-normal underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
// Scope the composed review/recovery controls here without changing the other review callers.
const reviewControlsClassName = [
  'min-w-0 space-y-4 [overflow-wrap:anywhere]',
  '[&_[data-slot=button]]:max-w-full [&_[data-slot=button]]:whitespace-normal',
  '[&_[data-slot=select-trigger]]:w-full [&_[data-slot=select-trigger]]:min-w-0',
  '[&_label]:min-w-0 [&_label]:flex-wrap',
  '[&_label]:max-w-full [&_label]:whitespace-normal [&_label]:[overflow-wrap:anywhere]',
  '[&_[data-slot=button]]:[overflow-wrap:anywhere]',
  '[&_[role=status]_a]:inline-flex',
  '[&_[role=status]_a]:max-w-full [&_[role=status]_a]:items-center [&_[role=status]_a]:min-h-11',
].join(' ');

export { ScalarControl };

export function EditorFailure({
  reason,
  locale,
  id,
  tabIndex,
}: {
  reason: string;
  locale: string;
  id?: string;
  tabIndex?: number;
}) {
  const o = { locale: locale as never };
  return (
    <p id={id} role="alert" tabIndex={tabIndex}>
      {reason === 'denied'
        ? m.correction_denied({}, o)
        : reason === 'stale'
          ? m.correction_stale({}, o)
          : reason === 'invalid'
            ? m.correction_invalid({}, o)
            : m.correction_unavailable({}, o)}
    </p>
  );
}

export function StatementViolationLinks({
  feedback,
  locale,
  active,
}: {
  feedback: StatementFeedback;
  locale: string;
  active: () => boolean;
}) {
  if (!feedback.errors.length) return null;
  const o = { locale: locale as never };
  return (
    <ul className="list-disc space-y-2 ps-5 text-sm" aria-label={m.correction_errors({}, o)}>
      {feedback.errors.map((error) => (
        <li key={error.id} id={error.id}>
          <a
            className={`${linkClassName} font-medium`}
            href={`#${error.target}`}
            onClick={(event) => {
              event.preventDefault();
              if (!active()) return;
              const target = event.currentTarget.ownerDocument.getElementById(error.target);
              target?.focus();
              target?.scrollIntoView?.({ block: 'center' });
            }}
          >
            {error.label}
          </a>
          <p>{error.instruction}</p>
        </li>
      ))}
    </ul>
  );
}

const statementAddress = (location: AuthoringLocation) => JSON.stringify([location.pathname, location.search]);

function StatementEditorNavigation({ dirty, pending }: { dirty: boolean; pending: boolean }) {
  const lifetime = useEditorLifetime();
  useAuthoringDeparture(
    () => lifetime.active() && (dirty || pending),
    () => pending,
    JSON.stringify([dirty, pending]),
    undefined,
    lifetime.retire,
    undefined,
    {
      title: m.thread_authoring_discard_title(),
      unsaved: m.thread_authoring_discard_unsaved(),
      pending: m.thread_authoring_discard_pending(),
    },
    statementAddress,
  );
  return null;
}

function ScalarControl({
  part,
  definition,
  read,
  locale,
  onChange,
  feedback,
  ariaLabel,
  unitLabel,
  compactDate = false,
  directCount = false,
  languageLabel,
  concrete = false,
}: {
  concrete?: boolean;
  compactDate?: boolean;
  directCount?: boolean;
  languageLabel?: string | undefined;
  feedback?: ScalarFeedback | undefined;
  ariaLabel?: string | undefined;
  part: SnakInput;
  definition: PropertyDefinition | undefined;
  read: StatementScalarRead;
  locale: string;
  onChange: (value: SnakInput['value']) => void;
  unitLabel?: ((id: string) => string | null) | undefined;
}) {
  const localId = useId();
  const id = (field: string) => controlId(feedback?.id ?? localId, feedback?.address ?? 'scalar', field);
  const invalid = (field: ScalarField) => {
    const compound = definition?.datatype === 'quantity' || definition?.datatype === 'monolingualtext';
    const errors =
      feedback?.errors.filter(
        (error) =>
          error.target === id(field) ||
          (field === 'date' && (error.target === id('precision') || error.target === id('year'))) ||
          (compound && field !== 'state' && error.target === id('value')),
      ) ?? [];
    return {
      'aria-invalid': errors.length ? (true as const) : undefined,
      'aria-describedby': errors.length ? errors.map((error) => error.id).join(' ') : undefined,
    };
  };
  const control = (field: ScalarField) => ({ id: id(field), ...invalid(field) });
  const o = { locale: locale as never };
  const content = part.value.type === 'value' ? part.value.content : undefined;
  const schema = definition && isRecord(definition.value) ? definition.value : {};
  const roles = definition?.datatype === 'string' && workRoles(part.property.id, locale);
  const codeOptions =
    definition?.datatype !== 'string'
      ? []
      : roles
        ? releasedCodeOptions(schema.pattern)
        : assetCodeOptions(part.property.id, schema.pattern);
  const codeLabel = (code: string) =>
    roles ? (roles.find((role) => role.value === code)?.label ?? code) : assetCodeLabel(code, locale);
  const language =
    languageLabel ??
    (part.property.id === 'schema:inLanguage' || part.property.id === 'schema:subtitleLanguage'
      ? (ariaLabel ?? pageText(definition?.labels, locale).text)
      : undefined);
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const supportedCalendars = statementCalendars(definition);
  // A new empty date can start with a visible calendar. Never reinterpret a supplied or cleared record.
  const record: Record<string, unknown> = isRecord(content)
    ? content
    : definition?.datatype === 'time' && content === '' && supportedCalendars.includes(gregorianCalendar)
      ? { calendarmodel: gregorianCalendar }
      : {};
  // Unknown compound datatypes and schemas without an admitted calendar remain intact and visible.
  if (!editableScalar(definition) || (definition?.datatype === 'time' && !supportedCalendars.length))
    return (
      <div className="space-y-1 text-sm">
        <PartValue part={part} read={read} locale={locale} />
        <p className="text-muted-foreground">{m.correction_preserved({}, o)}</p>
      </div>
    );
  const occurrence = definition.datatype === 'time' && eventFields(part.property.id, definition.qualifiers).length > 0;
  const bookCount = bookCountInput(part, definition);
  const measurement = assetMeasurementUnit(part.property.id, definition);
  const countUnit = bookCount
    ? '1'
    : record.unit === undefined || record.unit === measurement
      ? measurement
      : undefined;
  const field = (
    key: ScalarField | 'year' | 'month' | 'day',
    label: string,
    value: string,
    update: (value: string) => void,
    type = 'text',
  ) => (
    <Field className="min-w-0">
      <FieldLabel className={labelClassName} htmlFor={id(key)}>
        {ariaLabel ?? label}
      </FieldLabel>
      <Input
        className={inputClassName}
        {...(key === 'year' || key === 'month' || key === 'day' ? { id: id(key), ...invalid('date') } : control(key))}
        aria-label={ariaLabel ?? label}
        type={type}
        inputMode={countUnit && key === 'amount' ? 'numeric' : undefined}
        onKeyDown={(event) => {
          // Enter in a scalar field must not submit the entire correction or creation.
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
        }}
        value={value}
        onBlur={
          occurrence && key === 'year'
            ? () => {
                const year = /^([+-]?)([0-9]{1,3})$/.exec(value);
                if (year) update(year[1]! + year[2]!.padStart(4, '0'));
              }
            : undefined
        }
        onChange={(event) =>
          update(occurrence && key === 'year' ? event.target.value.replace(/^−/, '-') : event.target.value)
        }
      />
    </Field>
  );
  const patch = (key: string, value: unknown) => {
    const next = { ...record, [key]: value };
    if (value === '') delete next[key];
    onChange({ type: 'value', content: next });
  };
  const patchInteger = (key: 'timezone' | 'before' | 'after', value: string) => {
    if (!value) return patch(key, '');
    const signed = key === 'timezone';
    const pattern = signed ? /^[+-]?(?:0|[1-9][0-9]{0,15})$/ : /^\+?(?:0|[1-9][0-9]{0,15})$/;
    if (!pattern.test(value)) return patch(key, value);
    const parsed = Number(value);
    patch(key, Number.isSafeInteger(parsed) ? parsed : value);
  };
  const date = typeof record.time === 'string' ? /^([+-]\d*)-(\d{2})-(\d{2})T00:00:00Z$/.exec(record.time) : null;
  const precision = typeof record.precision === 'number' ? record.precision : undefined;
  const precisionLabel = (value: number) =>
    value === 9
      ? m.correction_year({}, o)
      : value === 10
        ? m.correction_month({}, o)
        : value === 11
          ? m.correction_day({}, o)
          : m.time_unsupported_precision({ precision: String(value) }, o);
  const calendarLabel = (value: string) =>
    !supportedCalendars.includes(value)
      ? m.time_unsupported_calendar({ calendar: value }, o)
      : value === gregorianCalendar
        ? m.time_calendar_gregorian({}, o)
        : m.time_calendar_julian({}, o);
  const setDate = (index: number, value: string, nextPrecision = precision) => {
    const parts = [date?.[1] ?? '', date?.[2] ?? '00', date?.[3] ?? '00'];
    parts[index] =
      index === 0 ? (value.startsWith('-') || value.startsWith('+') ? value : `+${value}`) : value.padStart(2, '0');
    if (nextPrecision === 9) {
      parts[1] = '00';
      parts[2] = '00';
    }
    if (nextPrecision === 10) parts[2] = '00';
    onChange({
      type: 'value',
      content: {
        ...record,
        time: `${parts.join('-')}T00:00:00Z`,
        ...(nextPrecision ? { precision: nextPrecision } : {}),
      },
    });
  };
  const compact = (compactDate || occurrence) && definition.datatype === 'time' && part.value.type === 'value';
  const dateOptions = compact
    ? [
        m.correction_date_options({}, o),
        ...(record.timezone !== undefined ? [m.time_timezone({ minutes: String(record.timezone) }, o)] : []),
        ...(record.before !== undefined ? [m.correction_before({}, o) + ' ' + String(record.before)] : []),
        ...(record.after !== undefined ? [m.correction_after({}, o) + ' ' + String(record.after)] : []),
      ]
    : [];
  const timeFields = definition.datatype === 'time' && part.value.type === 'value' && (
    <div className="grid items-end gap-3 sm:grid-cols-3">
      {field(
        'timezone',
        m.correction_timezone({}, o),
        record.timezone === undefined ? '' : String(record.timezone),
        (value) => patchInteger('timezone', value),
      )}
      {field('before', m.correction_before({}, o), record.before === undefined ? '' : String(record.before), (value) =>
        patchInteger('before', value),
      )}
      {field('after', m.correction_after({}, o), record.after === undefined ? '' : String(record.after), (value) =>
        patchInteger('after', value),
      )}
    </div>
  );
  const countField = () =>
    field(
      'amount',
      m.correction_amount({}, o),
      typeof record.amount === 'string' ? record.amount.replace(/^\+(?=\d)/, '') : '',
      (value) =>
        onChange({
          type: 'value',
          content: { ...record, unit: countUnit, amount: /^\d+$/.test(value) ? `+${value}` : value },
        }),
    );
  if (directCount && bookCount) return countField();
  const unitName = (id: string) =>
    id === '1' ? m.correction_unitless({}, o) : (unitLabel?.(id) ?? quantityUnitLabel(id, read.public.related, locale));
  const units = (
    definition.units?.includes('*') ? ['1', ...Object.keys(unitSymbols)] : (definition.units ?? [])
  ).filter((id) => !!unitName(id));
  return (
    <div
      id={id(definition.datatype === 'quantity' || definition.datatype === 'monolingualtext' ? 'value' : 'value-group')}
      role="group"
      aria-label={m.correction_value({}, o)}
      tabIndex={-1}
      {...invalid('value')}
      className={
        compact
          ? 'grid min-w-0 grid-cols-2 items-end gap-3'
          : ['url', 'string', 'external-id'].includes(definition.datatype) && part.value.type === 'value'
            ? cn(
                'flex min-w-0 flex-wrap items-end gap-3 [&>*:first-child]:flex-[1_1_8.5rem]',
                definition.datatype === 'url' || language
                  ? '[&>*:last-child]:flex-[3_1_17rem]'
                  : '[&>*:last-child]:flex-[2_1_8.5rem]',
              )
            : 'min-w-0 space-y-3'
      }
    >
      {(!concrete || part.value.type !== 'value') && (
        <Field className="min-w-0">
          <FieldLabel className={labelClassName} htmlFor={id('state')}>
            {m.correction_value_state({}, o)}
          </FieldLabel>
          <Select
            value={part.value.type}
            onValueChange={(nextSelectValue) => {
              const type = nextSelectValue ?? '';
              if (type === 'somevalue' || type === 'novalue') onChange({ type });
              else
                onChange({
                  type: 'value',
                  content:
                    definition.datatype === 'monolingualtext' ||
                    definition.datatype === 'time' ||
                    definition.datatype === 'quantity'
                      ? {}
                      : '',
                });
            }}
          >
            <SelectTrigger
              className={selectClassName}
              {...control('state')}
              aria-label={m.correction_value_state({}, o)}
            >
              <SelectValue>
                {part.value.type === 'value'
                  ? m.correction_known({}, o)
                  : part.value.type === 'somevalue'
                    ? m.subject_value_unknown({}, o)
                    : m.subject_value_none({}, o)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="value">{m.correction_known({}, o)}</SelectItem>
                <SelectItem value="somevalue">{m.subject_value_unknown({}, o)}</SelectItem>
                <SelectItem value="novalue">{m.subject_value_none({}, o)}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )}
      {part.value.type === 'value' &&
        (bookCount ? (
          countField()
        ) : definition.datatype === 'quantity' ? (
          <>
            {countUnit
              ? countField()
              : field(
                  'amount',
                  m.correction_amount({}, o),
                  typeof record.amount === 'string' ? record.amount : '',
                  (value) => patch('amount', value),
                )}
            <Field className="min-w-0">
              <FieldLabel className={labelClassName} htmlFor={id('unit')}>
                {m.correction_unit({}, o)}
              </FieldLabel>
              <Select
                value={
                  (typeof record.unit === 'string' ? record.unit : '') === ''
                    ? null
                    : typeof record.unit === 'string'
                      ? record.unit
                      : ''
                }
                onValueChange={(nextSelectValue) => patch('unit', nextSelectValue ?? '')}
              >
                <SelectTrigger className={selectClassName} {...control('unit')} aria-label={m.correction_unit({}, o)}>
                  <SelectValue>
                    {typeof record.unit === 'string' && record.unit
                      ? (unitName(record.unit) ?? m.quantity_unit_unavailable({}, o))
                      : m.correction_choose({}, o)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                    {units.map((id) => (
                      <SelectItem key={id} value={id}>
                        {unitName(id)}
                      </SelectItem>
                    ))}
                    {typeof record.unit === 'string' && !units.includes(record.unit) && (
                      <SelectItem
                        value={record.unit}
                        disabled={!definition.units?.includes('*') && !definition.units?.includes(record.unit)}
                      >
                        {unitName(record.unit) ?? m.quantity_unit_unavailable({}, o)}
                      </SelectItem>
                    )}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            {!isRecord(properties.lowerBound) && !isRecord(properties.upperBound) ? null : (
              <div className="grid gap-3 sm:grid-cols-2">
                {field(
                  'lowerBound',
                  m.correction_lower({}, o),
                  typeof record.lowerBound === 'string' ? record.lowerBound : '',
                  (value) => patch('lowerBound', value),
                )}
                {field(
                  'upperBound',
                  m.correction_upper({}, o),
                  typeof record.upperBound === 'string' ? record.upperBound : '',
                  (value) => patch('upperBound', value),
                )}
              </div>
            )}
          </>
        ) : definition.datatype === 'time' ? (
          <div
            id={id('date')}
            role="group"
            aria-labelledby={id('date-label')}
            tabIndex={-1}
            {...invalid('date')}
            className={compact ? 'contents' : 'space-y-3'}
          >
            <p id={id('date-label')} className={compact ? 'sr-only' : 'font-medium'}>
              {m.correction_date({}, o)}
            </p>
            <Field className="min-w-0">
              <FieldLabel className={labelClassName} htmlFor={id('precision')}>
                {m.correction_precision({}, o)}
              </FieldLabel>
              <Select
                value={precision == null ? null : String(precision)}
                onValueChange={(nextSelectValue) => setDate(0, date?.[1] ?? '', Number(nextSelectValue ?? ''))}
              >
                <SelectTrigger
                  className={selectClassName}
                  id={id('precision')}
                  {...invalid('date')}
                  aria-label={m.correction_precision({}, o)}
                >
                  <SelectValue>
                    {precision == null ? m.correction_choose({}, o) : precisionLabel(precision)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                    {typeof precision === 'number' && ![9, 10, 11].includes(precision) && (
                      <SelectItem value={String(precision)}>
                        {m.time_unsupported_precision({ precision: String(precision) }, o)}
                      </SelectItem>
                    )}
                    {[9, 10, 11]
                      .filter(
                        (value) =>
                          !isRecord(properties.precision) ||
                          !Array.isArray(properties.precision.enum) ||
                          properties.precision.enum.includes(value),
                      )
                      .map((value) => (
                        <SelectItem key={value} value={String(value)}>
                          {precisionLabel(value)}
                        </SelectItem>
                      ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <div className="col-span-full flex min-w-0 items-end gap-2 [&>*]:flex-1 [&>*:first-child]:flex-[1.4]">
              {field('year', m.correction_year({}, o), date?.[1]?.replace(/^\+/, '') ?? '', (value) =>
                setDate(0, value),
              )}
              {precision !== undefined &&
                precision >= 10 &&
                field(
                  'month',
                  m.correction_month({}, o),
                  date && date[2] !== '00' ? String(Number(date[2])) : '',
                  (value) => setDate(1, value),
                  'number',
                )}
              {precision === 11 &&
                field(
                  'day',
                  m.correction_day({}, o),
                  date && date[3] !== '00' ? String(Number(date[3])) : '',
                  (value) => setDate(2, value),
                  'number',
                )}
            </div>
            <Field className="col-span-full min-w-0">
              <FieldLabel className={labelClassName} htmlFor={id('calendar')}>
                {m.correction_calendar({}, o)}
              </FieldLabel>
              <Select
                value={
                  (typeof record.calendarmodel === 'string' ? record.calendarmodel : '') === ''
                    ? null
                    : typeof record.calendarmodel === 'string'
                      ? record.calendarmodel
                      : ''
                }
                onValueChange={(nextSelectValue) => patch('calendarmodel', nextSelectValue ?? '')}
              >
                <SelectTrigger
                  className={selectClassName}
                  {...control('calendar')}
                  aria-label={m.correction_calendar({}, o)}
                >
                  <SelectValue>
                    {typeof record.calendarmodel === 'string' && record.calendarmodel
                      ? calendarLabel(record.calendarmodel)
                      : m.correction_choose({}, o)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                    {supportedCalendars.map((value) => (
                      <SelectItem key={value} value={value}>
                        {calendarLabel(value)}
                      </SelectItem>
                    ))}
                    {typeof record.calendarmodel === 'string' &&
                      !supportedCalendars.some((calendar) => calendar === record.calendarmodel) && (
                        <SelectItem value={record.calendarmodel} disabled>
                          {m.time_unsupported_calendar({ calendar: record.calendarmodel }, o)}
                        </SelectItem>
                      )}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            {occurrence && <p className="col-span-full text-sm text-muted-foreground">{m.event_year_hint({}, o)}</p>}
            {compact ? (
              <NativeDisclosure className="col-span-full" label={dateOptions.join(' · ')}>
                {occurrence && (
                  <p className="mb-2 text-sm text-muted-foreground">{m.catalogue_event_calendar_hint({}, o)}</p>
                )}
                {timeFields}
              </NativeDisclosure>
            ) : (
              timeFields
            )}
          </div>
        ) : definition.datatype === 'monolingualtext' ? (
          <>
            {field('text', m.correction_value({}, o), typeof record.text === 'string' ? record.text : '', (value) =>
              patch('text', value),
            )}
            {field(
              'language',
              m.correction_language({}, o),
              typeof record.language === 'string' ? record.language : '',
              (value) => patch('language', value),
            )}
          </>
        ) : language && definition.datatype === 'string' ? (
          <Field className="min-w-0">
            <FieldLabel className={labelClassName} htmlFor={id('value')}>
              {language}
            </FieldLabel>
            <CatalogueLanguageInput
              {...control('value')}
              locale={locale}
              value={typeof content === 'string' ? content : ''}
              onChange={(value) => onChange({ type: 'value', content: value })}
            />
          </Field>
        ) : codeOptions.length ? (
          <Field className="min-w-0">
            <FieldLabel className={labelClassName} htmlFor={id('value')}>
              {ariaLabel ?? m.correction_value({}, o)}
            </FieldLabel>
            <Select
              value={typeof content === 'string' && content ? content : null}
              onValueChange={(code) => onChange({ type: 'value', content: code ?? '' })}
            >
              <SelectTrigger
                className={selectClassName}
                {...control('value')}
                aria-label={ariaLabel ?? m.correction_value({}, o)}
              >
                <SelectValue>
                  {typeof content === 'string' && content ? codeLabel(content) : m.correction_choose({}, o)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                  {typeof content === 'string' && content && !codeOptions.includes(content) && (
                    <SelectItem value={content} disabled>
                      {content}
                    </SelectItem>
                  )}
                  {codeOptions.map((code) => (
                    <SelectItem key={code} value={code}>
                      {codeLabel(code)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        ) : (
          field(
            'value',
            definition.datatype === 'url' ? m.correction_url({}, o) : m.correction_value({}, o),
            typeof content === 'string' ? content : '',
            (value) => onChange({ type: 'value', content: value }),
            definition.datatype === 'url' ? 'url' : 'text',
          )
        ))}
    </div>
  );
}

function PartEditor({
  part,
  read,
  locale,
  onChange,
  control,
  feedback,
  removal,
  localKey,
  ariaLabel,
  unitLabel,
  excluded = false,
  concrete = false,
}: {
  concrete?: boolean;
  excluded?: boolean;
  localKey: number;
  ariaLabel?: string | undefined;
  removal?: ReactNode;
  feedback?: ScalarFeedback | undefined;
  control?: ((part: SnakInput, change: (value: SnakInput['value']) => void) => ReactNode) | undefined;
  part: SnakInput;
  read: StatementFieldsRead;
  locale: string;
  onChange: (value: SnakInput['value']) => void;
  unitLabel?: ((id: string) => string | null) | undefined;
}) {
  // The native URL input already supplies this label. Other URL properties still need their own names.
  const partId = useId();
  const withdrawn = !!removal && (excluded || !read.release.properties[part.property.id]);
  const customControl = withdrawn ? undefined : control?.(part, onChange);
  const plainUrl =
    !withdrawn &&
    customControl == null &&
    part.property.id === 'schema:url' &&
    part.value.type === 'value' &&
    read.release.properties[part.property.id]?.datatype === 'url' &&
    (!ariaLabel || concrete);
  return (
    <ContentItemFrame
      as="div"
      data-statement-addition={localKey}
      className={cn(
        'min-w-0 [overflow-wrap:anywhere] [&:not(:first-of-type)]:border-t [&:not(:first-of-type)]:border-border [&:not(:first-of-type)]:pt-3',
        !plainUrl && 'grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:items-start',
      )}
    >
      <p className={plainUrl ? 'sr-only' : 'min-w-0 font-medium leading-snug'}>
        {pageText(read.release.properties[part.property.id]?.labels, locale).text ||
          (withdrawn
            ? fallbackFieldName(part.property.id, locale)
            : m.subject_value_unlabelled({}, { locale: locale as never }))}
      </p>
      <div id={withdrawn ? undefined : partId} className="min-w-0 max-w-full">
        <InitialStatement
          id={withdrawn && feedback ? controlId(feedback.id, feedback.address, 'value') : partId}
          admitted={!withdrawn}
          statement={part}
          read={read}
          locale={locale}
        >
          {customControl ?? (
            <ScalarControl
              part={part}
              feedback={feedback}
              definition={read.release.properties[part.property.id]}
              read={read}
              locale={locale}
              ariaLabel={ariaLabel}
              concrete={concrete}
              unitLabel={unitLabel}
              onChange={onChange}
            />
          )}
        </InitialStatement>
        {!withdrawn && part.property.id === 'rezics:watchTimeline' && (
          <p className="mt-1 text-sm text-muted-foreground">
            <DefinitionMeaning values={read.release.properties[part.property.id]?.descriptions} locale={locale} />
          </p>
        )}
        {removal}
      </div>
    </ContentItemFrame>
  );
}

function AddPart({
  ids,
  read,
  locale,
  label,
  onAdd,
  allowItems,
  compact = false,
  watch = false,
}: {
  watch?: boolean;
  compact?: boolean;
  allowItems?: boolean;
  ids: readonly string[] | (() => readonly string[]);
  read: StatementFieldsRead;
  locale: string;
  label: string;
  onAdd: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const selectId = useId();
  const [open, setOpen] = useState(false);
  const lazy = typeof ids === 'function';
  const choice = (id: string) => {
    const definition = read.release.properties[id];
    const name =
      watch && id === 'schema:inLanguage'
        ? m.rw_catalogue_watch_audio({}, { locale: locale as never })
        : pageText(definition?.labels, locale).text;
    const supportedItem =
      (allowItems || (lazy && id === citedWorkProperty)) &&
      definition?.datatype === 'wikibase-item' &&
      !!definition.targets?.length;
    return (supportedItem || editableScalar(definition)) && name ? [{ id, name }] : [];
  };
  // Reference fields cover the release. Keep the closed menu to one property lookup.
  const { property, withdrawn, choose } = usePendingProperty((id) => (lazy || ids.includes(id)) && !!choice(id).length);
  const visibleIds = lazy ? (open ? ids() : property ? [property] : []) : ids;
  const choices = visibleIds.flatMap(choice);
  const selected = choices.find((entry) => entry.id === property);
  if (!lazy && !choices.length && !withdrawn) return null;
  return (
    <div data-add-part className="flex min-w-0 flex-wrap items-end gap-3">
      <Field className={compact ? 'min-w-0 flex-1 basis-44' : 'min-w-0 flex-1 basis-full sm:basis-48'}>
        <FieldLabel className={compact ? 'sr-only' : labelClassName} htmlFor={selectId}>
          {label}
        </FieldLabel>
        <Select
          value={selected?.id ?? null}
          open={open}
          onOpenChange={setOpen}
          disabled={!lazy && !choices.length}
          onValueChange={(nextSelectValue) => choose(nextSelectValue ?? '')}
        >
          <SelectTrigger
            className={selectClassName}
            id={selectId}
            aria-label={label}
            aria-describedby={withdrawn ? `${selectId}-withdrawn` : undefined}
          >
            <SelectValue>
              {selected?.name ?? (compact ? label : m.correction_choose({}, { locale: locale as never }))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={null}>{m.correction_choose({}, { locale: locale as never })}</SelectItem>
              {choices.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {withdrawn && (
          <p role="status" id={`${selectId}-withdrawn`} className="text-sm text-muted-foreground">
            {m.initial_field_choice_withdrawn({}, { locale: locale as never })}
          </p>
        )}
      </Field>
      <Button
        className={actionClassName}
        type="button"
        variant="outline"
        disabled={!selected}
        hidden={compact && !selected}
        onClick={(event) => {
          if (!selected) return;
          onAdd(selected.id, event);
          choose('');
        }}
      >
        {m.correction_add({}, { locale: locale as never })}
      </Button>
    </div>
  );
}

/** One guide per creator, even when the draft has several watch links. */
export function WatchLinkGuide({ type, locale }: { type: string; locale: string }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="text-muted-foreground">{m.rw_catalogue_watch_help({}, { locale: locale as never })}</p>
      <DefinitionGuideLink locale={locale} field address={{ type, property: 'rezics:watchUrl' }} />
    </div>
  );
}

/** Shared native scalar, qualifier and citation controls for single and multi-field proposals. */
export function StatementFields({
  replyUrl,
  readReports,
  draft,
  current,
  locale,
  change,
  guideReturn,
  heading: Heading = 'h2',
  valueControl,
  classification = false,
  pendingChoice = false,
  partControl,
  feedback,
  localDraft = false,
  directCount = false,
  countCheck,
  stablePartAddresses = false,
  creation = false,
  referencesOnly = false,
  reuse,
  focusReference,
  referencePartLabel,
  unitLabel,
}: {
  replyUrl?: string | undefined;
  readReports?: EditorTransport['readReports'];
  feedback?: StatementFeedback | undefined;
  draft: StatementInput;
  current: StatementFieldsRead;
  locale: string;
  change: (next: StatementInput) => void;
  guideReturn?: string | undefined;
  partControl?: (part: SnakInput, change: (value: SnakInput['value']) => void) => ReactNode;
  valueControl?: ReactNode;
  /** Classification supplies its own property heading, guidance and value. */
  classification?: boolean;
  pendingChoice?: boolean;
  /** Use parent when a surrounding heading or legend already names this property. */
  heading?: 'h2' | 'h3' | 'h4' | 'parent';
  /** Make the current unsent controls removable, including the URL-first citation placeholder. */
  localDraft?: boolean;
  /** Direct saves accept a number. Clearing is a separate, explicit edit. */
  directCount?: boolean;
  countCheck?: ReactNode;
  /** Keep nested control IDs attached to their statement holder as earlier rows are removed. */
  stablePartAddresses?: boolean;
  /** Use creation copy for the primary value heading. */
  creation?: boolean;
  /** Reuse the native grouped-reference controls without exposing a fact value or qualifiers. */
  referencesOnly?: boolean;
  reuse?:
    | {
        disabled?: boolean;
        onReuse: (index: number, keyboard: boolean) => void;
      }
    | undefined;
  focusReference?: { index: number; nonce: number } | undefined;
  referencePartLabel?: ((part: SnakInput, referenceIndex: number, partIndex: number) => string | undefined) | undefined;
  unitLabel?: ((id: string) => string | null) | undefined;
}) {
  const o = { locale: locale as never };
  const lifetime = useEditorLifetime();
  const imageSubject =
    draft.property.id === 'schema:image' &&
    artworkQualifiers.every((id) => current.release.properties[draft.property.id]?.qualifiers.includes(id))
      ? current.public.subject.id
      : undefined;
  const artworkSubject =
    draft.property.id === 'rezics:galleryImage' && current.release.properties[draft.property.id]?.datatype === 'media'
      ? current.public.subject.id
      : imageSubject;
  const additionFocus = useRef<{
    key: number;
    scope: HTMLElement;
    url: boolean;
    active: () => boolean;
    cancel: () => void;
  } | null>(null);
  useLayoutEffect(() => () => additionFocus.current?.cancel(), []);
  useLayoutEffect(() => {
    const intent = additionFocus.current;
    if (!intent) return;
    const admitted = lifetime.active() && intent.active();
    intent.cancel();
    if (!admitted) return;
    const group = intent.scope.querySelector<HTMLElement>(`[data-statement-addition="${intent.key}"]`);
    if (!group?.isConnected || group.closest('[hidden], [inert]')) return;
    // A scalar's state selector or custom picker is its first editing control. An empty
    // citation starts at its property chooser, falling back to its labelled fieldset.
    const target =
      (intent.url ? group.querySelector<HTMLInputElement>('input[type="url"]:enabled') : null) ??
      firstStatementControl(group) ??
      group.querySelector<HTMLElement>('[role="group"][tabindex="-1"]') ??
      (group.tagName === 'FIELDSET' ? group : null);
    target?.focus();
  });
  const addReference = useRef<HTMLButtonElement>(null);
  const referenceGroups = useRef<HTMLFieldSetElement[]>([]);
  referenceGroups.current = [];
  useLayoutEffect(() => {
    if (!focusReference) return;
    const group = referenceGroups.current[focusReference.index];
    if (!lifetime.active() || !group?.isConnected || group.closest('[hidden], [inert]')) return;
    const target = firstStatementControl(group) ?? group;
    target.focus();
  }, [focusReference?.index, focusReference?.nonce]);
  const removalFocus = useRef<{ focus: () => void; isConnected: boolean } | null>(null);
  const cancelFocus = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{
    key: number;
    kind: StatementRemovalKind;
    trigger: HTMLButtonElement;
  } | null>(null);
  const pendingRemovalRef = useRef<typeof pendingRemoval>(null);
  useLayoutEffect(
    () => () => {
      pendingRemovalRef.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    const target = removalFocus.current;
    removalFocus.current = null;
    if (lifetime.active() && target?.isConnected) {
      pendingFocus.current = null;
      target.focus();
    } else if (pendingRemoval && pendingFocus.current !== pendingRemoval.key && pendingRemoval.trigger.isConnected) {
      pendingFocus.current = pendingRemoval.key;
      cancelFocus.current?.focus();
    } else if (!pendingRemoval) pendingFocus.current = null;
  });
  // UI identity and local provenance never become native statement fields. Existing parts,
  // including unsupported values, are protected even when definitions or values change.
  const [identities] = useState(() => new WeakMap<object, { key: number; added: boolean }>());
  const sequence = useRef(0);
  function identity(value: object, added = false) {
    let entry = identities.get(value);
    if (!entry) {
      if (added) localStatementAdditions.add(value);
      entry = { key: sequence.current++, added: localDraft || localStatementAdditions.has(value) };
      identities.set(value, entry);
      statementHolderKeys.set(value, entry.key);
    }
    return entry;
  }
  function holderExists(decision: NonNullable<typeof pendingRemoval>) {
    if (decision.kind === 'qualifier')
      return (draft.qualifiers ?? []).some((part) => identity(part).key === decision.key && identity(part).added);
    if (decision.kind === 'reference')
      return draft.references.some(
        (reference) => identity(reference).key === decision.key && identity(reference).added,
      );
    return draft.references.some((reference) =>
      reference.parts.some((part) => identity(part).key === decision.key && identity(part).added),
    );
  }
  useLayoutEffect(() => {
    const decision = pendingRemovalRef.current;
    if (!decision || holderExists(decision)) return;
    pendingRemovalRef.current = null;
    if (pendingRemoval === decision) setPendingRemoval(null);
  });
  function addition<T extends object>(value: T, event: MouseEvent<HTMLButtonElement>, url = false): T {
    const entry = identity(value, true);
    additionFocus.current?.cancel();
    const trigger = event.currentTarget;
    const document = trigger.ownerDocument;
    const scope = trigger.closest('section');
    if (
      event.detail !== 0 ||
      !lifetime.active() ||
      !trigger.isConnected ||
      trigger.matches(':disabled') ||
      document.activeElement !== trigger ||
      !scope
    )
      return value;
    const cancel = () => {
      document.removeEventListener('focusin', cancel);
      document.removeEventListener('pointerdown', cancel, true);
      additionFocus.current = null;
    };
    document.addEventListener('focusin', cancel);
    document.addEventListener('pointerdown', cancel, true);
    additionFocus.current = {
      key: entry.key,
      scope,
      url,
      active: () =>
        lifetime.active() &&
        trigger.isConnected &&
        (document.activeElement === trigger ||
          (trigger.matches(':disabled') && document.activeElement === document.body)),
      cancel,
    };
    return value;
  }
  function revision<T extends object>(previous: T, next: T): T {
    const entry = identity(previous);
    identities.set(next, entry);
    if (localStatementAdditions.has(previous)) localStatementAdditions.add(next);
    statementHolderKeys.set(next, entry.key);
    return next;
  }
  function removalTarget(button: HTMLButtonElement, kind: StatementRemovalKind) {
    const scope = button.closest<HTMLElement>(kind === 'part' ? 'fieldset' : 'section');
    return kind === 'reference'
      ? addReference.current
      : (scope?.querySelector<HTMLButtonElement>('[data-add-part] [data-slot="select-trigger"]') ?? scope);
  }
  function hasContent(value: unknown): boolean {
    if (typeof value === 'string') return value.trim().length > 0;
    if (typeof value === 'number' || typeof value === 'boolean') return true;
    if (Array.isArray(value)) return value.some(hasContent);
    if (value && typeof value === 'object') return Object.values(value).some(hasContent);
    return false;
  }
  function meaningful(part: SnakInput) {
    return part.value.type !== 'value' || hasContent(part.value.content);
  }
  function removeCurrent(
    key: number,
    button: HTMLButtonElement,
    kind: StatementRemovalKind,
    decision?: NonNullable<typeof pendingRemoval>,
  ) {
    if (!lifetime.active() || !button.isConnected || button.matches(':disabled')) return;
    if (decision && pendingRemovalRef.current !== decision) return;
    if (decision || pendingRemovalRef.current?.key === key) {
      pendingRemovalRef.current = null;
      setPendingRemoval(null);
    }
    let next: StatementInput | undefined;
    if (kind === 'qualifier') {
      const parts = draft.qualifiers ?? [];
      const index = parts.findIndex((part) => {
        const entry = identity(part);
        return entry.key === key && entry.added;
      });
      if (index >= 0) next = { ...draft, qualifiers: parts.filter((_, i) => i !== index) };
    } else if (kind === 'reference') {
      const index = draft.references.findIndex((reference) => {
        const entry = identity(reference);
        return entry.key === key && entry.added;
      });
      if (index >= 0) next = { ...draft, references: draft.references.filter((_, i) => i !== index) };
    } else {
      for (let referenceIndex = 0; referenceIndex < draft.references.length; referenceIndex++) {
        const reference = draft.references[referenceIndex]!;
        const partIndex = reference.parts.findIndex((part) => {
          const entry = identity(part);
          return entry.key === key && entry.added;
        });
        if (partIndex < 0) continue;
        next = {
          ...draft,
          references: draft.references.map((item, i) =>
            i === referenceIndex ? revision(item, { parts: item.parts.filter((_, n) => n !== partIndex) }) : item,
          ),
        };
        break;
      }
    }
    if (!next) return;
    // Wait for removal to re-enable Add reference when the draft was at its group limit.
    // Stable keys keep surviving custom controls and unfinished selections mounted.
    removalFocus.current = removalTarget(button, kind) ?? null;
    change(next);
  }
  function remove(button: HTMLButtonElement, holder: object, kind: StatementRemovalKind) {
    if (!lifetime.active() || button.matches(':disabled')) return;
    const entry = identity(holder);
    if (!entry.added) return;
    const requiresChoice =
      kind === 'reference'
        ? (holder as { parts: SnakInput[] }).parts.some(meaningful)
        : meaningful(holder as SnakInput);
    if (requiresChoice) {
      const decision = { key: entry.key, kind, trigger: button };
      pendingRemovalRef.current = decision;
      setPendingRemoval(decision);
    } else removeCurrent(entry.key, button, kind);
  }
  function cancelRemoval(decision: NonNullable<typeof pendingRemoval>) {
    if (pendingRemovalRef.current !== decision) return;
    pendingRemovalRef.current = null;
    setPendingRemoval(null);
    if (lifetime.active() && decision.trigger.isConnected && !decision.trigger.matches(':disabled'))
      decision.trigger.focus();
  }
  function choice(key: number, kind: StatementRemovalKind) {
    const decision = pendingRemoval;
    if (decision?.key !== key || decision.kind !== kind) return null;
    const action =
      kind === 'qualifier'
        ? m.correction_remove_qualifier({}, o)
        : kind === 'reference'
          ? m.correction_remove_reference({}, o)
          : m.correction_remove_reference_part({}, o);
    const title = m.candidate_confirm_title({ action }, o);
    return (
      <div
        role="group"
        aria-label={title}
        className="mt-2 min-w-0 space-y-2 rounded-md bg-muted/30 p-3 [overflow-wrap:anywhere]"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          cancelRemoval(decision);
        }}
      >
        <p>{title}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            ref={cancelFocus}
            className={actionClassName}
            type="button"
            variant="outline"
            onClick={() => cancelRemoval(decision)}
          >
            {m.candidate_cancel({}, o)}
          </Button>
          <Button
            className={actionClassName}
            type="button"
            variant="destructive"
            onClick={() => removeCurrent(key, decision.trigger, kind, decision)}
          >
            {m.contribution_confirm({}, o)}
          </Button>
        </div>
      </div>
    );
  }
  const definition = current.release.properties[draft.property.id];
  const clockFields = eventFields(draft.property.id, definition?.qualifiers);
  const bookCount = definition && bookCountInput(draft, definition);
  const watch = draft.property.id === 'rezics:watchUrl' && definition?.datatype === 'url';
  // Keep the common pair of URLs together. Always reveal structured or reused evidence in full.
  const [moreSources, setMoreSources] = useState(false);
  const singleSource =
    watch &&
    localDraft &&
    draft.references.length === 1 &&
    draft.references[0]?.parts.length === 1 &&
    draft.references[0].parts[0]?.property.id === 'schema:url';
  const simpleSource = singleSource && !moreSources;
  const urlProperty = current.release.properties['schema:url'];
  const allowUrl =
    editableScalar(urlProperty) && urlProperty.datatype === 'url' && !!pageText(urlProperty.labels, locale).text;
  function citeUrl(event: MouseEvent<HTMLButtonElement>, content: string) {
    if (!lifetime.active() || !allowUrl || draft.references.length >= referenceGroupLimit) return;
    const part: SnakInput = { property: { id: 'schema:url' }, value: { type: 'value', content } };
    identity(part, true);
    const reference = addition({ parts: [part] }, event, true);
    change({ ...draft, references: [...draft.references, reference] });
  }
  const citedReply = !!replyUrl && citesUrl(draft, replyUrl);
  const comparison = !!current.source && draft.property.id === 'rezics:galleryImage' && !!artworkSubject;
  const fieldGuide = (
    <>
      <DefinitionGuideLink
        locale={locale}
        field
        address={{
          type: current.public.subject.type,
          property: draft.property.id,
          release: current.source?.rezics.release,
          returnTo: guideReturn,
        }}
      />
      {!imageSubject && (
        <p className="text-sm text-muted-foreground">
          <DefinitionMeaning values={definition?.descriptions} locale={locale} />
        </p>
      )}
    </>
  );
  const introduction = isPostPlacement(draft.property.id) && definition?.datatype === 'monolingualtext';
  const duplicateNotice = useId();
  const duplicates = useMemo(() => duplicateReferenceGroups(draft, current.release), [draft, current.release]);
  const section = (name: string) => ({ id: feedback ? `${feedback.id}-${name}` : undefined, tabIndex: -1 });
  const scalarFeedback = (address: string, part?: SnakInput) =>
    feedback
      ? {
          ...feedback,
          address: stablePartAddresses && part ? `part-${identity(part).key}` : address,
        }
      : undefined;
  const citations = (
    <section
      hidden={pendingChoice && !draft.references.length}
      {...section('references')}
      className={`${sectionClassName} space-y-4`}
    >
      <ContentItemHeading
        level={Heading === 'h2' ? 2 : 4}
        className={simpleSource || (classification && !draft.references.length) ? 'sr-only' : headingClassName}
      >
        {m.correction_references({}, o)}
      </ContentItemHeading>
      {!simpleSource && (!classification || !!draft.references.length) && (
        <p className="text-sm text-muted-foreground">
          {bookCount ? m.correction_count_source({}, o) : m.correction_citation_hint({}, o)}
        </p>
      )}
      {allowUrl && replyUrl && (
        <Button
          type="button"
          variant="outline"
          className="ui-control h-auto max-w-full whitespace-normal"
          disabled={citedReply || draft.references.length >= referenceGroupLimit}
          onClick={(event) => citeUrl(event, replyUrl)}
        >
          {citedReply ? m.reply_evidence_cited({}, o) : m.reply_evidence_cite({}, o)}
        </Button>
      )}
      {draft.references.map((reference, index) => (
        <fieldset
          key={identity(reference).key}
          ref={(node) => {
            if (node) referenceGroups.current[index] = node;
          }}
          data-statement-addition={identity(reference).key}
          tabIndex={-1}
          className={cn(sectionClassName, !simpleSource && 'border-t border-border pt-4')}
        >
          <legend
            className={
              draft.references.length > 1
                ? 'max-w-full whitespace-normal px-1 text-sm font-medium [overflow-wrap:anywhere]'
                : 'sr-only'
            }
          >
            {m.correction_references({}, o)} {index + 1}
          </legend>
          {reference.parts.map((part, partIndex) => (
            <PartEditor
              localKey={identity(part).key}
              control={(item, update) => {
                const custom = partControl?.(item, update);
                if (custom != null) return custom;
                const definition = current.release.properties[item.property.id];
                if (
                  item.property.id !== citedWorkProperty ||
                  definition?.datatype !== 'wikibase-item' ||
                  !definition.targets?.length ||
                  item.value.type !== 'value'
                )
                  return;
                return <CitedWorkPicker part={item} read={current} locale={locale} onChange={update} />;
              }}
              feedback={scalarFeedback(`reference-${index}-part-${partIndex}`, part)}
              concrete={singleSource}
              ariaLabel={singleSource ? m.relation_citation({}, o) : referencePartLabel?.(part, index, partIndex)}
              key={identity(part).key}
              part={part}
              read={current}
              locale={locale}
              unitLabel={unitLabel}
              removal={
                !simpleSource &&
                identity(part).added && (
                  <>
                    <Button
                      className={actionClassName}
                      type="button"
                      variant="ghost"
                      onClick={(event) => remove(event.currentTarget, part, 'part')}
                    >
                      {m.correction_remove_reference_part({}, o)}
                    </Button>
                    {choice(identity(part).key, 'part')}
                  </>
                )
              }
              onChange={(value) =>
                change({
                  ...draft,
                  references: draft.references.map((item, i) =>
                    i !== index
                      ? item
                      : revision(item, {
                          parts: item.parts.map((snak, n) =>
                            n === partIndex ? revision(snak, { ...snak, value }) : snak,
                          ),
                        }),
                  ),
                })
              }
            />
          ))}
          {singleSource && (
            <Button
              type="button"
              variant="ghost"
              className={actionClassName}
              aria-expanded={moreSources}
              onClick={() => setMoreSources((current) => !current)}
            >
              {m.correction_references({}, o)} ·{' '}
              {moreSources ? m.disclosure_show_less({}, o) : m.disclosure_show_more({}, o)}
            </Button>
          )}
          {!simpleSource && (
            <AddPart
              allowItems={!!partControl}
              ids={() => referenceProperties(current)}
              read={current}
              locale={locale}
              label={m.correction_add_part({}, o)}
              onAdd={(id, event) =>
                change({
                  ...draft,
                  references: draft.references.map((item, i) =>
                    i !== index
                      ? item
                      : revision(item, {
                          parts: [
                            ...item.parts,
                            addition({ property: { id }, value: { type: 'value', content: '' } }, event),
                          ],
                        }),
                  ),
                })
              }
            />
          )}
          {!simpleSource && reuse && reference.parts.length > 0 && (
            <Button
              className={actionClassName}
              type="button"
              variant="outline"
              disabled={reuse.disabled}
              aria-label={`${m.facts_reuse_reference({}, o)} · ${m.correction_references({}, o)} ${index + 1}`}
              onClick={(event) => reuse.onReuse(index, event.detail === 0)}
            >
              {m.facts_reuse_reference({}, o)}
            </Button>
          )}
          {duplicates.has(index) && (
            <p id={`${duplicateNotice}-${index}`} role="status" className="mb-2 text-sm text-muted-foreground">
              {m.correction_duplicate_reference({ group: (duplicates.get(index) ?? 0) + 1 }, o)}
            </p>
          )}
          {!simpleSource && identity(reference).added && (
            <>
              <Button
                className={actionClassName}
                type="button"
                variant="ghost"
                aria-describedby={duplicates.has(index) ? `${duplicateNotice}-${index}` : undefined}
                onClick={(event) => remove(event.currentTarget, reference, 'reference')}
              >
                {m.correction_remove_reference({}, o)}
              </Button>
              {choice(identity(reference).key, 'reference')}
            </>
          )}
        </fieldset>
      ))}
      <div hidden={simpleSource} className="flex min-w-0 flex-wrap gap-2">
        {allowUrl && (
          <Button
            className={actionClassName}
            type="button"
            variant="outline"
            disabled={draft.references.length >= referenceGroupLimit}
            onClick={(event) => citeUrl(event, '')}
          >
            {m.correction_cite_url({}, o)}
          </Button>
        )}
        <Button
          ref={addReference}
          className={actionClassName}
          type="button"
          variant="outline"
          disabled={draft.references.length >= referenceGroupLimit}
          onClick={(event) => change({ ...draft, references: [...draft.references, addition({ parts: [] }, event)] })}
        >
          {m.correction_add_reference({}, o)}
        </Button>
      </div>
      {allowUrl && readReports && (
        <ReportedSourceCitation locale={locale} read={readReports} references={draft.references} cite={citeUrl} />
      )}
    </section>
  );
  return (
    <>
      {!referencesOnly && (
        <>
          <section
            {...section('fact')}
            role={Heading === 'parent' ? 'group' : undefined}
            aria-label={Heading === 'parent' ? pageText(definition?.labels, locale).text : undefined}
            className={sectionClassName}
          >
            {classification ? (
              valueControl
            ) : (
              <ContentItemFrame as="div" className="min-w-0 space-y-3">
                {comparison || Heading === 'parent' ? null : Heading === 'h3' ? (
                  <ContentItemHeading
                    level={3}
                    className={headingClassName}
                    lang={pageText(definition?.labels, locale).lang ?? undefined}
                  >
                    {pageText(definition?.labels, locale).text || m.subject_value_unlabelled({}, o)}
                  </ContentItemHeading>
                ) : (
                  <>
                    <ContentItemHeading level={Heading === 'h2' ? 2 : 4} className={headingClassName}>
                      {creation ? m.correction_value({}, o) : m.correction_replacement({}, o)}
                    </ContentItemHeading>
                    <p className="min-w-0 font-medium">
                      {pageText(definition?.labels, locale).text || m.subject_value_unlabelled({}, o)}
                    </p>
                  </>
                )}
                {!comparison && !(watch && localDraft) && fieldGuide}
                {introduction ? (
                  <AboutPostFields draft={draft} locale={locale} change={change} feedback={scalarFeedback('fact')} />
                ) : artworkSubject ? (
                  <SubjectArtworkEditor
                    subject={artworkSubject}
                    current={current}
                    draft={draft}
                    locale={locale}
                    change={change}
                  />
                ) : (
                  (valueControl ?? (
                    <ScalarControl
                      part={draft}
                      concrete={watch}
                      directCount={directCount}
                      feedback={scalarFeedback('fact')}
                      definition={definition}
                      read={current}
                      locale={locale}
                      unitLabel={unitLabel}
                      onChange={(value) => change({ ...draft, value })}
                    />
                  ))
                )}
                {countCheck}
                {comparison && fieldGuide}
                {draft.property.id === 'schema:contentUrl' && definition?.datatype === 'url' && (
                  <FileSourceFields
                    locale={locale}
                    draft={draft}
                    allowDigest={
                      definition.qualifiers.includes('schema:sha256') &&
                      definition.qualifiers.includes('wdt:P3575') &&
                      current.release.properties['schema:sha256']?.datatype === 'string' &&
                      current.release.properties['wdt:P3575']?.units?.includes(
                        'http://www.wikidata.org/entity/Q8799',
                      ) === true
                    }
                    useUrl={(url) => {
                      if (lifetime.active()) change({ ...draft, value: { type: 'value', content: url } });
                    }}
                    append={(parts) => {
                      if (!lifetime.active()) return;
                      for (const part of parts) identity(part, true);
                      change({ ...draft, qualifiers: [...(draft.qualifiers ?? []), ...parts] });
                    }}
                  />
                )}
                {!introduction && !bookCount && !artworkSubject && !(watch && localDraft) && (
                  <p className="text-sm text-muted-foreground">
                    {watch
                      ? m.rw_catalogue_watch_help({}, o)
                      : definition?.multivalued || isGameReleaseWorkLink(current.public.subject.type, draft.property.id)
                        ? m.correction_multiple({}, o)
                        : m.correction_single({}, o)}
                  </p>
                )}
              </ContentItemFrame>
            )}
          </section>
          {watch && citations}
          <section
            {...section('qualifiers')}
            className={sectionClassName}
            hidden={
              ((pendingChoice || introduction || !definition?.qualifiers.length) && !draft.qualifiers?.length) ||
              (!!imageSubject &&
                !(draft.qualifiers ?? []).some((part) => !cropControlIncludes(draft, part.property.id)))
            }
          >
            <ContentItemHeading
              level={Heading === 'h2' ? 2 : 4}
              className={watch || (classification && !draft.qualifiers?.length) ? 'sr-only' : headingClassName}
            >
              {m.correction_qualifiers({}, o)}
            </ContentItemHeading>
            {clockFields.length > 0 && (
              <EventFields<SnakInput>
                property={draft.property.id}
                parts={draft.qualifiers ?? []}
                locale={locale}
                label={(key) => pageText(current.release.properties[key]?.labels, locale).text}
                make={({ property, value }) => ({ property: { id: property.id }, value })}
                change={(qualifiers) => {
                  if (lifetime.active()) change({ ...draft, qualifiers });
                }}
              />
            )}
            {(draft.qualifiers ?? []).map((part, index) =>
              clockFields.includes(part.property.id) ||
              (imageSubject && cropControlIncludes(draft, part.property.id)) ? null : (
                <PartEditor
                  localKey={identity(part).key}
                  control={partControl}
                  excluded={!definition?.qualifiers.includes(part.property.id)}
                  feedback={scalarFeedback(`qualifier-${index}`, part)}
                  concrete={watch}
                  ariaLabel={
                    watch && part.property.id === 'schema:inLanguage' ? m.rw_catalogue_watch_audio({}, o) : undefined
                  }
                  key={identity(part).key}
                  part={part}
                  read={current}
                  locale={locale}
                  unitLabel={unitLabel}
                  removal={
                    identity(part).added && (
                      <>
                        <Button
                          className={actionClassName}
                          type="button"
                          variant="ghost"
                          onClick={(event) => remove(event.currentTarget, part, 'qualifier')}
                        >
                          {m.correction_remove_qualifier({}, o)}
                        </Button>
                        {choice(identity(part).key, 'qualifier')}
                      </>
                    )
                  }
                  onChange={(value) =>
                    change({
                      ...draft,
                      qualifiers: draft.qualifiers!.map((item, i) =>
                        i === index ? revision(item, { ...item, value }) : item,
                      ),
                    })
                  }
                />
              ),
            )}
            <AddPart
              allowItems={!!partControl}
              watch={watch}
              ids={
                definition?.qualifiers.filter((id) => {
                  if (clockFields.includes(id) || (imageSubject && artworkQualifiers.includes(id))) return false;
                  if (draft.property.id === 'wdt:P710' && id === 'wdt:P3831')
                    return !draft.qualifiers?.some((part) => part.property.id === id);
                  if (watch && !current.release.properties[id]?.multivalued)
                    return !draft.qualifiers?.some((part) => part.property.id === id);
                  return true;
                }) ?? []
              }
              read={current}
              locale={locale}
              compact={classification || watch}
              label={m.correction_add_qualifier({}, o)}
              onAdd={(id, event) =>
                change({
                  ...draft,
                  qualifiers: [
                    ...(draft.qualifiers ?? []),
                    addition({ property: { id }, value: { type: 'value', content: '' } }, event),
                  ],
                })
              }
            />
          </section>
        </>
      )}
      {(!watch || referencesOnly) && citations}
    </>
  );
}

export const StatementEditor = catalogueEditor(StatementEditorWorkspace);

function liveStatementReadingPort(): StatementReadingPort {
  return {
    renderValue: ({ snak, related, locale, link }) => (
      <CandidateValue snak={snak} related={related} locale={locale} link={link} />
    ),
  };
}

function LiveStatementReading({ children }: { children: ReactNode }) {
  const port = useMemo(liveStatementReadingPort, []);
  return <StatementReadingProvider port={port}>{children}</StatementReadingProvider>;
}

function StatementEditorWorkspace(props: Parameters<typeof StatementEditorLive>[0]) {
  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationContext={statementAddress}>
      <LiveStatementReading>
        <StatementEditorLive {...props} />
      </LiveStatementReading>
    </AuthoringDepartureBoundary>
  );
}

function StatementEditorLive({
  initial,
  guestReturnTo,
  locale,
  transport,
  review,
  lifecycle,
  onLifecycleClear,
  sourceReturn: suppliedReturn,
  galleryReturn,
}: {
  initial: EditorRead;
  guestReturnTo?: string | undefined;
  locale: string;
  transport: EditorTransport;
  review: (session: string | undefined) => CandidateTransport;
  lifecycle?: ContributionTransport;
  sourceReturn?: ReactNode;
  galleryReturn?: CorrectionSubjectIdentity | undefined;
  onLifecycleClear?: () => void | Promise<void>;
}) {
  const mount = useEditorLifetime();
  const o = { locale: locale as never };
  const feedbackId = useId();
  const [read, setRead] = useState(initial);
  const [baseline, setBaseline] = useState<StatementInput | null>(() =>
    guestReturnTo ? null : initialEditorDraft(initial),
  );
  const [draft, setDraft] = useState<StatementInput | null>(() => (guestReturnTo ? null : initialEditorDraft(initial)));
  const [failure, setFailure] = useState<Extract<ProposalResult, { ok: false }> | null>(null);
  const [result, setResult] = useState<Extract<ProposalResult, { ok: true }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [receiptVisible, setReceiptVisible] = useState(false);
  const [reviewTrigger, setReviewTrigger] = useState<HTMLButtonElement | null>(null);
  const [submitted, setSubmitted] = useState<{ address: ContributionAddress; href?: string }>();
  const [cleared, setCleared] = useState(false);
  const pending = useRef<ProposalCommand | null>(null);
  const running = useRef(false);
  const draftRevision = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const recovery = useRef<HTMLDivElement>(null);
  const address = useRef(initial.ok ? initial : undefined);
  const reloadIntent = useRef<{ opener: HTMLButtonElement; completed: boolean } | undefined>(undefined);
  useLayoutEffect(() => {
    const cancel = (event: Event) => {
      const intent = reloadIntent.current;
      if (
        intent &&
        (event.type === 'pointerdown' ||
          (event.target !== intent.opener &&
            event.target !== document.body &&
            event.target !== document.documentElement))
      )
        reloadIntent.current = undefined;
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('focusin', cancel, true);
    return () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', cancel, true);
    };
  }, []);
  useLayoutEffect(() => {
    const intent = reloadIntent.current;
    if (!intent?.completed || busy) return;
    reloadIntent.current = undefined;
    if (!mount.active()) return;
    const active = document.activeElement;
    if (intent.opener.isConnected && active === intent.opener) return;
    if (active && active !== document.body && active !== document.documentElement) return;
    (read.ok ? heading.current : recovery.current)?.focus();
  }, [busy, read, mount]);
  const lifetime = useCatalogueLifetime(JSON.stringify([draftRevision.current, draft?.property.id]), mount);
  const current = read.ok ? read : undefined;
  const proposalAvailability = correctionProposalAvailability(current?.actions);
  const inspectionAvailability = correctionInspectionAvailability(current?.actions);
  const subject = current?.public.subject;
  const label = subject ? pageText(subject.labels, locale).text : '';
  const href = subject ? subjectHref({ id: subject.id, label }, locale).href : undefined;
  const original = address.current?.source;
  const galleryHref =
    href && original && original.property.id === 'rezics:galleryImage'
      ? galleryItemHref(`${href}/gallery`, original.id)
      : cleared
        ? undefined
        : galleryReturn?.href;
  const sourceReturn =
    suppliedReturn ??
    (galleryHref ? (
      <a className={buttonVariants({ variant: 'ghost', className: actionClassName })} href={galleryHref}>
        {m.subject_gallery({}, o)}
      </a>
    ) : href && original?.property.id === 'schema:image' ? (
      <a
        className={buttonVariants({ variant: 'ghost', className: actionClassName })}
        href={href + '/edit?' + new URLSearchParams({ property: 'schema:image' })}
      >
        {m.editor_media_image_properties({}, o)}
      </a>
    ) : undefined);
  const field = draft?.property.id ?? current?.source?.property.id;
  const definition = field && current ? current.release.properties[field] : undefined;
  const feedback: StatementFeedback = {
    id: feedbackId,
    errors:
      draft && current
        ? presentStatementViolations(failure?.errors ?? [], draft, current.release, locale, feedbackId)
        : [],
  };
  const image = field === 'schema:image' && definition?.datatype === 'media';
  const galleryImage = field === 'rezics:galleryImage' && definition?.datatype === 'media';
  const proposalSummary = current && draft && !cleared && (
    <div className="min-w-0 space-y-1 wrap-anywhere">
      <p className="text-sm text-muted-foreground">
        <bdi>{label || m.subject_value_unlabelled({}, o)}</bdi> ·{' '}
        {pageText(definition?.labels, locale).text || draft.property.id}
      </p>
      <div className="font-semibold">
        {galleryImage && draft.value.type === 'value' ? (
          <GalleryProposalImage media={draft.value.content} locale={locale} />
        ) : image ? (
          <ArtworkStatementPreview statement={draft} source={current.source?.id} locale={locale} />
        ) : (
          <PartValue part={draft} read={current} locale={locale} />
        )}
      </div>
      {(galleryImage || image) &&
        draft.qualifiers
          ?.filter((part) => !cropCaptionIncludes(draft, part.property.id))
          .map((part, index) => (
            <div key={index} className="text-sm">
              <span className="me-2 text-muted-foreground">
                {pageText(current.release.properties[part.property.id]?.labels, locale).text ||
                  m.subject_value_unlabelled({}, o)}
              </span>
              <PartValue part={part} read={current} locale={locale} />
            </div>
          ))}
    </div>
  );
  const dirty = !result && statementDraftChanged(baseline, draft);
  const guideReturn =
    href && draft
      ? `${href}/edit?${new URLSearchParams({ property: draft.property.id, ...(current?.source ? { statement: current.source.id } : {}) })}`
      : undefined;
  const change = (next: StatementInput) => {
    if (!lifetime.active() || !current) return;
    if (!pending.current) {
      lifetime.retire();
      draftRevision.current++;
      running.current = false;
      setBusy(false);
      setDraft(next);
      setFailure(null);
    }
  };
  async function reload(event: MouseEvent<HTMLButtonElement>) {
    if (!lifetime.active() || running.current || pending.current || result) return;
    reloadIntent.current =
      event.detail === 0 && event.currentTarget === document.activeElement && event.currentTarget.isConnected
        ? { opener: event.currentTarget, completed: false }
        : undefined;
    // Retire callbacks synchronously; the holder and its native command remain independent of this read.
    lifetime.retire();
    const revision = ++draftRevision.current;
    running.current = true;
    setRead({ ok: false, reason: 'unavailable' });
    setFailure(null);
    setBusy(true);
    const active = () => mount.active() && draftRevision.current === revision;
    try {
      const next = applyEditorReload(await transport.read(), address.current, draft);
      if (!active()) return;
      setRead(next.read);
      if (next.read.ok) {
        address.current ??= next.read;
        if (!guestReturnTo && next.draft) {
          setBaseline(next.baseline ?? next.draft);
          setDraft(next.draft);
        }
      }
    } catch {
      if (!active()) return;
      setRead({ ok: false, reason: 'unavailable' });
    } finally {
      if (!active()) return;
      if (reloadIntent.current) reloadIntent.current.completed = true;
      running.current = false;
      setBusy(false);
    }
  }
  async function submit() {
    if (!lifetime.active()) return;
    if (guestReturnTo || !draft || !subject || running.current) return;
    if (!pending.current) {
      const decision = proposalDecision(draft, current?.release, proposalAvailability);
      if ('blocked' in decision) return;
      if ('errors' in decision) {
        setFailure({ ok: false, reason: 'invalid', errors: decision.errors });
        return;
      }
      pending.current = proposalFromDraft(subject.id, draft, crypto.randomUUID());
    }
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const next = await transport.propose(pending.current);
      if (!lifetime.active()) return;
      if (next.ok) {
        setResult(next);
        setSubmitted({
          address: {
            id: pending.current.id,
            property: pending.current.statement.property.id,
            candidate: next.candidate,
            ...(next.session ? { session: next.session } : {}),
          },
          ...(href ? { href } : {}),
        });
        pending.current = null;
      } else {
        setFailure(next);
        if (next.reason !== 'unavailable') pending.current = null;
      }
    } catch {
      if (!lifetime.active()) return;
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }
  const watches = watchDestinations(current?.public.subject.statements['rezics:watchUrl']);
  const evidence = current?.source && (
    <section className="min-w-0 [overflow-wrap:anywhere]">
      <ContentItemFrame as="div" className="min-w-0 space-y-3 border-y border-border py-5 @3xl:border-t-0 @3xl:pt-0">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <ContentItemHeading level={2} className={headingClassName}>
            {m.candidate_current({}, o)} · {pageText(definition?.labels, locale).text}
          </ContentItemHeading>
          {guestReturnTo && (
            <CorrectionEntry className={actionClassName} returnTo={guestReturnTo} label={m.facts_edit_field({}, o)} />
          )}
        </div>
        {galleryImage && current.source.value.type === 'value' ? (
          <GalleryProposalImage current media={current.source.value.content} locale={locale} />
        ) : image ? (
          <ArtworkStatementPreview statement={current.source} locale={locale} />
        ) : (
          <PartValue part={current.source} read={current} locale={locale} watches={watches} />
        )}
        {current.source.qualifiers.map((part, index) =>
          image && cropCaptionIncludes(current.source!, part.property.id) ? null : (
            <div
              key={index}
              className={cn(
                'grid min-w-0 gap-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-3',
                galleryImage && 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3',
              )}
            >
              <span className="text-sm text-muted-foreground">
                {pageText(current.release.properties[part.property.id]?.labels, locale).text ||
                  m.subject_value_unlabelled({}, o)}
                :{' '}
              </span>
              <div className="min-w-0">
                <PartValue part={part} read={current} locale={locale} watches={watches} />
              </div>
            </div>
          ),
        )}
        <StatementReferenceGroups
          references={current.source.references}
          locale={locale}
          label={(id) => pageText(current.release.properties[id]?.labels, locale)}
          value={(part) => <PartValue part={part} read={current} locale={locale} watches={watches} />}
        />
      </ContentItemFrame>
    </section>
  );
  const editor = (
    <article
      className="@container mx-auto min-w-0 w-full max-w-4xl space-y-6 p-4 [overflow-wrap:anywhere] [&_[tabindex='-1']:focus]:outline-2 [&_[tabindex='-1']:focus]:outline-offset-2 [&_[tabindex='-1']:focus]:outline-ring sm:p-6"
      aria-busy={busy}
    >
      <StatementEditorNavigation dirty={dirty} pending={pending.current !== null} />
      <SubjectEditHeading
        title={m.correction_title({}, o)}
        headingRef={heading}
        identity={
          subject && href
            ? {
                id: subject.id,
                typeId: subject.type,
                summary: current?.public.summary,
                href: galleryHref ?? href,
                label: label || m.subject_value_unlabelled({}, o),
                lang: pageText(subject.labels, locale).lang,
                type: pageText(current?.release.types[subject.type]?.labels, locale).text,
              }
            : cleared
              ? undefined
              : galleryReturn
        }
      >
        {current && <EditionCorrectionIdentity reading={current.public} locale={locale} />}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.correction_global({}, o)}</p>
          {subject && <CorrectionIdentityDetails subject={subject} locale={locale} />}
        </div>
        {!guestReturnTo &&
          current?.source &&
          href &&
          canSaveCounts(current) &&
          isBookCount(current, current.source.property.id) && (
            <a
              className={linkClassName}
              href={`${href}/edit?${new URLSearchParams({ property: current.source.property.id })}`}
            >
              {m.book_count_edit({}, o)}
            </a>
          )}
        {!guestReturnTo && proposalAvailability === 'unavailable' && current && (
          <p role="status">{m.correction_actions_unavailable({}, o)}</p>
        )}
        {proposalAvailability === 'denied' && current && <p role="status">{m.correction_denied({}, o)}</p>}
        {subject && (
          <DefinitionGuideLink
            locale={locale}
            address={{ type: subject.type, returnTo: guestReturnTo ?? guideReturn }}
          />
        )}
      </SubjectEditHeading>
      {!read.ok && !result && !busy && (
        <div ref={recovery} tabIndex={-1}>
          {galleryHref && (read.reason === 'unavailable' || read.reason === 'stale') ? (
            <p role="alert">{m.own_media_container_unavailable({}, o)}</p>
          ) : (
            <EditorFailure reason={read.reason} locale={locale} />
          )}
        </div>
      )}
      {busy && <p role="status">{m.correction_saving({}, o)}</p>}
      {result ? (
        <section className={reviewControlsClassName}>
          {(lifecycle ? receiptVisible : inspectionAvailability === 'allowed') && proposalSummary}
          {!cleared && <p role="status">{m.correction_proposed({}, o)}</p>}
          <div className="flex flex-wrap gap-3">
            {!cleared &&
              (inspectionAvailability === 'allowed' ? (
                <Button
                  className={actionClassName}
                  type="button"
                  onClick={(event) => {
                    if (!lifetime.active()) return;
                    if (reviewTrigger) {
                      event.currentTarget.closest('section')?.querySelector<HTMLElement>('#candidate-review')?.focus();
                      return;
                    }
                    event.currentTarget.focus({ preventScroll: true });
                    setReviewTrigger(event.currentTarget);
                  }}
                >
                  {m.correction_review({}, o)}
                </Button>
              ) : (
                <p role="status">
                  {inspectionAvailability === 'denied'
                    ? m.candidate_denied({}, o)
                    : m.candidate_actions_unavailable({}, o)}
                </p>
              ))}
            {!cleared && subject && href && (
              <ProposalOutcomeLink subject={subject} locale={locale} revision={result.revision} />
            )}
            {sourceReturn}
            {submitted?.href && (
              <a className={buttonVariants({ variant: 'outline', className: actionClassName })} href={submitted.href}>
                {m.candidate_view_public({}, o)}
              </a>
            )}
          </div>
          {lifecycle && submitted && (
            <ContributionLifecycle
              address={submitted.address}
              locale={locale}
              transport={lifecycle}
              onVisibilityChange={setReceiptVisible}
              onClear={async () => {
                if (!lifetime.active()) return;
                setCleared(true);
                setReviewTrigger(null);
                setDraft(null);
                setRead({ ok: false, reason: 'unavailable' });
                setFailure(null);
                pending.current = null;
                await onLifecycleClear?.();
                if (!lifetime.active()) return;
              }}
            />
          )}
          {!cleared && reviewTrigger && draft && subject && (
            <CandidateReview
              id={subject.id}
              locale={locale}
              initialProperty={draft.property.id}
              exactCandidate={result.candidate}
              reviewTrigger={reviewTrigger}
              onClose={() => {
                setReviewTrigger(null);
                reviewTrigger.focus();
              }}
              transport={review(result.session)}
            />
          )}
        </section>
      ) : guestReturnTo && evidence ? (
        evidence
      ) : draft && current ? (
        <form
          ref={form}
          id={`${feedbackId}-fields`}
          tabIndex={-1}
          aria-label={m.correction_title({}, o)}
          className={
            current.source
              ? galleryImage
                ? 'grid min-w-0 items-start gap-6 @3xl:grid-cols-2'
                : 'grid min-w-0 items-start gap-6 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'
              : 'min-w-0 space-y-6'
          }
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {evidence}
          <fieldset disabled={busy || !!pending.current} className="min-w-0 space-y-6">
            <legend className={galleryImage ? cn(headingClassName, 'mb-3') : 'text-xl font-semibold'}>
              {m.facts_private({}, o)}
            </legend>
            <StatementFields
              draft={draft}
              current={current}
              locale={locale}
              change={change}
              guideReturn={guideReturn}
              readReports={transport.readReports}
              feedback={feedback}
            />
          </fieldset>
          <FormActions className={current.source ? '@3xl:col-start-2' : undefined}>
            {failure && (
              <div className="min-w-0 basis-full space-y-3 rounded-lg border border-destructive/50 p-4">
                {pending.current ? (
                  <p role="alert">{m.facts_uncertain({}, o)}</p>
                ) : (
                  <EditorFailure reason={failure.reason} locale={locale} />
                )}
                <StatementViolationLinks feedback={feedback} locale={locale} active={() => lifetime.active()} />
              </div>
            )}
            <div className="min-w-0 basis-full wrap-anywhere">
              {proposalSummary}
              <p className="text-sm text-muted-foreground">
                {proposalAvailability === 'allowed'
                  ? definition && bookCountInput(draft, definition)
                    ? m.facts_intro({}, o)
                    : m.correction_intro({}, o)
                  : proposalAvailability === 'denied'
                    ? m.correction_denied({}, o)
                    : m.correction_actions_unavailable({}, o)}
              </p>
            </div>
            <Button
              className={actionClassName}
              type="submit"
              disabled={busy || (!pending.current && proposalAvailability !== 'allowed')}
            >
              {pending.current ? m.correction_retry({}, o) : m.correction_submit({}, o)}
            </Button>
            {!pending.current && (
              <Button
                className={actionClassName}
                type="button"
                variant="outline"
                disabled={busy}
                onClick={(event) => void reload(event)}
              >
                {m.correction_reload({}, o)}
              </Button>
            )}
            {sourceReturn ||
              (href && (
                <a
                  className={buttonVariants({ variant: 'ghost', className: actionClassName })}
                  href={`${href}/details`}
                >
                  {m.correction_back({}, o)}
                </a>
              ))}
          </FormActions>
        </form>
      ) : (
        <div className="space-y-3">
          {galleryHref ? null : draft ? (
            <section className="min-w-0 space-y-3 rounded-xl bg-card p-4">
              <h2 className={headingClassName}>{m.facts_private({}, o)}</h2>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-sm">
                {JSON.stringify(draft, null, 2)}
              </pre>
            </section>
          ) : (
            <p>{m.correction_empty({}, o)}</p>
          )}
          {sourceReturn ||
            (href && (
              <a className={linkClassName} href={`${href}/details`}>
                {m.correction_back({}, o)}
              </a>
            ))}
          <Button
            className={actionClassName}
            type="button"
            variant="outline"
            disabled={busy}
            onClick={(event) => void reload(event)}
          >
            {m.correction_reload({}, o)}
          </Button>
        </div>
      )}
    </article>
  );
  return (galleryImage || image) && subject && current?.source ? (
    <ArtworkProposal
      subject={subject.id}
      locale={locale}
      {...(galleryImage && {
        statement: current.source.id,
        suitability: current.artworkSuitability ?? defaultReader.suitability,
      })}
    >
      {editor}
    </ArtworkProposal>
  ) : (
    editor
  );
}
