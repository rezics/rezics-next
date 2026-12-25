import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { UI_LOCALES, zonePrimaryLanguage, type ZoneConfiguration, type ZoneLanguage } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel, FieldDescription } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';

type Names = Pick<ZoneConfiguration, 'labels'> & { primaryLanguage: ZoneLanguage };

/** Shared only by the Zone create form and its configuration editor. No names are synthesized. */
export function ZoneNameFields({
  labels,
  primaryLanguage,
  locale,
  disabled,
  errors,
  descriptions,
  onChange,
}: {
  labels: ZoneConfiguration['labels'];
  primaryLanguage?: ZoneLanguage | undefined;
  locale: string;
  disabled: boolean;
  errors?: string[] | undefined;
  /** Optional editor-only descriptions. Create retains its pointer/error contract. */
  descriptions?: Readonly<Record<string, string>> | undefined;
  onChange: (names: Names) => void;
}) {
  const options = { locale: locale as never };
  const primary = zonePrimaryLanguage({ labels, ...(primaryLanguage ? { primaryLanguage } : {}) }) ?? 'en';
  const display = new Intl.DisplayNames([locale], { type: 'language' });
  const languageName = (language: string) => display.of(language) ?? language;
  const change = (next: ZoneConfiguration['labels'], language = primary) =>
    onChange({ labels: next, primaryLanguage: language });
  const invalid = (language: string) => errors?.includes(`/configuration/labels/${language}`) ?? false;
  const translations = useRef<HTMLDetailsElement>(null);
  const translated = UI_LOCALES.filter((language) => language !== primary && Object.hasOwn(labels, language));
  const translationErrors = UI_LOCALES.filter((language) => language !== primary && invalid(language)).join(',');
  useEffect(() => {
    // An invalid translation must be reachable even when its optional section was closed.
    if (translationErrors && translations.current) translations.current.open = true;
  }, [translationErrors, errors]);
  const describedBy = (language: string) =>
    [
      'zone-name-help',
      invalid(language) ? `zone-label-${language}-error` : '',
      descriptions?.[`zone-label-${language}`],
    ]
      .filter(Boolean)
      .join(' ');
  const error = (language: string) =>
    invalid(language) ? (
      <FieldDescription id={`zone-label-${language}-error`} className="text-destructive">
        {m.zone_name_invalid({ language: languageName(language) }, options)}
      </FieldDescription>
    ) : null;
  const fields = (
    <fieldset disabled={disabled} className="@container/zone-names min-w-0 space-y-4">
      <legend id="zone-names-heading" className="mb-3 text-lg font-semibold">
        {m.zones_create_names({}, options)}
      </legend>
      <p id="zone-name-help" className="text-sm text-muted-foreground">
        {m.zones_create_names_help({}, options)}
      </p>
      {!primaryLanguage ? <p className="text-sm text-muted-foreground">{m.zone_name_legacy({}, options)}</p> : null}
      {descriptions && <p className="text-sm text-muted-foreground">{m.zone_name_fallback({}, options)}</p>}
      <div className="grid min-w-0 items-start gap-4 @min-[21rem]/zone-names:grid-cols-[minmax(9.75rem,1fr)_minmax(0,2fr)]">
        <Field data-invalid={!!descriptions?.['zone-primary-language']}>
          <FieldLabel htmlFor="zone-primary-language">{m.zone_name_language({}, options)}</FieldLabel>
          <SharedSelect.Select
            value={primary}
            items={UI_LOCALES.map((language) => ({ value: language, label: languageName(language) }))}
            onValueChange={(value) => {
              if (value === null) return;
              const language = value as ZoneLanguage;
              change({ ...labels }, language);
            }}
          >
            <SharedSelect.SelectTrigger
              id="zone-primary-language"
              aria-invalid={!!descriptions?.['zone-primary-language']}
              aria-describedby={['zone-name-help', descriptions?.['zone-primary-language']].filter(Boolean).join(' ')}
              className="w-full"
            >
              <SharedSelect.SelectValue />
            </SharedSelect.SelectTrigger>
            <SharedSelect.SelectContent>
              <SharedSelect.SelectGroup>
                {UI_LOCALES.map((language) => (
                  <SharedSelect.SelectItem key={language} value={language}>
                    {languageName(language)}
                  </SharedSelect.SelectItem>
                ))}
              </SharedSelect.SelectGroup>
            </SharedSelect.SelectContent>
          </SharedSelect.Select>
        </Field>
        <Field data-invalid={invalid(primary)}>
          <FieldLabel htmlFor={`zone-label-${primary}`}>{m.zone_name_primary({}, options)}</FieldLabel>
          <Input
            id={`zone-label-${primary}`}
            className="text-base sm:text-sm"
            lang={primary}
            value={labels[primary] ?? ''}
            required
            aria-invalid={invalid(primary)}
            aria-describedby={describedBy(primary)}
            onChange={(event) => change({ ...labels, [primary]: event.target.value })}
          />
          {error(primary)}
        </Field>
      </div>
      <details ref={translations} className="min-w-0 space-y-4 border-t border-border pt-4">
        <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center break-words font-medium focus-visible:outline-2 focus-visible:outline-ring">
          {descriptions ? m.zone_editor_name_translations({}, options) : m.zone_name_translations({}, options)}
          {descriptions && translated.length > 0 && (
            <span className="ms-2 text-sm font-normal text-muted-foreground">
              {translated.length === 1
                ? languageName(translated[0]!)
                : new Intl.NumberFormat(locale).format(translated.length)}
            </span>
          )}
        </NativeDisclosureSummary>
        {!descriptions && <p className="text-sm text-muted-foreground">{m.zone_name_fallback({}, options)}</p>}
        {translated.map((language) => (
          <Field key={language} data-invalid={invalid(language)}>
            <FieldLabel htmlFor={`zone-label-${language}`}>{languageName(language)}</FieldLabel>
            <Input
              id={`zone-label-${language}`}
              className="text-base sm:text-sm"
              lang={language}
              value={labels[language] ?? ''}
              aria-invalid={invalid(language)}
              required
              aria-describedby={describedBy(language)}
              onChange={(event) => change({ ...labels, [language]: event.target.value })}
            />
            {error(language)}
            <Button
              type="button"
              variant="outline"
              className="ui-control text-start"
              onClick={() => {
                const next = { ...labels };
                delete next[language];
                change(next);
              }}
            >
              {m.zone_name_remove({ language: languageName(language) }, options)}
            </Button>
          </Field>
        ))}
        <Field>
          <FieldLabel htmlFor="zone-add-translation">{m.zone_name_add({}, options)}</FieldLabel>
          <SharedSelect.Select
            value={null}
            items={[
              { value: null, label: m.zone_name_choose({}, options) },
              ...UI_LOCALES.filter((language) => language !== primary && !Object.hasOwn(labels, language)).map(
                (language) => ({ value: language, label: languageName(language) }),
              ),
            ]}
            onValueChange={(value) => {
              if (value === null) return;
              const language = value as ZoneLanguage;
              change({ ...labels, [language]: '' });
            }}
          >
            <SharedSelect.SelectTrigger id="zone-add-translation" className="w-full">
              <SharedSelect.SelectValue />
            </SharedSelect.SelectTrigger>
            <SharedSelect.SelectContent>
              <SharedSelect.SelectGroup>
                <SharedSelect.SelectItem value={null}>{m.zone_name_choose({}, options)}</SharedSelect.SelectItem>
                {UI_LOCALES.filter((language) => language !== primary && !Object.hasOwn(labels, language)).map(
                  (language) => (
                    <SharedSelect.SelectItem key={language} value={language}>
                      {languageName(language)}
                    </SharedSelect.SelectItem>
                  ),
                )}
              </SharedSelect.SelectGroup>
            </SharedSelect.SelectContent>
          </SharedSelect.Select>
        </Field>
      </details>
    </fieldset>
  );
  return descriptions ? (
    <section
      id="zone-names"
      tabIndex={-1}
      data-correction-section=""
      aria-labelledby="zone-names-heading"
      aria-describedby={Object.entries(descriptions)
        .filter(([id]) => id === 'zone-names' || id === 'zone-primary-language' || id.startsWith('zone-label-'))
        .map(([, value]) => value)
        .join(' ')}
      className="min-w-0 scroll-mt-24"
    >
      {fields}
    </section>
  ) : (
    fields
  );
}
