import { Reader, useReader, type ContentSlotProps } from '@rezics/narrata/react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { hostedBookHref } from '../books/reader/address';
import { DocumentBody } from '../document-body';
import type { Locale } from '../paraglide/runtime';
import { useSession } from '../session/query';
import type { NarrataLanguage } from './book';
import { narrataReaderClient, openNarrataReader, type NarrataReaderClient } from './reader-client';
import { narrataReaderCopy, type NarrataReaderCopy } from './reader-copy';

const RevealedRoute = lazy(() => import('./revealed-route'));
const FullGraph = lazy(() => import('./full-graph'));
type OpenedReader = Awaited<ReturnType<typeof openNarrataReader>>;
type ReaderScope = { catalogueId: string; release: string; locale: Locale; subject: string; csrfToken: string };

export default function NarrataPlay({
  catalogueId,
  release,
  locale,
}: Pick<ReaderScope, 'catalogueId' | 'release' | 'locale'>) {
  const session = useSession();
  const copy = useMemo(() => narrataReaderCopy(locale), [locale]);
  return (
    <main className="mx-auto grid min-w-0 max-w-5xl gap-6 px-4 py-8" lang={locale}>
      <a
        className={buttonVariants({ className: 'w-fit', variant: 'outline' })}
        href={hostedBookHref(catalogueId, locale, { release, view: 'contents' })}
      >
        {copy.contents}
      </a>
      {session.state === 'signed-in' && session.subject && session.csrfToken ? (
        <CurrentNarrataReader
          key={JSON.stringify([session.subject, session.csrfToken, catalogueId, release, locale])}
          scope={{ catalogueId, release, locale, subject: session.subject, csrfToken: session.csrfToken }}
          copy={copy}
        />
      ) : (
        <p role="status">{session.state === 'unknown' ? copy.messages.loading : copy.unavailable}</p>
      )}
    </main>
  );
}

function CurrentNarrataReader({ scope, copy }: { scope: ReaderScope; copy: NarrataReaderCopy }) {
  const { catalogueId, release, locale, subject, csrfToken } = scope;
  const initialLanguage = locale.startsWith('zh-') ? 'zh-Hans' : 'en';
  const [language, setLanguage] = useState<NarrataLanguage>(initialLanguage);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ api: NarrataReaderClient; reader: OpenedReader }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const lifetime = new AbortController();
    const api = narrataReaderClient(catalogueId, release, locale, { subject, csrfToken }, lifetime.signal);
    let current: OpenedReader | undefined;
    setLoaded(undefined);
    setFailed(false);
    void openNarrataReader(api, initialLanguage).then(
      (reader) => {
        if (lifetime.signal.aborted) {
          void reader.close().catch(() => {});
          return;
        }
        current = reader;
        setLoaded({ api, reader });
      },
      () => {
        if (!lifetime.signal.aborted) setFailed(true);
      },
    );
    return () => {
      lifetime.abort();
      if (current) void current.close().catch(() => {});
    };
  }, [catalogueId, release, locale, subject, csrfToken, attempt, initialLanguage]);

  if (failed)
    return (
      <div className="grid justify-items-start gap-3" role="alert">
        <p>{copy.unavailable}</p>
        <Button type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
          {copy.messages.retry}
        </Button>
      </div>
    );
  if (!loaded) return <p role="status">{copy.messages.loading}</p>;
  return (
    <>
      <label className="flex w-fit flex-wrap items-center gap-2 text-sm font-medium">
        {copy.language}
        <select
          className="min-h-10 rounded-md border bg-background px-2"
          value={language}
          onChange={(event) => setLanguage(event.target.value === 'zh-Hans' ? 'zh-Hans' : 'en')}
        >
          <option value="en">English</option>
          <option value="zh-Hans">简体中文</option>
        </select>
      </label>
      <NarrataStory key={attempt} {...loaded} language={language} copy={copy} />
    </>
  );
}

