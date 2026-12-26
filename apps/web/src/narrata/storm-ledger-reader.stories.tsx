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
  hostedBookAddressHref,
  hostedBookSearch,
  parseHostedBookSearch,
  pinnedBookSelection,
} from '../books/reader/address';
import { HostedBookReader } from '../books/reader/hosted-book-reader';
import { illustrativeBookIds as ids } from '../books/reader/illustrative-source';
import { parseSearch, stringifySearch } from '../router-search';
import { bindPreviewNavigation } from '../stories/support/preview-navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { narrataPlayHref, narrataPlayLabel } from './book';
import { GamebookContents } from './contents/tabs';
import { ContentsRoute } from './route-panel';
import { NarrataReaderView } from './reader-view';
import { narrataReaderCopy } from './reader-copy';
import { PlaybackFrame } from './playback-frame';
import { parsePlaySearch, playReadingLinks } from './reading-address';
import { getLocale, deLocalizeUrl, localizeUrl } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { AppShell } from '../shell/app-shell';
import { sessionQuery } from '../session/query';
import { PatternStory } from '../stories/page';
import { openStormLedger, type Interruption } from './storm-ledger-reader-fixture';
import { GamebookSession } from './session';

const { catalogue: catalogueId, release } = ids;
type Preview = { fromChapter?: boolean; interruption?: Interruption; fromContents?: boolean };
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

function StormLedgerPreview({ fromChapter = false, interruption, fromContents = false }: Preview) {
  const locale = getLocale();
  const [visit, setVisit] = useState<PreviewVisit>();
  useEffect(() => {
    let active = true;
    void openStormLedger(locale, interruption).then((reader) => {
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
  }, [locale, fromChapter, interruption, fromContents]);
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
        return (
          <PlaybackFrame locale={locale} links={playReadingLinks(catalogueId, locale, search)}>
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
        const selection = pinnedBookSelection(search);
        return (
          <HostedBookReader
            address={
              selection && search.view === 'chapter'
                ? { kind: 'chapter', publication: contents.publication, selection }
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
                    {(session) => (
                      <ContentsRoute
                        session={session}
                        playHref={playHref}
                        enter={() => void navigation.navigate({ href: playHref })}
                      />
                    )}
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
    <PatternStory visitor="Signed In" path={visit.entry}>
      <RouterProvider router={router} />
    </PatternStory>
  ) : null;
}

const meta = {
  title: 'Book/Reader/Interactive Reading',
  component: StormLedgerPreview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StormLedgerPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const StormLedger: Story = {};

export const StoryContents: Story = { args: { fromContents: true } };

export const WithdrawnDetour: Story = {
  args: { interruption: 'withdrawn-detour', fromContents: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    const title = await canvas.findByText(copy.unavailableChapter);
    await expect(title.closest('button')).toBeDisabled();
    await expect(canvas.getByRole('button', { name: /The harbor answered|港口回应了信号/ })).toBeEnabled();
  },
};

export const WithdrawnChapter: Story = {
  args: { interruption: 'withdrawn' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await expect(await canvas.findByRole('alert')).toHaveTextContent(copy.visit + ' 04');
    await userEvent.click(canvas.getByRole('button', { name: copy.previous }));
    await expect(await canvas.findByText(copy.visit + ' 03')).toBeVisible();
    await userEvent.click(canvas.getByText(copy.history));
    const page = within(canvasElement.ownerDocument.body);
    const visits = within(await page.findByRole('dialog', { name: copy.history }));
    const withdrawn = await visits.findByText(copy.unavailableChapter);
    await expect(withdrawn.closest('button')).toBeDisabled();
    await expect(visits.queryByText(/The harbor answered|港口回应了信号/)).toBeNull();
  },
};

export const IndependentReading: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    const copy = narrataReaderCopy(locale);
    const ending = /The closed causeway|封闭的堤道/;
    const detour = /The storm ledger|风暴日志/;
    await userEvent.click(await canvas.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ }));
    await canvas.findByRole('heading', { name: detour });
    await userEvent.click(await canvas.findByRole('link', { name: m.book_reader_contents({}, { locale }) }));
    await userEvent.click(await canvas.findByRole('tab', { name: copy.chapters }));
    await userEvent.click(await canvas.findByRole('link', { name: ending }));
    await canvas.findByRole('heading', { name: ending });
    await userEvent.click(await canvas.findByRole('link', { name: narrataPlayLabel(locale) }));
    await expect(await canvas.findByRole('heading', { name: detour })).toBeVisible();
    await expect(canvas.getByText(copy.visit + ' 02')).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: m.book_reader_return_chapter({}, { locale }) }));
    await expect(await canvas.findByRole('heading', { name: ending })).toBeVisible();
  },
};

export const ReturnToEnding: Story = {
  args: { fromChapter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const locale = getLocale();
    const copy = narrataReaderCopy(locale);
    const press = async (en: string, zh: string) =>
      userEvent.click(await canvas.findByRole('button', { name: locale.startsWith('zh-') ? zh : en }));
    await press('Read the storm ledger', '阅读风暴日志');
    await press('Return to the signal desk', '返回信号台');
    await press('Relay the corrected course', '发出订正后的航向');
    await press(copy.lastFork, copy.lastFork);
    await press('Close the causeway for the night', '封闭堤道至天亮');
    await userEvent.click(await canvas.findByText(copy.history));
    const visits = within(await page.findByRole('dialog', { name: copy.history }));
    await expect(await visits.findByText(/The closed causeway|封闭的堤道/)).toBeVisible();
    const ending = await visits.findByRole('button', { name: /The harbor answered|港口回应了信号/ });
    ending.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvas.getByRole('heading', { name: /The harbor answered|港口回应了信号/ })).toHaveFocus(),
    );
  },
};

export const ProgressChanged: Story = {
  args: { interruption: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await userEvent.click(await canvas.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(copy.conflict);
    await expect(
      canvas.getByRole('button', { name: /Inspect the flooded rail switch|检查被淹没的道岔/ }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: copy.reload }));
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: /Read the storm ledger|阅读风暴日志/ })).toBeEnabled(),
    );
  },
};

export const LostConfirmation: Story = {
  args: { interruption: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await userEvent.click(await canvas.findByRole('button', { name: /Read the storm ledger|阅读风暴日志/ }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(copy.uncertain);
    await userEvent.click(canvas.getByRole('button', { name: copy.verify }));
    await expect(await canvas.findByRole('heading', { name: /The storm ledger|风暴日志/ })).toBeVisible();
    await expect(canvas.getByText(copy.visit + ' 02')).toBeVisible();
  },
};
