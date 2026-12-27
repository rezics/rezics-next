import { UI_LOCALES, type CompositionDocument, type ZoneLanguage } from '@rezics/composition';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { editPageText, simplePageFields } from './simple-page';
import { m } from '../../../paraglide/messages.js';

export function writingLanguages(locale: string) {
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  return UI_LOCALES.map((value) => ({ value, label: names.of(value) ?? value }));
}

/** Never display a fallback language as the editable value for a missing translation. */
export function SimplePageFields({
  document,
  disabled,
  locale,
  language,
  onLanguage,
  onChange,
}: {
  document: CompositionDocument;
  disabled: boolean;
  locale: string;
  language: ZoneLanguage | undefined;
  onLanguage: (language: ZoneLanguage) => void;
  onChange: (next: CompositionDocument) => void;
}) {
  const fields = simplePageFields(document);
  if (!fields || (!language && !fields.plain && document.content.length)) return null;
  const { heading, body, languages } = fields;
  const choices = language ? writingLanguages(locale) : [];
  function update(type: 'Heading' | 'Text', text: string) {
    // Clearing the current translation must not switch to another language mid-edit.
    if (language) onLanguage(language);
    onChange(editPageText(document, type, text, language));
  }
  function value(text: unknown) {
    if (typeof text === 'string') return text;
    if (!language || !text) return '';
    return (text as Record<string, string>)[language] ?? '';
  }
  return (
    <>
      {language && (
        <div className="space-y-1">
          <ChoiceField
            id="zone-writing-language"
            label={m.zones_guide_language()}
            items={choices}
            disabled={disabled}
            value={language}
            onValueChange={onLanguage}
          />
          {languages.some((key) => key !== language) && (
            <p className="text-sm text-muted-foreground">
              {m.zones_guide_written({
                languages: new Intl.ListFormat(locale).format(
                  choices.filter(({ value }) => languages.includes(value)).map(({ label }) => label),
                ),
              })}
            </p>
          )}
        </div>
      )}
      <Field>
        <FieldLabel htmlFor="zone-page-title">{m.zone_editor_page_title()}</FieldLabel>
        <Input
          id="zone-page-title"
          dir="auto"
          lang={language}
          maxLength={200}
          value={value(heading?.props.text)}
          disabled={disabled}
          onChange={(event) => update('Heading', event.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="zone-page-text">{m.zone_editor_page_text()}</FieldLabel>
        <Textarea
          id="zone-page-text"
          dir="auto"
          lang={language}
          className="min-h-28"
          maxLength={2000}
          value={value(body?.props.text)}
          disabled={disabled}
          onChange={(event) => update('Text', event.target.value)}
        />
      </Field>
    </>
  );
}
