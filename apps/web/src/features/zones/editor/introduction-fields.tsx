import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  MAX_ZONE_INTRODUCTION_LENGTH,
  UI_LOCALES,
  type ZoneConfiguration,
  type ZoneLanguage,
} from '@rezics/composition';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../../paraglide/messages.js';

export function ZoneIntroductionFields({
  introductions,
  locale,
  primaryLanguage,
  disabled,
  descriptions,
  onChange,
}: {
  introductions: ZoneConfiguration['introductions'];
  locale: ZoneLanguage;
  primaryLanguage: ZoneLanguage;
  disabled: boolean;
  descriptions: Readonly<Record<string, string>>;
  onChange: (language: ZoneLanguage, value: string) => void;
}) {
  const options = { locale };
  const display = new Intl.DisplayNames([locale], { type: 'language' });
  const translated = UI_LOCALES.filter((language) => language !== primaryLanguage && introductions?.[language]?.trim());
  const field = (language: ZoneLanguage) => {
    const id = `zone-introduction-${language}`;
    const invalid = Boolean(descriptions[id]);
    return (
      <Field key={language} data-invalid={invalid}>
        <FieldLabel htmlFor={id}>{display.of(language) ?? language}</FieldLabel>
        <Textarea
          id={id}
          dir="auto"
          lang={language}
          rows={2}
          value={introductions?.[language] ?? ''}
          aria-invalid={invalid}
          aria-describedby={['zone-introductions-help', descriptions[id]].filter(Boolean).join(' ')}
          onChange={(event) => onChange(language, event.target.value)}
        />
      </Field>
    );
  };
  return (
    <section
      id="zone-introductions"
      tabIndex={-1}
      data-correction-section=""
      aria-labelledby="zone-introductions-heading"
      aria-describedby={descriptions['zone-introductions']}
      className="min-w-0"
    >
      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4">
        <legend id="zone-introductions-heading" className="mb-3 text-lg font-semibold">
          {m.zone_editor_introductions({}, options)}
        </legend>
        <p id="zone-introductions-help" className="text-sm text-muted-foreground">
          {m.zone_editor_introductions_help({ limit: MAX_ZONE_INTRODUCTION_LENGTH }, options)}
        </p>
        {field(primaryLanguage)}
        <details>
          <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
            {m.zone_editor_introduction_translations({}, options)}
            {translated.length > 0 && (
              <span className="ms-2 text-sm font-normal text-muted-foreground">
                {translated.length === 1
                  ? display.of(translated[0]!)
                  : new Intl.NumberFormat(locale).format(translated.length)}
              </span>
            )}
          </NativeDisclosureSummary>
          <div className="mt-4 grid gap-4">
            {UI_LOCALES.filter((language) => language !== primaryLanguage).map(field)}
          </div>
        </details>
      </fieldset>
    </section>
  );
}
