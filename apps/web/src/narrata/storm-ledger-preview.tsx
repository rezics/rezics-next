import { useSuspenseQuery } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouter,
} from '@tanstack/react-router';
import {
  exactChapter,
  hostedBookAddressHref,
  hostedBookSearch,
  parseHostedBookSearch,
  pinnedBookSelection,
} from '../books/reader/address';
import { HostedBookReader } from '../books/reader/hosted-book-reader';
import { illustrativeBookIds as ids } from '../books/reader/illustrative-source';
import { parseSearch, stringifySearch } from '../router-search';
import { bindPreviewNavigation } from '../stories/support/preview-navigation';
import { type ReactElement, useEffect, useMemo, useState } from 'react';
import { narrataPlayHref, narrataPlayLabel } from './book';
import { GamebookContents } from './contents/tabs';
import { ContentsRoute } from './route-panel';
import { NarrataReaderView } from './reader-view';
import { PlaybackFrame } from './playback-frame';
import { parsePlaySearch } from './play-route';
import { playReadingLinks } from './reading-address';
import { getLocale, deLocalizeUrl, localizeUrl } from '../paraglide/runtime.js';
import { AppShell } from '../shell/app-shell';
import { sessionQuery } from '../session/query';
import { PatternStory } from '../stories/page';
import { openStormLedger, type Interruption, type PrepareChapter } from './storm-ledger-reader-fixture';
import { GamebookSession } from './session';

const { catalogue: catalogueId, release } = ids;
type Preview = {
  fromChapter?: boolean;
  interruption?: Interruption;
  fromContents?: boolean;
  prepare?: PrepareChapter;
  load?: typeof openStormLedger;
};
type PreviewVisit = { entry: string; reader: Awaited<ReturnType<typeof openStormLedger>> };

// Navigation creates a fresh controller as it does on the Website. Only the save transport survives.
function PreviewSession({
  reader,
  mode,
  children,
}: {
  reader: PreviewVisit['reader'];
  mode: 'contents' | 'play';
  children: (session: GamebookSession) => ReactElement;
}) {
  const [session, setSession] = useState<GamebookSession>();
  useEffect(() => {
    const next = new GamebookSession(reader.scope, reader.source, mode);
    setSession(next);
    void next.open();
    return () => next.dispose();
  }, [reader, mode]);
  return session ? children(session) : null;
}

export function StormLedgerPreview({
  fromChapter = false,
  interruption,
  fromContents = false,
  prepare,
  load = openStormLedger,
}: Preview) {
  const locale = getLocale();
  const [visit, setVisit] = useState<PreviewVisit>();
  useEffect(() => {
    let active = true;
    void load(locale, interruption, prepare).then((reader) => {
      if (!active) return;
      const source = fromChapter ? hostedBookSearch(reader.origin, reader.contents) : {};
      const entry = fromContents
        ? hostedBookAddressHref(reader.contents, locale)
        : narrataPlayHref(catalogueId, release, locale, source);
      setVisit({ entry, reader });
    });
    return () => {
      active = false;
    };
  }, [locale, fromChapter, interruption, fromContents, prepare, load]);
  const router = useMemo(() => {
    if (!visit) return;
    const { entry, reader } = visit;
    const root = createRootRoute({
      component: () => (
        <AppShell communities={null}>
          <Outlet />
        </AppShell>
      ),
    });
    const play = createRoute({
      getParentRoute: () => root,
      path: '/books/$id/play',
      validateSearch: parsePlaySearch,
      component: function Play(): ReactElement {
        const search = play.useSearch();
        const chapter = exactChapter(search);
        return (
          <PlaybackFrame
            locale={locale}
            links={playReadingLinks(catalogueId, locale, search)}
            chapterTitle={chapter && reader.chapterTitle(chapter.selection)}
            chapterLanguage={search.bodyLanguage}
          >
            <PreviewSession reader={reader} mode="play">
              {(session) => <NarrataReaderView session={session} preview />}
            </PreviewSession>
          </PlaybackFrame>
        );
      },
    });
    const read = createRoute({
      getParentRoute: () => root,
      path: '/books/$id/read',
      validateSearch: parseHostedBookSearch,
      component: function Read(): ReactElement {
        // This memory route has no shell loader to reopen a read on the first session observation.
        useSuspenseQuery(sessionQuery);
        const navigation = useRouter();
        const search = read.useSearch();
        const contents = reader.contents;
        const playHref = narrataPlayHref(catalogueId, release, locale, search);
        const chapter = exactChapter(search);
        const selection = chapter?.selection ?? pinnedBookSelection(search);
        return (
          <HostedBookReader
            address={
              chapter
                ? { kind: 'chapter', publication: contents.publication, selection: chapter.selection }
                : { ...contents, selection: selection ?? null }
            }
            source={reader.book}
            interactiveReading={{ href: playHref, label: narrataPlayLabel(locale) }}
            renderContents={(address, chapters) => (
              <GamebookContents
                address={address}
                locale={locale}
                route={
                  <PreviewSession reader={reader} mode="contents">
                    {(session) => <ContentsRoute session={session} playHref={playHref} />}
                  </PreviewSession>
                }
              >
                {chapters}
              </GamebookContents>
            )}
            readingIdentity={reader.book}
            locale={locale}
            contentsReturn={{ ...contents, selection: selection ?? null }}
            onNavigate={(address, back) =>
              void navigation.navigate({ href: hostedBookAddressHref(address, locale, back) })
            }
            hrefForAddress={(target, back) => hostedBookAddressHref(target, locale, back ?? contents)}
          />
        );
      },
    });
    return createRouter({
      routeTree: root.addChildren([play, read]),
      history: createMemoryHistory({ initialEntries: [entry] }),
      parseSearch,
      stringifySearch,
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
  }, [visit, locale]);
  useEffect(() => {
    if (!router) return;
    return bindPreviewNavigation({ router, document, deLocalizeUrl, onLocation: () => {}, onLimitation: () => {} });
  }, [router]);
  return router && visit ? (
    <PatternStory visitor={visit.reader.source.trial ? 'Signed Out' : 'Signed In'} path={visit.entry}>
      <RouterProvider router={router} />
    </PatternStory>
  ) : null;
}
