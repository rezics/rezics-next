import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { createFileRoute } from '@tanstack/react-router';
import { ExternalLinkIcon } from 'lucide-react';
import { useState } from 'react';
import { saveLink } from '../library/save-link';
import { m } from '../paraglide/messages.js';
import { getLocale, isLocale, locales, type Locale } from '../paraglide/runtime.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { languageName } from '../subject/language';
import { PageHeading } from '../shell/page-heading';

export const Route = createFileRoute('/save')({
  head: ({ match }) =>
    pageHead(
      { title: m.save_to_rezics_create(), description: m.save_to_rezics_guide() },
      pageHeadContext(match.pathname),
    ),
  component: SaveLinkGuide,
});

function SaveLinkGuide() {
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<Locale>(getLocale());
  const [touched, setTouched] = useState(false);
  const link = saveLink(input, pageHeadContext('/save').origin, language);
  const invalid = touched && !!input.trim() && !link;
  return (
    <section className="mx-auto grid w-full max-w-2xl gap-6 py-6 sm:py-12" aria-labelledby="save-guide">
      <header className="space-y-3">
        <PageHeading id="save-guide">{m.save_to_rezics_create()}</PageHeading>
        <p>{m.save_to_rezics_guide()}</p>
      </header>
      <div className="grid min-w-0 items-start gap-4 sm:gap-x-8 sm:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
        <Field>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <FieldLabel htmlFor="save-subject">{m.save_to_rezics_input()}</FieldLabel>
            <a
              className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
              href={`/${getLocale()}/search`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.header_search_global()} <ExternalLinkIcon aria-hidden className="size-3.5" />
            </a>
          </div>
          <Input
            id="save-subject"
            autoComplete="off"
            spellCheck={false}
            value={input}
            maxLength={2048}
            onChange={(event) => setInput(event.currentTarget.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'save-error' : undefined}
          />
          {invalid && (
            <p id="save-error" role="alert" className="text-sm text-destructive">
              {m.save_to_rezics_invalid()}
            </p>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="save-language">{m.save_to_rezics_language()}</FieldLabel>
          <NativeSelect
            id="save-language"
            className="w-full"
            value={language}
            onChange={({ currentTarget }) => {
              if (isLocale(currentTarget.value)) setLanguage(currentTarget.value);
            }}
          >
            {locales.map((locale) => (
              <NativeSelectOption value={locale} key={locale} lang={locale}>
                {languageName(locale, locale) ?? locale}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>
      {link && <SaveEmbed key={link.href} link={link} language={language} />}
    </section>
  );
}

function SaveEmbed({ link, language }: { link: NonNullable<ReturnType<typeof saveLink>>; language: Locale }) {
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  async function copy() {
    if (status === 'copying') return;
    setStatus('copying');
    try {
      await navigator.clipboard.writeText(link.html);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }
  return (
    <div className="grid min-w-0 gap-4 border-t pt-5">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span lang={language} className="font-semibold">
            {link.label}
          </span>
          <a
            href={link.path}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-1 text-sm underline underline-offset-4"
          >
            {m.save_to_rezics_preview()} <ExternalLinkIcon aria-hidden className="size-4" />
          </a>
        </div>
        <p className="text-sm text-muted-foreground">{m.save_to_rezics_embed()}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <FieldLabel htmlFor="save-embed">HTML</FieldLabel>
        <Button
          className="ui-control"
          aria-disabled={status === 'copying'}
          aria-busy={status === 'copying'}
          onClick={() => void copy()}
        >
          {status === 'copying' ? m.wide_document_code_copying() : m.wide_document_code_copy()}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {status === 'copied' && m.wide_document_code_copied()}
          {status === 'failed' && m.wide_document_code_copy_failed()}
        </span>
      </div>
      <Textarea
        id="save-embed"
        spellCheck={false}
        dir="ltr"
        className="font-mono text-sm wrap-anywhere"
        readOnly
        value={link.html}
        onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => event.currentTarget.select()}
      />
    </div>
  );
}
