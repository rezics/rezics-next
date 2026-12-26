import { FormFields } from '@rezics/ui/form-layout';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { InputGroup, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import type { TermDraft } from './create-subject';
import type { TermField } from './subject-terms';

export function CatalogueNameLookup({ locale, name }: { locale: string; name: string }) {
  const o = { locale: locale as never };
  const query = name.trim();
  return (
    <a
      className="ui-touch-target inline-flex max-w-full items-center gap-1 text-primary underline underline-offset-4"
      href={`/${locale}/search${query ? `?q=${encodeURIComponent(query)}` : ''}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${m.catalogue_create_search({}, o)} · ${m.guide_new_tab({}, o)}`}
    >
      {m.catalogue_create_search({}, o)}
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
    </a>
  );
}

/** The menu offers familiar languages. The tag remains editable for any catalogue language. */
export function CatalogueLanguageInput({
  locale,
  value,
  onChange,
  disabled,
  bounded,
  optional,
  ...props
}: {
  locale: string;
  value: string;
  onChange: (tag: string) => void;
  id: string;
  disabled?: boolean;
  optional?: boolean;
  bounded?: boolean;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}) {
  const o = { locale: locale as never };
  const input = useRef<HTMLInputElement>(null);
  const name = languageName(value, locale);
  const choose = m.condition_languages_choose({}, o);
  return (
    <InputGroup className="min-w-0 pe-0.5 max-md:h-11 pointer-coarse:h-11">
      <InputGroupInput
        {...props}
        ref={input}
        disabled={disabled}
        value={value}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={bounded ? 64 : undefined}
        required={bounded}
        dir="ltr"
        className="w-0 min-w-16 basis-0 text-base max-md:h-11 pointer-coarse:h-11 sm:text-sm"
        aria-required={!optional || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="flex min-w-0 max-w-[65%] [&>span]:min-w-0">
        <Menu
          title={choose}
          backLabel={m.contribute_back({}, o)}
          trigger={
            <Button
              type="button"
              disabled={disabled}
              variant="ghost"
              size="sm"
              className="ui-control max-w-full gap-1 px-2 text-muted-foreground"
              aria-label={name ? `${choose} · ${name}` : choose}
            >
              <span className="truncate">{name ?? choose}</span>
              <ChevronDown aria-hidden className="size-4" />
            </Button>
          }
          entries={[
            {
              type: 'radio',
              label: choose,
              value,
              options: locales.map((tag) => ({ value: tag, label: `${languageName(tag, locale) ?? tag} · ${tag}` })),
              onValueChange: (tag) => {
                const control = input.current;
                if (control?.isConnected && !control.matches(':disabled') && tag !== value) onChange(tag);
              },
            },
          ]}
        />
      </div>
    </InputGroup>
  );
}

// A Summary wraps visually, but pressing Enter must leave a reviewed sentence unchanged.
function keepSentence(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
}

function sentence(value: string) {
  return value.replace(/[\r\n]+/g, ' ');
}

type Key = keyof TermDraft;
type Feedback = {
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
  error?: ReactNode;
};

/** Keep each draft owner's field IDs, errors and destination for corrections. */
export function CatalogueNameFields({
  locale,
  term,
  control,
  onChange,
  feedback,
  nameLabel,
  lookup,
  additional,
  bounded = false,
}: {
  locale: string;
  term: TermDraft;
  control: (field: Key) => string;
  onChange: (field: Key, value: string) => void;
  feedback: (id: string, field: Key) => Feedback;
  nameLabel?: string;
  lookup?: ReactNode;
  additional?: boolean;
  bounded?: boolean;
}) {
  const o = { locale: locale as never };
  const labels = {
    label: nameLabel ?? m.catalogue_create_label({}, o),
    language: m.catalogue_create_language({}, o),
    description: m.catalogue_create_description({}, o),
    aliases: m.catalogue_create_aliases({}, o),
  };
  const lang = /^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(term.language) ? term.language : undefined;
  const order: Key[] = additional
    ? ['language', 'label', 'description', 'aliases']
    : ['label', 'language', 'description', 'aliases'];
  const fields = order.map((field) => {
    const id = control(field);
    const state = feedback(id, field);
    const help =
      field === 'language'
        ? m.catalogue_create_language_help({}, o)
        : field === 'aliases'
          ? m.catalogue_create_aliases_help({}, o)
          : field === 'description'
            ? m.catalogue_create_description_help({}, o)
            : lookup;
    const described =
      [help && `${id}-help`, state['aria-describedby'], state.error && `${id}-error`].filter(Boolean).join(' ') ||
      undefined;
    const props = {
      id,
      value: term[field],
      'aria-invalid': state['aria-invalid'] || !!state.error || undefined,
      'aria-describedby': described,
    };
    return (
      <Field key={field} className="min-w-0 gap-2" data-invalid={props['aria-invalid']}>
        <FieldLabel className="min-w-0 max-w-full flex-wrap whitespace-normal [overflow-wrap:anywhere]" htmlFor={id}>
          {labels[field]}
        </FieldLabel>
        {field === 'language' ? (
          <CatalogueLanguageInput
            {...props}
            bounded={bounded}
            locale={locale}
            onChange={(tag) => onChange(field, tag)}
          />
        ) : field !== 'label' ? (
          <Textarea
            {...props}
            className="min-h-16 text-base sm:text-sm"
            maxLength={bounded && field === 'description' ? 250 : undefined}
            rows={2}
            lang={lang}
            dir="auto"
            onKeyDown={field === 'description' ? keepSentence : undefined}
            onChange={(e) => onChange(field, field === 'description' ? sentence(e.target.value) : e.target.value)}
          />
        ) : (
          <Input
            {...props}
            maxLength={bounded ? 250 : undefined}
            required={bounded}
            className="min-w-0 text-base max-md:h-11 pointer-coarse:h-11 sm:text-sm"
            lang={lang}
            dir="auto"
            aria-required
            onChange={(e) => onChange(field, e.target.value)}
          />
        )}
        {help && (
          <FieldDescription id={`${id}-help`} className={field === 'language' ? 'sr-only' : 'empty:hidden'}>
            {help}
          </FieldDescription>
        )}
        {state.error && <FieldError id={`${id}-error`}>{state.error}</FieldError>}
      </Field>
    );
  });
  return <FormFields className="sm:gap-x-5">{fields}</FormFields>;
}

/** Editing an existing term and resolving a conflict use the same controls and limits. */
export function TermReplacement({
  id,
  field,
  language,
  locale,
  value,
  invalid,
  errorId,
  onChange,
}: {
  id: string;
  field: TermField;
  language: string;
  locale: string;
  value: string;
  invalid: boolean;
  errorId: string | undefined;
  onChange: (value: string) => void;
}) {
  const options = { locale: locale as never };
  const helpId = `${id}-help`;
  const props = {
    id,
    lang: language,
    dir: 'auto',
    value,
    maxLength: field === 'aliases' ? undefined : 250,
    'aria-invalid': invalid,
    'aria-describedby': [field !== 'labels' && helpId, errorId].filter(Boolean).join(' ') || undefined,
  };
  if (field === 'labels')
    return <Input {...props} className="min-w-0 scroll-mt-40" onChange={(event) => onChange(event.target.value)} />;
  return (
    <>
      <Textarea
        {...props}
        className="max-h-[min(50dvh,24rem)] min-w-0 scroll-mt-40 overflow-y-auto [overflow-wrap:anywhere] focus:outline-2 focus:outline-offset-2 focus:outline-ring"
        rows={field === 'aliases' ? 3 : 2}
        onKeyDown={field === 'descriptions' ? keepSentence : undefined}
        onChange={(event) => onChange(field === 'descriptions' ? sentence(event.target.value) : event.target.value)}
      />
      <FieldDescription id={helpId}>
        {field === 'aliases'
          ? m.catalogue_terms_alias_limits({}, options)
          : m.catalogue_create_description_help({}, options)}
      </FieldDescription>
    </>
  );
}
