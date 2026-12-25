import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { FormFields } from '@rezics/ui/form-layout';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { InputGroup, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import type { TermDraft } from './create-subject';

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
  optionalLabel,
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
  optionalLabel?: string | undefined;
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
          : field === 'label'
            ? lookup
            : null;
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
        ) : field === 'aliases' ? (
          <Textarea
            {...props}
            className="min-h-11 text-base sm:text-sm"
            rows={2}
            lang={lang}
            dir="auto"
            onChange={(e) => onChange(field, e.target.value)}
          />
        ) : (
          <Input
            {...props}
            maxLength={bounded ? 250 : undefined}
            required={bounded && field === 'label'}
            className="min-w-0 text-base max-md:h-11 pointer-coarse:h-11 sm:text-sm"
            lang={lang}
            dir="auto"
            aria-required={field === 'label' || undefined}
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
  if (!optionalLabel) return <FormFields className="sm:gap-x-5">{fields}</FormFields>;
  return (
    <>
      <FormFields className="sm:gap-x-5">{fields.slice(0, 2)}</FormFields>
      <NativeDisclosure label={optionalLabel}>
        <FormFields className="sm:gap-x-5">{fields.slice(2)}</FormFields>
      </NativeDisclosure>
    </>
  );
}
