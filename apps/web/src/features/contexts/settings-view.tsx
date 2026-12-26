import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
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

const actionClassName = 'ui-control';
const formControlClass = 'min-w-0 max-w-full';
const languageControlClass =
  'w-full whitespace-normal data-[size=default]:h-auto [&_[data-slot=select-value]]:line-clamp-none';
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
}: {
  locale: string;
  rows: readonly LabelRow[];
  disabled: boolean;
  invalidId?: string;
  onChange: (rows: LabelRow[]) => void;
  control?: string;
  languageLabel?: string;
  nameLabel?: string;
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
  return (
    <div className="space-y-4" data-context-labels>
      {rows.map((row, index) => {
        const issue = labelRowIssue(rows, row);
        const textInvalid = invalidId === `${row.id}-text` || (issue === 'text' && row.text.length > 0);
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
              <Field data-invalid={textInvalid || undefined}>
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
                  aria-invalid={textInvalid || undefined}
                  onChange={(event) =>
                    onChange(
                      rows.map((entry) => (entry.id === row.id ? { ...entry, text: event.target.value } : entry)),
                    )
                  }
                />
              </Field>
            </div>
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

// The selected option can stay in view when the reader changes filters or pages.
function policyPeers(snapshot: SettingsSnapshot, locale: string) {
  return identityPeers(
    filterSettings(snapshot, '', locale),
    (choice) => choice.id,
    (choice) => [pickText(choice.labels, locale).text],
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
  const [requested, setRequested] = useState(1);
  const picker = useRef<HTMLElement>(null);
  const snapshot = inventory?.kind === 'ready' ? inventory.snapshot : null;
  const peers = snapshot && policyPeers(snapshot, locale);
  const listed = snapshot ? filterSettings(snapshot, query, locale) : [];
  const page = pageSettings(listed, requested);
  const choice = selected && snapshot ? settingsChoice(snapshot, selected) : undefined;
  const selectedMissing = !!selected && snapshot && !choice;
  const optionsOnPage = choice && !page.items.includes(choice) ? [choice, ...page.items] : page.items;
  return (
    <section ref={picker} className="scroll-mt-20 space-y-3" data-context-settings-picker>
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
                setRequested(1);
              }}
            />
          </Field>
          <CataloguePageNavigation
            page={page.page}
            pages={page.pages}
            labels={{
              navigation: m.ctxw_policy({}, o),
              previous: m.ctxw_previous({}, o),
              next: m.ctxw_next({}, o),
              page: (number) => m.library_window_number({ page: number }, o),
            }}
            disabled={disabled}
            onPageChange={(target) => {
              if (target === page.page) return;
              setRequested(target);
              picker.current?.scrollIntoView?.({ block: 'start' });
            }}
          />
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
              const matches = peers?.get(option.id);
              return (
                <Field key={option.id} orientation="horizontal" className="min-h-11">
                  <RadioGroupItem id={id} aria-labelledby={`${id}-label`} value={option.id} />
                  <FieldLabel id={`${id}-label`} htmlFor={id} className="min-w-0">
                    <span className="min-w-0 wrap-anywhere">
                      {title.text && <bdi lang={title.lang ?? undefined}>{title.text}</bdi>}
                      {(!title.text || matches) && (
                        <>
                          {' '}
                          <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
                            {shortenIdentifier(option.id, matches)}
                          </bdi>
                        </>
                      )}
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
          <div key={property} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 pt-3">
            <dt className="font-medium">
              {caption.missing ? m.ctx_reader_rule({ number: index + 1 }, o) : caption.text}
            </dt>
            <dd className="text-end">{mode === 'suppress' ? m.ctxw_suppress({}, o) : m.ctxw_inherit({}, o)}</dd>
            <dd className="col-span-full">
              {caption.missing ? (
                <p className="text-sm text-muted-foreground">{m.ctxw_property_unlabelled({}, o)}</p>
              ) : null}
              <details className="min-w-0 text-sm">
                <NativeDisclosureSummary className={summaryClassName}>
                  {m.ctx_reader_rule_reference({ number: index + 1 }, o)}
                </NativeDisclosureSummary>
                <dl className="space-y-1 pb-2">
                  <IdentifierDetail label={m.ctx_reader_property_key({}, o)} value={property} locale={locale} />
                </dl>
              </details>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function PolicyIdentity({
  id,
  release,
  snapshot,
  locale,
  versionLabel,
}: {
  id: string;
  release: string;
  snapshot: SettingsSnapshot | null;
  locale: string;
  versionLabel: string;
}) {
  const o = options(locale);
  const available = snapshot?.digest === release ? snapshot : null;
  const choice = available ? settingsChoice(available, id) : undefined;
  const title = choice && pickText(choice.labels, locale);
  const peers = available ? policyPeers(available, locale).get(id) : undefined;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere">
      {title?.text ? (
        <bdi className="font-medium" lang={title.lang ?? undefined}>
          {title.text}
        </bdi>
      ) : !choice ? (
        <span>{m.ctx_reader_settings_selected({}, o)}</span>
      ) : null}
      {choice && (!title?.text || peers) && (
        <ResourceIdentifier label={m.ctxw_setting({}, o)} value={id} peers={peers} locale={locale} />
      )}
      <ResourceDetails label={m.ctx_reader_settings_details({}, o)} locale={locale}>
        <dl className="space-y-3 pb-3">
          <IdentifierDetail label={m.ctxw_setting({}, o)} value={id} locale={locale} />
          {release && <IdentifierDetail label={versionLabel} value={release} locale={locale} />}
        </dl>
      </ResourceDetails>
    </div>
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
  const usable = snapshot?.digest === preview.release ? snapshot : null;
  return (
    <section
      className="min-w-0 space-y-4 rounded-xl bg-muted/50 p-4 [overflow-wrap:anywhere] sm:p-5"
      data-context-settings-review
    >
      <h2 className="text-lg font-semibold">{m.ctxw_review_creation({}, o)}</h2>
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
          <PolicyIdentity
            id={preview.settings}
            release={preview.release}
            snapshot={usable}
            locale={locale}
            versionLabel={m.ctxw_review_release({}, o)}
          />
        ) : (
          <p>{m.ctxw_review_none({}, o)}</p>
        )}
      </div>
      {preview.settings ? (
        <div className="space-y-2">
          <h3 className="font-semibold">{m.ctxw_review_defaults({}, o)}</h3>
          <SettingsDefaultsList locale={locale} snapshot={usable} defaults={preview.defaults} />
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
  const labelsState = labels ?? (usable ? 'ready' : undefined);
  return (
    <section className="min-w-0 space-y-3" data-context-captured-settings>
      <h2 className="text-xl font-semibold">{m.ctxw_settings({}, o)}</h2>
      {mismatch && preview ? <p role="status">{m.ctxw_captured_mismatch({}, o)}</p> : null}
      {captured.settings ? (
        <div className="space-y-2">
          <PolicyIdentity
            {...captured.settings}
            snapshot={usable}
            locale={locale}
            versionLabel={m.ctxw_release({}, o)}
          />
          {labelsState === 'loading' ? <p role="status">{m.ctxw_policy_loading({}, o)}</p> : null}
          {labelsState === 'denied' ? <p role="status">{m.ctxw_policy_denied({}, o)}</p> : null}
          {labelsState === 'unavailable' ? <p role="status">{m.ctxw_captured_unavailable({}, o)}</p> : null}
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
