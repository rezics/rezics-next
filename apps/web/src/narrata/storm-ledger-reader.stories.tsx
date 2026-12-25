import { useSuspenseQuery } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import {
  hostedBookAddressHref,
  hostedBookSearch,
  parseHostedBookSearch,
  pinnedBookSelection,
} from '../books/reader/address';
import { HostedBookReader } from '../books/reader/hosted-book-reader';
import { createIllustrativeHostedBook, illustrativeBookIds as ids } from '../books/reader/illustrative-source';
import { parseSearch, stringifySearch } from '../router-search';
import { bindPreviewNavigation } from '../stories/support/preview-navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { narrataPlayHref, type NarrataLanguage } from './book';
import { narrataReaderCopy } from './reader-copy';
import { NarrataReaderView, ReadingMaps } from './reader-view';
import { PlaybackFrame } from './playback-frame';
import { parsePlaySearch, playReadingLinks } from './reading-address';
import { getLocale, deLocalizeUrl, localizeUrl } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { AppShell } from '../shell/app-shell';
import { sessionQuery } from '../session/query';
import { PatternStory } from '../stories/page';
import { harborLightsMap, stormHiddenEndingTitle } from './map/harbor-lights-map-fixture';
import { HarborExcerpt } from './map/harbor-excerpt';
import { NarrataMap } from './map/narrata-map';
import { openStormLedger } from './storm-ledger-reader-fixture';

const { catalogue: catalogueId, release } = ids;
type Preview = { fromChapter?: boolean; interrupted?: boolean };

type PreviewVisit = { entry: string; reader: ReturnType<typeof openStormLedger> };

function StoryPassages({ reader }: Pick<PreviewVisit, 'reader'>) {
  const locale = getLocale();
  const [language, setLanguage] = useState<NarrataLanguage>(() =>
    reader.controller.getSnapshot().screen?.context.languages?.[0] === 'zh-Hans' ? 'zh-Hans' : 'en',
  );
  const copy = useMemo(() => narrataReaderCopy(locale), [locale]);
  return (
    <>
      <NarrataReaderView {...reader} language={language} onLanguage={setLanguage} locale={locale} copy={copy} />
      <ReadingMaps copy={copy} route={null} full={null} />
    </>
  );
}

// Use displayed play and read matches so the shell and reader exits change together.
function StormLedgerPreview({ fromChapter = false, interrupted = false }: Preview) {
  const locale = getLocale();
  const [book] = useState(() => createIllustrativeHostedBook('nested', true, 'Harbor Lights'));
  const [visit, setVisit] = useState<PreviewVisit>();
  useEffect(() => {
    let active = true;
    const reader = openStormLedger(interrupted);
    void book.harborChapter().then((chapter) => {
      const source = fromChapter ? hostedBookSearch(chapter, book.contents(ids.secondPart)) : {};
      if (active) setVisit({ reader, entry: narrataPlayHref(catalogueId, release, locale, source) });
    });
    return () => {
      active = false;
      reader.controller.dispose();
    };
  }, [book, fromChapter, interrupted, locale]);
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
            <StoryPassages reader={reader} />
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
        const search = read.useSearch();
        const origin = book.contents(search.returnParent, search.returnCursor);
        const contents = book.contents(search.parent, search.cursor);
        const selection = pinnedBookSelection(search);
        return (
          <HostedBookReader
            address={
              selection && search.view === 'chapter'
                ? { kind: 'chapter', publication: origin.publication, selection }
                : { ...contents, selection: selection ?? null }
            }
            source={book.source}
            readingIdentity={book}
            locale={locale}
            contentsReturn={origin}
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
  }, [book, visit, locale]);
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

export const ReturnToEnding: Story = {
  args: { fromChapter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const copy = narrataReaderCopy(getLocale());
    const press = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    const history = async () => {
      await press(copy.visits);
      return within(await page.findByRole('dialog', { name: copy.visits }));
    };
    await press('Read the storm ledger');
    await press('Return to the signal desk');
    await press('Relay the corrected course');
    await press(copy.messages.previous);
    await press('Inspect the flooded rail switch');
    await press('Close the causeway for the night');
    const options = await history();
    await waitFor(() => expect(options.getByText('The closed causeway')).toBeVisible());
    const ending = await options.findByRole('button', { name: /The harbor answered/ });
    ending.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'The harbor answered' })).toHaveFocus());
    const revisited = await history();
    await waitFor(() => expect(revisited.getByRole('button', { name: /The closed causeway/ })).toBeVisible());
    await expect(revisited.getAllByRole('listitem')).toHaveLength(6);
  },
};

