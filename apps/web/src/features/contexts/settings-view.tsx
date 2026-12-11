import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import {
  emptyLabelRow,
  filterSettings,
  labelRowIssue,
  pageSettings,
  propertyCaption,
  settingsChoice,
  type CapturedPolicy,
  type DefaultMode,
  type LabelRow,
  type SettingsPreview,
  type SettingsRead,
  type SettingsSnapshot,
} from './settings';

const actionClassName =
  'h-auto min-h-9 max-md:min-h-11 pointer-coarse:min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]';
const formControlClass = 'min-h-11 min-w-0 max-w-full';
const languageControlClass =
  'min-h-11 w-full whitespace-normal data-[size=default]:h-auto [&_[data-slot=select-value]]:line-clamp-none';
const summaryClassName =
  'min-h-11 min-w-11 max-w-full cursor-pointer content-center font-medium [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const options = (locale: string) => ({ locale: locale as never });

export function ContextLabelRows({
  locale,
  rows,
  disabled,
  invalidId,
  onChange,
  control,
  languageLabel,
  nameLabel,
  nameHelp,
}: {
  locale: string;
  rows: readonly LabelRow[];
  disabled: boolean;
  invalidId?: string;
  onChange: (rows: LabelRow[]) => void;
  control?: string;
  languageLabel?: string;
  nameLabel?: string;
  nameHelp?: string;
}) {
  const o = options(locale);
  const addedField = useRef<string | null>(null);
  useLayoutEffect(() => {
    const field = addedField.current;
    addedField.current = null;
    if (field && !disabled) document.getElementById(field)?.focus();
  }, [rows, disabled]);
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const languageText = languageLabel ?? m.ctxw_language({}, o);
  const nameText = nameLabel ?? m.ctxw_label({}, o);
  const helpText = nameHelp ?? m.ctxw_label_help({}, o);
  return (
    <div className="space-y-4" data-context-labels>
      {rows.map((row, index) => {
        const issue = labelRowIssue(rows, row);
        const languageId = `${row.id}-language`;
        const textId = `${row.id}-text`;
        return (
          <fieldset
            key={row.id}
            id={row.id}
            disabled={disabled}
            className="min-w-0 space-y-3 border-b border-border pb-4"
            data-context-label-row={row.id}
          >
            <legend className="sr-only">{nameText}</legend>
            <div className="grid min-w-0 items-start gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <Field data-invalid={issue === 'language' || issue === 'duplicate' || undefined}>
                <FieldLabel htmlFor={languageId}>{languageText}</FieldLabel>
                <SharedSelect.Select
                  value={row.language}
                  disabled={disabled}
                  items={locales.map((language) => ({ value: language, label: names.of(language) ?? language }))}
                  onValueChange={(value) => {
                    const language = value ?? row.language;
                    onChange(rows.map((entry) => (entry.id === row.id ? { ...entry, language } : entry)));
                  }}
                >
                  <SharedSelect.SelectTrigger
                    id={languageId}
                    data-editorial-control={control}
                    className={languageControlClass}
                  >
                    <SharedSelect.SelectValue />
                  </SharedSelect.SelectTrigger>
                  <SharedSelect.SelectContent>
                    <SharedSelect.SelectGroup>
                      {locales.map((language) => (
                        <SharedSelect.SelectItem key={language} value={language}>
                          {names.of(language) ?? language}
                        </SharedSelect.SelectItem>
                      ))}
                    </SharedSelect.SelectGroup>
                  </SharedSelect.SelectContent>
                </SharedSelect.Select>
                {issue === 'duplicate' ? (
                  <FieldError>{m.ctxw_label_duplicate({}, o)}</FieldError>
                ) : issue === 'language' ? (
                  <FieldError>{m.ctxw_invalid({}, o)}</FieldError>
                ) : null}
              </Field>
              <Field data-invalid={invalidId === textId || issue === 'text' || undefined}>
                <FieldLabel htmlFor={textId}>{nameText}</FieldLabel>
                <Input
                  id={textId}
                  className={formControlClass}
                  data-editorial-control={control}
                  lang={row.language}
                  value={row.text}
                  required
                  maxLength={250}
                  disabled={disabled}
                  aria-invalid={invalidId === textId || issue === 'text' || undefined}
                  aria-describedby={`${textId}-help`}
                  onChange={(event) =>
                    onChange(
                      rows.map((entry) => (entry.id === row.id ? { ...entry, text: event.target.value } : entry)),
                    )
                  }
                />
              </Field>
            </div>
            <FieldDescription id={`${textId}-help`}>{helpText}</FieldDescription>
            {rows.length > 1 ? (
              <Button
                type="button"
                variant="outline"
                className={actionClassName}
                data-editorial-control={control}
                disabled={disabled}
                onClick={() => {
                  const next = rows.filter((entry) => entry.id !== row.id);
                  onChange(next);
                  const focus = next[Math.min(index, next.length - 1)];
                  if (focus) document.getElementById(`${focus.id}-text`)?.focus();
                }}
              >
                {m.ctxw_remove_language({}, o)}
              </Button>
            ) : null}
          </fieldset>
        );
      })}
      <Button
        type="button"
        variant="outline"
        className={actionClassName}
        data-editorial-control={control}
        disabled={disabled || rows.length >= locales.length}
        onClick={() => {
          const used = new Set(rows.map((row) => row.language));
          const language = locales.find((entry) => !used.has(entry)) ?? locale;
          const added = emptyLabelRow(language);
          addedField.current = `${added.id}-text`;
          onChange([...rows, added]);
        }}
      >
        {m.ctxw_add_language({}, o)}
      </Button>
    </div>
  );
}

