import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { CodeXml, ExternalLinkIcon, LinkIcon, SearchIcon } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { publicSubjectId, saveLink } from '../library/save-link';
import { SaveLinkIdentity } from '../library/save-link-identity';
import { readSaveTarget } from '../library/save-link-target';
import { m } from '../paraglide/messages.js';
import { getLocale, locales, type Locale } from '../paraglide/runtime.js';
import { useSearchComposer } from '../search/header-search/filter-region';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { lookupEntries, subjectSearchHref } from '../search/header-search/subject-lookup';
import type { HeaderSearchPreset } from '../search/header-search/types';
import { ResourceIdentifier } from '../resource-identifier';
import { localizedLabel } from '../search/results';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';
import { addressOrId } from '../subject/pasted-reference';
import { languageName } from '../subject/language';

export const Route = createFileRoute('/save')({
  head: ({ match }) =>
    pageHead(
      { title: m.save_to_rezics_create(), description: m.save_to_rezics_guide() },
      pageHeadContext(match.pathname),
    ),
  component: SaveLinkGuide,
});

function SaveLinkGuide() {
  const router = useRouter();
  const composer = useSearchComposer();
  const locale = getLocale();
  const origin = pageHeadContext('/save').origin;
  const [language, setLanguage] = useState<Locale>(locale);
  const [{ id: candidate, label }, setSelection] = useState<{ id?: string; label: string }>({ label: '' });
  const [input, setInput] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const [invalid, setInvalid] = useState(false);
  const [addressVisit, setAddressVisit] = useState(0);
  const checkDestination = useCallback(
    (text: string) => {
      const id = publicSubjectId(text, origin);
      setInvalid(!id);
      if (id) setSelection({ label: '', id });
      else field.current?.focus();
    },
    [origin],
  );
  const preset = useMemo<HeaderSearchPreset>(
    () => ({
      list: {
        label: m.wikidesk_find({}, { locale }),
        scopeLabel: m.save_to_rezics_scope({}, { locale }),
        placeholder: m.wikidesk_placeholder({}, { locale }),
        query: label,
        draftKey: String(addressVisit),
        subjects: {
          load: lookupEntries,
          localAction: (text) => (addressOrId(text) ? m.save_to_rezics_check({}, { locale }) : undefined),
          select(hit) {
            setInput('');
            setInvalid(false);
            const name = localizedLabel(hit.labels, locale).text;
            setSelection({ label: name, id: hit.id });
          },
        },
        onDraftChange(text, field) {
          // Closing the header can report the submitted address once before its draft resets.
          if (field)
            setSelection((current) =>
              current.id && current.label !== text && current.id !== publicSubjectId(text, origin)
                ? { label: current.label }
                : current,
            );
        },
        onSubmit(text) {
          if (!text.trim()) {
            setSelection((current) => (current.label ? { label: '' } : current));
            return;
          }
          if (addressOrId(text)) {
            setInput(text);
            setAddressVisit((visit) => visit + 1);
            setSelection({ label: '' });
            checkDestination(text);
            return;
          }
          const href = subjectSearchHref(locale, text);
          if (href) void router.navigate({ href });
        },
      },
    }),
    [addressVisit, checkDestination, label, locale, origin, router],
  );
  useRegisterHeaderSearchPreset(preset);
  const restoring = useRef(false);
  useLayoutEffect(() => {
    if (candidate) result.current?.focus();
    else if (restoring.current) {
      field.current?.focus();
      field.current?.select();
      restoring.current = false;
    }
  }, [candidate]);

  return (
    <section className="mx-auto grid w-full max-w-xl gap-5 py-6 sm:py-12" aria-labelledby="save-guide">
      <header className="space-y-2">
        <PageHeading id="save-guide">{m.save_to_rezics_create()}</PageHeading>
        {!candidate && <p className="text-muted-foreground">{m.save_to_rezics_guide()}</p>}
      </header>
      {!candidate && composer && (
        <Button type="button" className="ui-control justify-self-start" onClick={() => composer.current?.editQuery()}>
          <SearchIcon aria-hidden />
          {m.save_to_rezics_find()}
        </Button>
      )}
      {!candidate ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            checkDestination(input);
          }}
        >
          <Field>
            <FieldLabel htmlFor="save-subject">{m.save_to_rezics_input()}</FieldLabel>
            <div className="flex flex-wrap gap-2">
              <Input
                id="save-subject"
                ref={field}
                className="w-full min-w-0 sm:min-w-40 sm:flex-1"
                placeholder={m.save_to_rezics_paste()}
                autoComplete="off"
                spellCheck={false}
                value={input}
                maxLength={2048}
                onChange={(event) => {
                  setInput(event.currentTarget.value);
                  setInvalid(false);
                }}
                aria-invalid={invalid}
                aria-describedby={invalid ? 'save-error' : undefined}
              />
              <Button className="ui-control" type="submit" variant="outline">
                {m.save_to_rezics_check()}
              </Button>
            </div>
            {invalid && (
              <p id="save-error" role="alert" className="text-sm text-destructive">
                {m.save_to_rezics_invalid()}
              </p>
            )}
          </Field>
        </form>
      ) : null}
      {candidate && (
        <div ref={result} tabIndex={-1} className="min-w-0 outline-none">
          <Destination
            key={candidate}
            id={candidate}
            language={language}
            origin={origin}
            setLanguage={setLanguage}
            change={
              <Button
                variant="ghost"
                className="ui-control"
                onClick={() => {
                  restoring.current = true;
                  setSelection({ label: '' });
                }}
              >
                {m.save_to_rezics_change()}
              </Button>
            }
          />
        </div>
      )}
      {!candidate && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <LinkLanguage language={language} setLanguage={setLanguage} />
        </div>
      )}
    </section>
  );
}