export const ProgressChanged: Story = {
  args: { interrupted: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await userEvent.click(await canvas.findByRole('button', { name: 'Read the storm ledger' }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(copy.messages.superseded);
    await expect(canvas.getByRole('button', { name: 'Inspect the flooded rail switch' })).toBeDisabled();
    await waitFor(() => expect(canvas.getByRole('button', { name: copy.messages.reload })).toHaveFocus());
  },
};

export const ExploresDetoursAndReturns: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    await expect(await canvas.findByRole('heading', { name: 'The signal desk at high tide' })).toBeVisible();
    const contents = canvas.getByRole('link', { name: m.book_reader_contents() });
    await expect(contents).toHaveAttribute('href', playReadingLinks(catalogueId, getLocale(), { release }).contents);
    await expect(canvas.queryByRole('button', { name: copy.route })).toBeNull();
    await expect(canvas.queryByRole('button', { name: copy.full })).toBeNull();
    const appearance = canvas.getByText(m.book_reader_display_settings()).closest('summary')!;
    await userEvent.click(appearance);
    const serif = canvas.getByRole('button', { name: m.book_reader_display_serif() });
    const originalFace = serif.getAttribute('aria-pressed');
    await userEvent.click(serif);
    await expect(canvasElement.querySelector('.book-reading-display')).toHaveAttribute('data-face', 'serif');
    if (originalFace === 'false')
      await userEvent.click(canvas.getByRole('button', { name: m.book_reader_display_sans() }));
    await userEvent.keyboard('{Escape}');
    await expect(appearance).toHaveFocus();
    await expect(canvas.getByRole('button', { name: 'Relay the corrected course' })).toBeDisabled();
    canvas.getByRole('button', { name: 'Read the storm ledger' }).focus();
    await userEvent.keyboard('{Enter}');
    const heading = await canvas.findByRole('heading', { name: 'The storm ledger' });
    await expect(heading).toBeVisible();
    await waitFor(() => expect(heading).toHaveFocus());
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: copy.language }), 'zh-Hans');
    await expect(await canvas.findByRole('heading', { name: '风暴日志' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '返回信号台' }));
    const relay = await canvas.findByRole('button', { name: '发出订正后的航向' });
    await expect(relay).toBeEnabled();
    await userEvent.click(relay);
    await expect(await canvas.findByRole('heading', { name: '港口回应了信号' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: copy.messages.previous }));
    await expect(await canvas.findByRole('heading', { name: '涨潮时的信号台' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: '发出订正后的航向' })).toBeEnabled();
  },
};

function SavedRoutePreview() {
  const copy = useMemo(() => narrataReaderCopy('en'), []);
  const route = useMemo(() => harborLightsMap({ kind: 'revealed' }, 'en'), []);
  const section = useMemo(() => harborLightsMap({ kind: 'section', group: 0, section: 0 }, 'en'), []);
  return (
    <main className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-1 gap-4 px-3 py-5">
      <ReadingMaps
        copy={copy}
        route={
          <>
            <NarrataMap
              {...route}
              currentNode={route.nodes.at(-1)?.id}
              label={copy.route}
              scope="saved"
              labels={copy.mapLabels}
            />
            <HarborExcerpt locale="en" scope={{ kind: 'revealed' }} />
          </>
        }
        full={
          <>
            <NarrataMap
              {...section}
              label={copy.full}
              scope="section"
              labels={{ ...copy.mapLabels, status: { ...copy.mapLabels.status, ending: 'Ending' } }}
            />
            <HarborExcerpt locale="en" scope={{ kind: 'section', group: 0, section: 0 }} />
          </>
        }
      />
    </main>
  );
}

export const ConfirmedRouteAndMap: Story = {
  render: () => <SavedRoutePreview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const route = canvas.getByRole('button', { name: 'My route' });
    const full = canvas.getByRole('button', { name: 'Full story map' });
    await expect(route).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('region')).toBeNull();
    await userEvent.click(route);
    await expect(route).toHaveAttribute('aria-expanded', 'true');
    const visited = await canvas.findByRole('region', { name: 'My route' });
    await expect(within(visited).queryByText(stormHiddenEndingTitle[0])).toBeNull();
    await userEvent.click(full);
    await expect(route).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('region', { name: 'My route' })).toBeNull();
    await expect(await canvas.findByRole('region', { name: 'Full story map' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(full).toHaveFocus();
    await expect(full).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByRole('region')).toBeNull();
  },
};
