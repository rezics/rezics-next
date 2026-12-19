import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { saveLink } from '../library/save-link';
import { m } from '../paraglide/messages.js';
import { getLocale, isLocale, locales, type Locale } from '../paraglide/runtime.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';

export const Route = createFileRoute('/save')({
  head: ({ match }) =>
    pageHead(
      { title: m.save_to_rezics_title(), description: m.save_to_rezics_guide() },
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
        <PageHeading id="save-guide">{m.save_to_rezics_title()}</PageHeading>
        <p>{m.save_to_rezics_guide()}</p>
        <p className="text-sm text-muted-foreground">{m.save_to_rezics_privacy()}</p>
        <a
          className="text-sm underline underline-offset-4"
          href={`/${getLocale()}/search`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.header_search_global()}
        </a>
      </header>
      <div className="grid min-w-0 items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
        <Field>
          <FieldLabel htmlFor="save-subject">{m.save_to_rezics_input()}</FieldLabel>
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
          <FieldLabel htmlFor="save-language">{m.shell_language()}</FieldLabel>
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
                {locale} · {m.save_to_rezics_title({}, { locale })}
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
      <p className="text-sm">{m.save_to_rezics_embed()}</p>
      <a
        href={link.href}
        lang={language}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ className: 'ui-control w-fit max-w-full' })}
      >
        {link.label}
      </a>
      <div className="flex flex-wrap items-center gap-3">
        <FieldLabel htmlFor="save-embed">HTML</FieldLabel>
        <Button className="ui-control-sm" variant="outline" disabled={status === 'copying'} onClick={() => void copy()}>
          {status === 'copying' ? m.wide_document_code_copying() : m.wide_document_code_copy()}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {status === 'copied' && m.wide_document_code_copied()}
          {status === 'failed' && m.wide_document_code_copy_failed()}
        </span>
      </div>
      <Textarea
        id="save-embed"
        dir="ltr"
        className="min-h-32 font-mono text-sm wrap-anywhere"
        readOnly
        value={link.html}
        onFocus={(event) => event.currentTarget.select()}
      />
    </div>
  );
}