type LanguageChoice = { language: Locale; setLanguage: (language: Locale) => void };

function LinkLanguage({ language, setLanguage }: LanguageChoice) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FieldLabel htmlFor="save-language">{m.save_to_rezics_language()}</FieldLabel>
      <ChoiceField<Locale>
        id="save-language"
        className="w-fit"
        value={language}
        onValueChange={setLanguage}
        items={locales.map((value) => ({ value, lang: value, label: languageName(value, value) ?? value }))}
      />
    </div>
  );
}

function Destination({
  id,
  language,
  origin,
  setLanguage,
  change,
}: LanguageChoice & { id: string; origin: string; change: ReactNode }) {
  const lookup = useQuery({
    queryKey: ['save-link', id, language],
    queryFn: ({ signal }) =>
      readWithin((request) => readSaveTarget({ data: { id, locale: language }, signal: request }), signal, 10000),
    retry: false,
    networkMode: 'always',
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const target = lookup.data;
  const link = target && saveLink(target.frame.id, origin, language);
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid min-w-0 gap-3" aria-live="polite">
        {lookup.isFetching || lookup.isPending ? (
          <p role="status">{m.save_to_rezics_checking()}</p>
        ) : lookup.isError ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert">{m.save_to_rezics_verify_failed()}</p>
            <Button variant="outline" className="ui-control" onClick={() => void lookup.refetch()}>
              {m.library_follow_retry()}
            </Button>
          </div>
        ) : !target || !link ? (
          <div className="space-y-1">
            <p role="alert">{m.save_to_rezics_missing()}</p>
            <ResourceIdentifier value={id} />
          </div>
        ) : (
          <>
            {target.frame.id !== id && <p role="status">{m.save_to_rezics_merged()}</p>}
            <SaveLinkIdentity {...target} locale={language} />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <LinkLanguage language={language} setLanguage={setLanguage} />
        {change}
      </div>
      {lookup.isSuccess && !lookup.isFetching && link && <SaveEmbed key={link.href} link={link} language={language} />}
    </div>
  );
}

function SaveEmbed({ link, language }: { link: NonNullable<ReturnType<typeof saveLink>>; language: Locale }) {
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const [kind, setKind] = useState<'html' | 'href'>('html');
  const preview = useRef<HTMLDetailsElement>(null);
  const url = useRef<HTMLTextAreaElement>(null);
  const html = useRef<HTMLTextAreaElement>(null);
  async function copy(value: 'html' | 'href') {
    if (status === 'copying') return;
    setStatus('copying');
    setKind(value);
    try {
      await navigator.clipboard.writeText(link[value]);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }
  useLayoutEffect(() => {
    if (status !== 'failed') return;
    if (kind === 'html' && preview.current) preview.current.open = true;
    const field = kind === 'html' ? html.current : url.current;
    field?.focus();
    field?.select();
    field?.scrollIntoView({ block: 'center' });
  }, [status, kind]);

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid gap-1">
        <a
          href={link.path}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-control inline-flex w-fit flex-wrap items-center gap-x-2 rounded-sm text-sm text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span lang={language} className="text-base font-semibold underline underline-offset-4">
            {link.label}
          </span>
          <span className="inline-flex items-center gap-1">
            {m.save_to_rezics_preview()} <ExternalLinkIcon aria-hidden className="size-4 shrink-0" />
          </span>
        </a>
        <p className="text-sm text-muted-foreground">{m.save_to_rezics_result()}</p>
      </div>
      <SaveOutput ref={url} label="URL" value={link.href} failed={kind === 'href' && status === 'failed'} />
      <div className="flex flex-wrap items-center gap-2">
        <Button className="ui-control" aria-disabled={status === 'copying'} onClick={() => void copy('href')}>
          <LinkIcon aria-hidden /> {m.book_share_copy()}
        </Button>
        <Button
          className="ui-control"
          variant="outline"
          aria-disabled={status === 'copying'}
          onClick={() => void copy('html')}
        >
          <CodeXml aria-hidden /> {m.save_to_rezics_copy()}
        </Button>
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {status === 'copied' && (kind === 'html' ? m.wide_document_code_copied() : m.book_share_copied())}
        </p>
      </div>
      <details ref={preview} className="min-w-0">
        <NativeDisclosureSummary className="ui-control cursor-pointer content-center text-sm font-medium">
          HTML
        </NativeDisclosureSummary>
        <SaveOutput ref={html} label="HTML" value={link.html} failed={kind === 'html' && status === 'failed'} />
      </details>
    </div>
  );
}

function SaveOutput({
  ref,
  label,
  value,
  failed,
}: {
  ref: Ref<HTMLTextAreaElement>;
  label: 'HTML' | 'URL';
  value: string;
  failed: boolean;
}) {
  return (
    <>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {m.save_to_rezics_copy_failed()}
        </p>
      )}
      <Textarea
        ref={ref}
        aria-label={label}
        spellCheck={false}
        dir="ltr"
        className="font-mono text-sm wrap-anywhere"
        readOnly
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => event.currentTarget.select()}
      />
    </>
  );
}