const readerButton = buttonVariants({ variant: 'outline', className: 'min-h-11 whitespace-normal' });
const readerClasses = {
  reader: 'grid min-w-0 gap-6',
  heading: 'font-serif text-2xl font-semibold',
  productTitle: 'mb-1 font-sans text-sm text-muted-foreground',
  prose: 'grid min-w-0 gap-4 text-lg leading-relaxed',
  subtitle: 'font-serif text-xl font-semibold',
  choices: 'grid min-w-0 gap-2',
  choice: readerButton,
  choiceCheck: 'flex justify-start',
  reason: 'text-sm text-muted-foreground',
  submit: buttonVariants(),
  footer: 'mt-6 flex flex-wrap items-center gap-3',
  previous: readerButton,
  next: readerButton,
  save: 'min-w-0 text-sm text-muted-foreground [&_button]:underline',
  error: 'text-sm text-destructive [&_button]:underline',
};

function NarrataStory({
  reader,
  api,
  language,
  copy,
}: {
  reader: OpenedReader;
  api: NarrataReaderClient;
  language: NarrataLanguage;
  copy: NarrataReaderCopy;
}) {
  const { controller, native } = reader;
  const snapshot = useReader(controller);
  const view = snapshot.screen?.book.view;
  const [selectedMap, setSelectedMap] = useState<'route' | 'full'>();
  const mapReady = view && snapshot.phase === 'ready' && snapshot.save.status === 'saved';
  useEffect(() => {
    void controller.setContext({ languages: [language] });
  }, [controller, language]);

  const slots = useMemo(() => {
    function text({ resolution }: ContentSlotProps) {
      return resolution.status === 'ok' && 'text' in resolution.payload
        ? resolution.payload.text
        : copy.messages.unavailable;
    }
    return {
      body(props: ContentSlotProps) {
        const body = native.lookup(props.item, props.context, props.resolution);
        if (!body) return text(props);
        return (
          <DocumentBody
            locale={language}
            visitKey={props.presentation ? JSON.stringify(props.presentation) : body.revision}
            document={{
              version: 'rezics-document-v1',
              profile: 'blocks',
              doc: { type: 'doc', content: body.blocks.map(({ value }) => value) },
            }}
          />
        );
      },
      option: text,
      reference: text,
    };
  }, [copy, language, native]);
  return (
    <>
      <div className="mx-auto w-full max-w-3xl">
        <Reader
          controller={controller}
          slots={slots}
          messages={copy.messages}
          classes={readerClasses}
          showPath={false}
          showState={false}
          disabled={snapshot.save.status === 'saving'}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!mapReady}
          aria-pressed={selectedMap === 'route'}
          onClick={() => setSelectedMap((current) => (current === 'route' ? undefined : 'route'))}
        >
          {copy.route}
        </Button>
        {reader.opened.fullGraph ? (
          <Button
            type="button"
            variant="outline"
            disabled={!view}
            aria-pressed={selectedMap === 'full'}
            onClick={() => setSelectedMap((current) => (current === 'full' ? undefined : 'full'))}
          >
            {copy.full}
          </Button>
        ) : null}
      </div>
      <Suspense fallback={<p role="status">{copy.loadingMap}</p>}>
        {selectedMap === 'route' && mapReady && view ? (
          <RevealedRoute
            key={JSON.stringify([view.execution, view.artifact_id, view.cursor, language])}
            api={api}
            artifact={view.artifact_id}
            cursor={view.cursor}
            currentNode={view.frames.at(-1)?.node}
            language={language}
            copy={copy}
          />
        ) : null}
        {selectedMap === 'full' && view ? (
          <FullGraph
            key={JSON.stringify([view.artifact_id, language])}
            api={api}
            artifact={view.artifact_id}
            language={language}
            copy={copy}
            {...(snapshot.screen ? { analysis: snapshot.screen.book.graphs } : {})}
          />
        ) : null}
      </Suspense>
    </>
  );
}
