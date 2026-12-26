import { useLayoutEffect, useRef, useState } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { IdentifierDetail } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { languageName } from '../../subject/language';
import type { TermEdit, TermField, TermsPatch } from './subject-terms';
import {
  formatTermPresence,
  replacementPresence,
  resolutionKey,
  type ResolutionKind,
  type TermFieldChange,
  type TermPresence,
} from './subject-terms-resolution';

const actionClassName = 'ui-control text-center';
const frameClassName = 'm-1 flex min-w-0 flex-col gap-4 p-3 sm:p-4';
const selectClassName = 'w-full min-w-0 max-w-full';

function readout(presence: TermPresence, language: string, absent: string, empty: string) {
  if (!presence.present) return <em className="text-muted-foreground">{absent}</em>;
  if (!presence.value.length) return <em className="text-muted-foreground">{empty}</em>;
  return (
    <span lang={language} dir="auto" className="block whitespace-pre-wrap [overflow-wrap:anywhere]">
      {formatTermPresence(presence)}
    </span>
  );
}

export function TermsConflictResolution({
  changes,
  choices,
  replacements,
  unresolved,
  omittedLanguages,
  removals,
  patch,
  revision,
  etag,
  reviewed,
  locale,
  fieldLabel,
  controlId,
  disabled,
  onChoose,
  onReplacement,
  onReview,
}: {
  changes: readonly TermFieldChange[];
  choices: Readonly<Record<string, ResolutionKind>>;
  replacements: Readonly<Record<string, TermEdit>>;
  unresolved: readonly TermFieldChange[];
  omittedLanguages: readonly string[];
  removals: readonly { language: string; field: TermField }[];
  patch: TermsPatch;
  revision: number;
  etag: string;
  reviewed: boolean;
  locale: string;
  fieldLabel: (field: TermField) => string;
  controlId: (part: string) => string;
  disabled: boolean;
  onChoose: (language: string, field: TermField, kind: ResolutionKind | '') => void;
  onReplacement: (language: string, field: TermField, value: string) => void;
  onReview: () => void;
}) {
  const options = { locale: locale as never };
  const unseen = m.gaplabels_term_unseen({}, options);
  const absent = m.catalogue_terms_absent({}, options);
  const empty = m.rwtermsresolve_empty({}, options);
  const overlaps = changes.filter((change) => change.overlap);
  const classified = changes.filter((change) => !change.overlap);
  const patchRows = reviewed ? termPatchRows(patch, fieldLabel) : [];
  const targetId = (change: TermFieldChange) => {
    const key = resolutionKey(change.language, change.field);
    return controlId(choices[key] === 'replacement' ? `resolve-${key}` : `resolve-${key}-choice`);
  };
  const keyboardReviewOpener = useRef<HTMLButtonElement | null>(null);
  const [reviewAction, setReviewAction] = useState(0);
  useLayoutEffect(() => {
    const opener = keyboardReviewOpener.current;
    if (!opener) return;
    keyboardReviewOpener.current = null;
    if (!reviewed || disabled || !opener.isConnected || opener.ownerDocument.activeElement !== opener) return;
    opener.ownerDocument.getElementById(controlId('patch-review'))?.focus();
  }, [controlId, disabled, reviewAction, reviewed]);
  const classLabel = (change: TermFieldChange) =>
    change.currentUnchanged
      ? m.catalogue_terms_class_current_unchanged({}, options)
      : change.userUnchanged
        ? m.catalogue_terms_class_user_unchanged({}, options)
        : m.catalogue_terms_class_same_result({}, options);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section className="flex min-w-0 flex-col gap-3" aria-labelledby={controlId('resolve')}>
        <ContentItemHeading
          id={controlId('resolve')}
          tabIndex={-1}
          className="scroll-mt-24 font-semibold focus:outline-2 focus:outline-offset-2 focus:outline-ring"
        >
          {m.catalogue_terms_resolve_title({}, options)}
        </ContentItemHeading>
        <p className="text-sm text-muted-foreground">{m.catalogue_terms_resolve_help({}, options)}</p>
        {overlaps.length > 0 && (
          <p role="status" className="text-sm font-medium tabular-nums">
            {m.rwtermsresolve_remaining({ count: String(unresolved.length) }, options)}
          </p>
        )}
        {unresolved.length > 0 && (
          <ul className="flex min-w-0 flex-wrap gap-2">
            {unresolved.map((change) => {
              const name = languageName(change.language, locale);
              const target = targetId(change);
              return (
                <li key={resolutionKey(change.language, change.field)} className="min-w-0 max-w-full">
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClassName}
                    disabled={disabled}
                    aria-controls={target}
                    onClick={(event) => event.currentTarget.ownerDocument.getElementById(target)?.focus()}
                  >
                    <span>
                      {name ? `${name} (${change.language})` : change.language} · {fieldLabel(change.field)}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {overlaps.map((change) => {
          const key = resolutionKey(change.language, change.field);
          const kind = choices[key] ?? '';
          const edit = replacements[key] ?? { mode: 'set' as const, value: formatTermPresence(change.intended) };
          const invalid = kind === 'replacement' && !replacementPresence(change.field, edit);
          const errorId = invalid ? controlId(`resolve-${key}-error`) : undefined;
          const aliasesHelpId = controlId(`resolve-${key}-aliases-help`);
          return (
            <FieldSet key={key} disabled={disabled} className="min-w-0 gap-0">
              <FieldLegend className="px-1">
                {change.language}: {fieldLabel(change.field)}
              </FieldLegend>
              <ContentItemFrame as="div" className={frameClassName}>
                <dl
                  id={controlId(`resolve-${key}-values`)}
                  className="grid min-w-0 gap-3 border-b border-border pb-3 text-sm sm:grid-cols-3 sm:gap-5 [&_dd]:wrap-anywhere"
                >
                  <div>
                    <dt className="text-muted-foreground">{m.catalogue_terms_original({}, options)}</dt>
                    <dd className="mt-1">{readout(change.original, change.language, unseen, empty)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{m.catalogue_terms_current({}, options)}</dt>
                    <dd className="mt-1">{readout(change.current, change.language, unseen, empty)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{m.catalogue_terms_intended({}, options)}</dt>
                    <dd className="mt-1">{readout(change.intended, change.language, absent, empty)}</dd>
                  </div>
                </dl>
                <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
                  <FieldLabel htmlFor={controlId(`resolve-${key}-choice`)}>
                    {m.catalogue_terms_resolve_choice({}, options)}
                  </FieldLabel>
                  <Select
                    disabled={disabled}
                    value={kind === '' ? null : kind}
                    onValueChange={(next) => {
                      // A displayed prefill belongs to the plan only after the editor chooses replacement.
                      if (next === 'replacement' && !replacements[key])
                        onReplacement(change.language, change.field, edit.value);
                      if (next === null || next === 'draft' || next === 'current' || next === 'replacement')
                        onChoose(change.language, change.field, next ?? '');
                    }}
                  >
                    <SelectTrigger
                      className={`${selectClassName} scroll-mt-80`}
                      id={controlId(`resolve-${key}-choice`)}
                      aria-invalid={invalid}
                      aria-describedby={[controlId(`resolve-${key}-values`), errorId].filter(Boolean).join(' ')}
                    >
                      <SelectValue placeholder={m.catalogue_terms_resolve_choose({}, options)} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value={null}>{m.catalogue_terms_resolve_choose({}, options)}</SelectItem>
                        <SelectItem data-value="current" value="current">
                          {m.catalogue_terms_keep_current({}, options)}
                        </SelectItem>
                        <SelectItem data-value="draft" value="draft">
                          {m.catalogue_terms_use_draft({}, options)}
                        </SelectItem>
                        <SelectItem data-value="replacement" value="replacement">
                          {m.catalogue_terms_edit_replacement({}, options)}
                        </SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                {kind === 'replacement' && (
                  <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
                    <FieldLabel htmlFor={controlId(`resolve-${key}`)}>
                      {m.catalogue_terms_replacement({}, options)}
                    </FieldLabel>
                    {change.field === 'aliases' ? (
                      <Textarea
                        className="min-w-0 scroll-mt-40 [overflow-wrap:anywhere]"
                        id={controlId(`resolve-${key}`)}
                        lang={change.language}
                        value={edit.value}
                        rows={3}
                        aria-invalid={invalid}
                        aria-describedby={[aliasesHelpId, errorId].filter(Boolean).join(' ')}
                        onChange={(event) => onReplacement(change.language, change.field, event.target.value)}
                      />
                    ) : (
                      <Input
                        className="min-w-0 scroll-mt-40"
                        id={controlId(`resolve-${key}`)}
                        lang={change.language}
                        value={edit.value}
                        maxLength={250}
                        aria-invalid={invalid}
                        aria-describedby={errorId}
                        onChange={(event) => onReplacement(change.language, change.field, event.target.value)}
                      />
                    )}
                    {change.field === 'aliases' && (
                      <FieldDescription id={aliasesHelpId}>
                        {m.catalogue_terms_alias_limits({}, options)}
                      </FieldDescription>
                    )}
                    {invalid && (
                      <FieldError
                        id={errorId}
                        errors={[
                          {
                            message:
                              change.field === 'labels'
                                ? m.catalogue_terms_validation_name({}, options)
                                : change.field === 'descriptions'
                                  ? m.catalogue_terms_validation_description({}, options)
                                  : m.catalogue_terms_validation_alias({}, options),
                          },
                        ]}
                      />
                    )}
                  </Field>
                )}
              </ContentItemFrame>
            </FieldSet>
          );
        })}
        {classified.length > 0 && (
          <ul className="flex min-w-0 flex-col gap-2 text-sm">
            {classified.map((change) => (
              <li key={resolutionKey(change.language, change.field)}>
                {change.language}: {fieldLabel(change.field)} — {classLabel(change)}
              </li>
            ))}
          </ul>
        )}
        {unresolved[0] && (
          <Button
            className={actionClassName}
            type="button"
            variant="outline"
            disabled={disabled}
            aria-controls={targetId(unresolved[0])}
            onClick={(event) => {
              const first = unresolved[0];
              if (first) event.currentTarget.ownerDocument.getElementById(targetId(first))?.focus();
            }}
          >
            {m.rwtermsresolve_jump({}, options)}
          </Button>
        )}
        <Button
          className={actionClassName}
          type="button"
          variant="outline"
          disabled={disabled || unresolved.length > 0}
          onClick={(event) => {
            keyboardReviewOpener.current = event.detail === 0 ? event.currentTarget : null;
            if (event.detail === 0) setReviewAction((current) => current + 1);
            onReview();
          }}
        >
          {m.catalogue_terms_review({}, options)}
        </Button>
      </section>
      {reviewed && (
        <section className="flex min-w-0 flex-col gap-3" aria-labelledby={controlId('patch-review')}>
          <ContentItemHeading
            id={controlId('patch-review')}
            tabIndex={-1}
            className="scroll-mt-24 font-semibold focus:outline-2 focus:outline-offset-2 focus:outline-ring"
          >
            {m.catalogue_terms_review_title({}, options)}
          </ContentItemHeading>
          {patchRows.length === 0 ? (
            <p role="status">{m.rwtermsresolve_unchanged({}, options)}</p>
          ) : (
            <div className="flex min-w-0 items-center gap-x-2 text-sm text-muted-foreground">
              <p>{m.catalogue_terms_review_help({ revision: String(revision) }, options)}</p>
              <ResourceDetails label={m.catalogue_technical_details({}, options)} locale={locale}>
                <dl>
                  <IdentifierDetail label="ETag" value={etag} locale={locale} />
                </dl>
              </ResourceDetails>
            </div>
          )}
          <dl className="flex min-w-0 flex-col gap-2 text-sm">
            {patchRows.map((row) => (
              <div key={row.key}>
                <dt className="font-medium">
                  {row.language}: {row.field}
                </dt>
                <dd>{readout(row.presence, row.language, absent, empty)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm">
            {m.catalogue_terms_review_omitted({}, options)}:{' '}
            {omittedLanguages.length ? omittedLanguages.join(', ') : m.catalogue_terms_review_none({}, options)}
          </p>
          <p className="text-sm">
            {m.catalogue_terms_review_removals({}, options)}:{' '}
            {removals.length
              ? removals.map((row) => `${row.language}: ${fieldLabel(row.field)}`).join(', ')
              : m.catalogue_terms_review_none({}, options)}
          </p>
        </section>
      )}
    </div>
  );
}

function termPatchRows(patch: TermsPatch, fieldLabel: (field: TermField) => string) {
  return (['labels', 'descriptions', 'aliases'] as const).flatMap((field) =>
    Object.entries(patch[field] ?? {}).map(([language, value]) => {
      const presence: TermPresence =
        value === null || (Array.isArray(value) && value.length === 0) ? { present: false } : { present: true, value };
      return { key: resolutionKey(language, field), language, field: fieldLabel(field), presence };
    }),
  );
}
