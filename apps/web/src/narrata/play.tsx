import { useReader } from '@rezics/narrata/react';
import { Button } from '@rezics/ui/shadcn/button';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { confirmedChoices } from './atlas-choices';
import { NarrataReaderView, ReadingMaps } from './reader-view';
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
  return session.state === 'signed-in' && session.subject && session.csrfToken ? (
    <CurrentNarrataReader
      key={JSON.stringify([session.subject, session.csrfToken, catalogueId, release, locale])}
      scope={{ catalogueId, release, locale, subject: session.subject, csrfToken: session.csrfToken }}
      copy={copy}
    />
  ) : (
    <p className="mx-auto w-full max-w-3xl" role="status">
      {session.state === 'unknown' ? copy.messages.loading : copy.unavailable}
    </p>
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
      <div className="mx-auto grid w-full max-w-3xl justify-items-start gap-3" role="alert">
        <p>{copy.unavailable}</p>
        <Button className="ui-control" type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
          {copy.messages.retry}
        </Button>
      </div>
    );
  if (!loaded)
    return (
      <p className="mx-auto w-full max-w-3xl" role="status">
        {copy.messages.loading}
      </p>
    );
  return (
    <NarrataStory key={attempt} {...loaded} language={language} onLanguage={setLanguage} locale={locale} copy={copy} />
  );
}

function NarrataStory({
  reader,
  api,
  language,
  onLanguage,
  locale,
  copy,
}: {
  reader: OpenedReader;
  api: NarrataReaderClient;
  language: NarrataLanguage;
  onLanguage: (language: NarrataLanguage) => void;
  locale: Locale;
  copy: NarrataReaderCopy;
}) {
  const { controller, native } = reader;
  const snapshot = useReader(controller);
  const view = snapshot.screen?.book.view;
  const mapReady = view && snapshot.phase === 'ready' && snapshot.save.status === 'saved';
  const artifact = view && mapReady && view.execution === reader.opened.execution ? view.artifact_id : undefined;
  const cursor = view?.cursor;
  const choices = useMemo(
    () => (artifact && cursor ? confirmedChoices(api, artifact, cursor, language) : undefined),
    [api, artifact, cursor, language],
  );
  return (
    <>
      <NarrataReaderView
        controller={controller}
        choices={choices}
        native={native}
        language={language}
        onLanguage={onLanguage}
        locale={locale}
        copy={copy}
        disabled={snapshot.save.status === 'saving'}
      />
      <ReadingMaps
        copy={copy}
        route={
          mapReady && view ? (
            <Suspense fallback={<p role="status">{copy.loadingMap}</p>}>
              <RevealedRoute
                key={JSON.stringify([view.execution, view.artifact_id, view.cursor, language])}
                api={api}
                artifact={view.artifact_id}
                cursor={view.cursor}
                currentNode={view.frames.at(-1)?.node}
                language={language}
                copy={copy}
              />
            </Suspense>
          ) : null
        }
        full={
          view && reader.hasFullGraph(view.artifact_id) ? (
            <Suspense fallback={<p role="status">{copy.loadingMap}</p>}>
              <FullGraph
                key={JSON.stringify([view.artifact_id, language])}
                api={api}
                artifact={view.artifact_id}
                language={language}
                copy={copy}
              />
            </Suspense>
          ) : null
        }
      />
    </>
  );
}