export function SettingsPicker({
  locale,
  inventory,
  selected,
  disabled,
  onSelect,
  onReload,
  control,
}: {
  locale: string;
  inventory: SettingsRead | null | undefined;
  selected: string | null;
  disabled: boolean;
  onSelect: (id: string | null) => void;
  onReload?: () => void;
  control?: string;
}) {
  const o = options(locale);
  const field = useId();
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const snapshot = inventory?.kind === 'ready' ? inventory.snapshot : null;
  const listed = snapshot ? filterSettings(snapshot, query, locale) : [];
  const page = pageSettings(listed, offset);
  const choice = selected && snapshot ? settingsChoice(snapshot, selected) : undefined;
  const selectedMissing = !!selected && snapshot && !choice;
  const optionsOnPage = choice && !page.items.includes(choice) ? [choice, ...page.items] : page.items;
  return (
    <section className="space-y-3" data-context-settings-picker>
      <h2 id={`${field}-title`} className="text-lg font-semibold">
        {m.ctxw_policy({}, o)}
      </h2>
      <p className="text-sm text-muted-foreground">{m.ctxw_policy_help({}, o)}</p>
      {selected && (!snapshot || !snapshot.ids.length) ? (
        <Button
          className={actionClassName}
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => onSelect(null)}
        >
          {m.ctxw_policy_none({}, o)}
        </Button>
      ) : null}
      {!inventory || inventory.kind === 'loading' ? (
        <p role="status">{m.ctxw_policy_loading({}, o)}</p>
      ) : inventory.kind === 'denied' ? (
        <p role="status">{m.ctxw_policy_denied({}, o)}</p>
      ) : inventory.kind === 'unavailable' ? (
        <div className="space-y-2" role="status">
          <p>{m.ctxw_policy_unavailable({}, o)}</p>
          {onReload ? (
            <Button type="button" variant="outline" className={actionClassName} disabled={disabled} onClick={onReload}>
              {m.ctxw_reread({}, o)}
            </Button>
          ) : null}
        </div>
      ) : snapshot && snapshot.ids.length === 0 ? (
        <p role="status">{m.ctxw_policy_empty({}, o)}</p>
      ) : snapshot ? (
        <>
          <Field>
            <FieldLabel htmlFor={`${field}-filter`}>{m.ctxw_policy_filter({}, o)}</FieldLabel>
            <Input
              id={`${field}-filter`}
              className={formControlClass}
              data-editorial-control={control}
              type="search"
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
              }}
              value={query}
              disabled={disabled}
              onChange={(event) => {
                setQuery(event.target.value);
                setOffset(0);
              }}
            />
          </Field>
          <RadioGroup
            aria-labelledby={`${field}-title`}
            className="gap-1"
            name={`${field}-policy`}
            value={selected ?? ''}
            disabled={disabled}
            onValueChange={(value) => {
              if (!disabled && typeof value === 'string') onSelect(value || null);
            }}
          >
            <Field orientation="horizontal" className="min-h-11">
              <RadioGroupItem id={`${field}-none`} value="" />
              <FieldLabel htmlFor={`${field}-none`}>{m.ctxw_policy_none({}, o)}</FieldLabel>
            </Field>
            {optionsOnPage.map((option) => {
              const title = pickText(option.labels, locale);
              const id = `${field}-policy-${option.id}`;
              return (
                <Field key={option.id} orientation="horizontal" className="min-h-11">
                  <RadioGroupItem id={id} aria-labelledby={`${id}-label`} value={option.id} />
                  <FieldLabel id={`${id}-label`} htmlFor={id} className="min-w-0">
                    <span className="min-w-0">
                      <span className="block font-medium" lang={title.lang ?? undefined}>
                        {title.text || option.id}
                      </span>
                      {title.text ? (
                        <span className="block font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          {option.id}
                        </span>
                      ) : null}
                    </span>
                  </FieldLabel>
                </Field>
              );
            })}
          </RadioGroup>
          {query.trim() && !listed.length ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.rw_curation_policy_empty({}, o)}
            </p>
          ) : null}
          {selectedMissing ? <p role="status">{m.ctxw_policy_unknown({}, o)}</p> : null}
          <div className="flex flex-wrap gap-2">
            {page.previous !== null ? (
              <Button
                type="button"
                variant="outline"
                className={actionClassName}
                disabled={disabled}
                onClick={() => setOffset(page.previous!)}
              >
                {m.ctxw_previous({}, o)}
              </Button>
            ) : null}
            {page.next !== null ? (
              <Button
                type="button"
                variant="outline"
                className={actionClassName}
                disabled={disabled}
                onClick={() => setOffset(page.next!)}
              >
                {m.ctxw_next({}, o)}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

export function SettingsDefaultsList({
  locale,
  snapshot,
  defaults,
}: {
  locale: string;
  snapshot: SettingsSnapshot | null;
  defaults: Readonly<Record<string, DefaultMode>>;
}) {
  const o = options(locale);
  const entries = Object.entries(defaults);
  if (!entries.length) return <p className="text-sm text-muted-foreground">{m.ctx_reader_no_defaults({}, o)}</p>;
  return (
    <dl className="divide-y divide-border border-y border-border">
      {entries.map(([property, mode], index) => {
        const caption = propertyCaption(snapshot, property, locale);
        return (
          <div key={property} className="min-w-0 space-y-1 py-3">
            <dt className="font-medium">
              {caption.missing ? m.ctx_reader_rule({ number: index + 1 }, o) : caption.text}
            </dt>
            <dd className="space-y-1">
              <p>{mode === 'suppress' ? m.ctxw_suppress({}, o) : m.ctxw_inherit({}, o)}</p>
              {caption.missing ? (
                <p className="text-sm text-muted-foreground">{m.ctxw_property_unlabelled({}, o)}</p>
              ) : null}
              <details className="min-w-0 text-sm">
                <NativeDisclosureSummary className={summaryClassName}>
                  {m.ctx_reader_rule_reference({ number: index + 1 }, o)}
                </NativeDisclosureSummary>
                <dl className="space-y-1 pb-2">
                  <dt className="text-muted-foreground">{m.ctx_reader_property_key({}, o)}</dt>
                  <dd className="select-text font-mono [overflow-wrap:anywhere]" dir="auto">
                    {property}
                  </dd>
                </dl>
              </details>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function SettingsReview({
  locale,
  labels,
  preview,
  snapshot,
  changed,
}: {
  locale: string;
  labels: Readonly<Record<string, string>>;
  preview: SettingsPreview;
  snapshot: SettingsSnapshot | null;
  changed?: boolean;
}) {
  const o = options(locale);
  const choice = preview.settings && snapshot ? settingsChoice(snapshot, preview.settings) : undefined;
  const policyLabel = choice ? pickText(choice.labels, locale) : null;
  return (
    <section
      className="min-w-0 space-y-4 rounded-xl bg-muted/50 p-4 [overflow-wrap:anywhere] sm:p-5"
      data-context-settings-review
    >
      <h2 className="text-lg font-semibold">{m.ctxw_review_creation({}, o)}</h2>
      <p className="text-sm text-muted-foreground">{m.ctxw_review_help({}, o)}</p>
      {changed ? <p role="status">{m.ctxw_policy_changed({}, o)}</p> : null}
      <div className="space-y-2">
        <h3 className="font-semibold">{m.ctxw_review_labels({}, o)}</h3>
        <ul className="space-y-1">
          {Object.entries(labels).map(([language, text]) => (
            <li key={language} lang={language}>
              {text}
              <span className="text-sm text-muted-foreground"> · {language}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">{m.ctxw_review_policy({}, o)}</h3>
        {preview.settings ? (
          <>
            <p {...(policyLabel?.lang ? { lang: policyLabel.lang } : {})}>{policyLabel?.text || preview.settings}</p>
            <p className="font-mono text-sm [overflow-wrap:anywhere]">{preview.settings}</p>
            <p className="text-sm text-muted-foreground">
              {m.ctxw_review_release({}, o)}:{' '}
              <span className="font-mono [overflow-wrap:anywhere]">{preview.release}</span>
            </p>
          </>
        ) : (
          <p>{m.ctxw_review_none({}, o)}</p>
        )}
      </div>
      {preview.settings ? (
        <div className="space-y-2">
          <h3 className="font-semibold">{m.ctxw_review_defaults({}, o)}</h3>
          <SettingsDefaultsList locale={locale} snapshot={snapshot} defaults={preview.defaults} />
        </div>
      ) : null}
    </section>
  );
}

export function CapturedSettings({
  locale,
  captured,
  snapshot,
  labels,
  preview,
  mismatch,
}: {
  locale: string;
  captured: CapturedPolicy;
  snapshot: SettingsSnapshot | null;
  labels?: Exclude<SettingsRead, { kind: 'ready' }>['kind'] | 'ready';
  preview?: SettingsPreview;
  mismatch?: boolean;
}) {
  const o = options(locale);
  const usable = snapshot && captured.settings && snapshot.digest === captured.settings.release ? snapshot : null;
  const choice = captured.settings && usable ? settingsChoice(usable, captured.settings.id) : undefined;
  const title = choice ? pickText(choice.labels, locale) : null;
  const labelsState = labels ?? (usable ? 'ready' : undefined);
  return (
    <section className="min-w-0 space-y-3" data-context-captured-settings>
      <h2 className="text-xl font-semibold">{m.ctxw_settings({}, o)}</h2>
      {mismatch && preview ? <p role="status">{m.ctxw_captured_mismatch({}, o)}</p> : null}
      {captured.settings ? (
        <div className="space-y-2">
          <p className="font-medium">{m.ctx_reader_settings_selected({}, o)}</p>
          {title?.text ? <p {...(title.lang ? { lang: title.lang } : {})}>{title.text}</p> : null}
          {labelsState === 'loading' ? <p role="status">{m.ctxw_policy_loading({}, o)}</p> : null}
          {labelsState === 'denied' ? <p role="status">{m.ctxw_policy_denied({}, o)}</p> : null}
          {labelsState === 'unavailable' ? <p role="status">{m.ctxw_captured_unavailable({}, o)}</p> : null}
          <details className="min-w-0 text-sm">
            <NativeDisclosureSummary className={summaryClassName}>
              {m.ctx_reader_settings_details({}, o)}
            </NativeDisclosureSummary>
            <dl className="space-y-3 pb-3">
              <div>
                <dt className="text-muted-foreground">{m.ctxw_setting({}, o)}</dt>
                <dd className="select-text font-mono [overflow-wrap:anywhere]" dir="auto">
                  {captured.settings.id}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{m.ctxw_release({}, o)}</dt>
                <dd className="select-text font-mono [overflow-wrap:anywhere]" dir="auto">
                  {captured.settings.release}
                </dd>
              </div>
            </dl>
          </details>
        </div>
      ) : (
        <p>{m.ctxw_no_settings({}, o)}</p>
      )}
      {Object.keys(captured.defaults).length ? (
        <div className="space-y-3">
          <h3 className="font-semibold">{m.ctx_reader_defaults({}, o)}</h3>
          <SettingsDefaultsList locale={locale} snapshot={usable} defaults={captured.defaults} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{m.ctx_reader_no_defaults({}, o)}</p>
      )}
    </section>
  );
}
