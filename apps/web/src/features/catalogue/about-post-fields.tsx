import { useId } from 'react';
import { aboutPostPath } from '@rezics/definitions/about-post';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { changeIntroductionLink, introductionFields } from './about-post-draft';
import type { StatementInput } from './statement-editor-contract';
import { controlId, type ScalarFeedback } from './statement-validation-presentation';

export function AboutPostFields({
  draft,
  locale,
  feedback,
  change,
}: {
  draft: StatementInput;
  locale: string;
  feedback?: ScalarFeedback | undefined;
  change: (next: StatementInput) => void;
}) {
  const local = useId();
  const o = { locale: locale as never };
  const { text, language } = introductionFields(draft);
  const target = aboutPostPath(text);
  const id = (key: string) => controlId(feedback?.id ?? local, feedback?.address ?? 'scalar', key);
  const control = (key: string) => {
    const errors = feedback?.errors.filter((error) => error.target === id(key)) ?? [];
    return {
      id: id(key),
      'aria-invalid': errors.length ? (true as const) : undefined,
      'aria-describedby': [id(key + '-hint'), ...errors.map((error) => error.id)].join(' '),
    };
  };
  const updateLanguage = (language: string) =>
    change({ ...draft, value: { type: 'value', content: { text, language } } });
  return (
    <div className="min-w-0 space-y-3">
      <Field>
        <FieldLabel htmlFor={id('text')}>{m.subject_about_link({}, o)}</FieldLabel>
        <Input
          {...control('text')}
          dir="ltr"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229)
              event.preventDefault();
          }}
          onChange={(event) => change(changeIntroductionLink(draft, event.target.value, window.location.origin, locale))}
        />
        <FieldDescription id={id('text-hint')}>
          {text && !target ? m.subject_about_invalid({}, o) : m.subject_about_copy({}, o)}
        </FieldDescription>
        {target && (
          <a
            className="ui-control text-sm text-primary underline"
            href={exactRevisionHref(target, locale)}
            target="_blank"
            rel="noopener"
          >
            {m.edition_publication_open_revision({}, o)}
          </a>
        )}
      </Field>
      <Field>
        <FieldLabel htmlFor={id('language')}>{m.authored_language({}, o)}</FieldLabel>
        <Input
          {...control('language')}
          dir="ltr"
          list={id('languages')}
          autoComplete="off"
          spellCheck={false}
          value={language}
          onChange={(event) => updateLanguage(event.target.value)}
          onBlur={() => {
            const canonical = canonicalLanguageKey(language.trim());
            if (canonical && canonical !== language) updateLanguage(canonical);
          }}
        />
        <datalist id={id('languages')}>
          {locales.map((code) => <option key={code} value={code} label={languageName(code, locale) ?? code} />)}
        </datalist>
        <FieldDescription id={id('language-hint')}>{m.authored_language_hint({}, o)}</FieldDescription>
      </Field>
    </div>
  );
}
