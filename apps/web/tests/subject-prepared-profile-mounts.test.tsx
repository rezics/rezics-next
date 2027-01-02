import { pageButton } from './support/visited-page';
import { expect, mock, test } from 'bun:test';
import { act, useState } from 'react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { createKernelClient, type SubjectRead } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { mountCatalogueReader } from './helpers/catalogue-reader';
import { withPageVisitHost } from './helpers/subject-render';
import * as start from '../.storybook/react-start';
import { gameExample } from '../src/kernel/fixtures/game-reader';
import type { GameReaderRead, GameReaderTransport } from '../src/features/catalogue/game-reader/model';
import {
  albumEditionHistoryLimit,
  readAlbumEditions,
  type AlbumEditionRead,
  type AlbumEditionAddress,
} from '../src/features/catalogue/music-reader';
import { albumFixture, albumId } from '../src/kernel/fake/catalogue-album-profile';
import { readingOverviewExample } from '../src/kernel/fake/reading-overview';
import { defaultReader, type Reader } from '../src/subject/reader';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
let gameTransport: GameReaderTransport;
let editionTransport: (address: AlbumEditionAddress) => Promise<AlbumEditionRead>;
const profile = mock(() => {
  throw new Error('Overview must not reread the album profile');
});
const editions = mock(({ data }: { data: AlbumEditionAddress }) => editionTransport(data));
mock.module('../src/features/catalogue/album-profile-actions', () => ({
  loadAlbumProfile: profile,
  loadAlbumEditions: editions,
}));
mock.module('../src/features/catalogue/game-reader/actions', () => ({
  loadGameReader: ({ data }: { data: Parameters<GameReaderTransport>[0] }) => gameTransport(data),
}));
mock.module('../src/features/catalogue/album-track-reader/actions', () => ({
  loadAlbumTracks: async () => ({ ok: false, reason: 'unavailable' }),
}));
const { SubjectPage, pageContext } = await import('../src/features/pages/subject');
const { subjectPageMessages, viewTabLabels } = await import('../src/features/pages/route-support');
type Page = Parameters<typeof SubjectPage>[0]['page'];
const settle = (action: () => void) =>
  act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

function editionRow(label: string, suffix = '01') {
  const row = gameExample().first.links[0]!;
  row.property = row.assertion!.property.id = 'schema:releaseOf';
  row.assertion!.value.content = albumId;
  row.subject = row.summary!.id = `00000000-0000-4000-8000-00000000b1${suffix}`;
  row.statement = row.assertion!.id = `00000000-0000-4000-8000-00000000b2${suffix}`;
  row.type = row.summary!.type = 'schema:MusicRelease';
  row.summary!.types = ['schema:MusicRelease'];
  row.label = row.summary!.label!.value = label;
  return row;
}

const editionButton = (scope: Element, label: string) =>
  Array.from(scope.querySelectorAll('button')).find((button) => button.textContent === label)!;

function pageFor(publicRead: SubjectRead, release: Release, links?: ReturnType<typeof gameExample>['first']): Page {
  const page = readingOverviewExample('game').page;
  page.subject = publicRead.subject.id;
  page.context = { id: publicRead.subject.context, population: { kind: 'global' } };
  page.catalogue = {
    state: 'released',
    type: publicRead.subject.type,
    digest: publicRead.subject.release,
    definitions: release,
  };
  delete page.community;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'subject') page.reads[key] = { status: 200, body: publicRead };
    if (links && read.kind === 'links' && read.property === 'schema:exampleOfWork')
      page.reads[key] = { status: 200, body: links };
  }
  return page;
}

async function mount(page: Page, reader?: Reader) {
  const mounted = await mountCatalogueReader();
  type Input = { page: Page; reader?: Reader | undefined };
  let update!: (input: Input) => void;
  function Visit() {
    const [input, setInput] = useState<Input>({ page, reader });
    update = setInput;
    return (
      <SubjectPage
        page={input.page}
        {...(input.reader ? { reader: input.reader } : {})}
        locale="en"
        messages={subjectPageMessages()}
        tabLabels={viewTabLabels()}
        renderJsonLd={false}
      />
    );
  }
  const router = createRouter({
    routeTree: createRootRoute({ component: withPageVisitHost(Visit) }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  await mounted.renderContent(<RouterProvider router={router} />);
  return {
    ...mounted,
    render: (nextReader?: Reader, nextPage = page) => settle(() => update({ page: nextPage, reader: nextReader })),
  };
}

test.each([undefined, defaultReader])(
  'Subject Game caller preserves first prepared zero/nonzero, selection, disclosure and pending work from %j',
  async (sentinel) => {
    for (const spoilerLevel of [0, 2] as const)
      for (const pending of [false, true]) {
        const fixture = gameExample();
        const page = pageFor(fixture.publicRead, fixture.release, fixture.first);
        const flight = Promise.withResolvers<GameReaderRead>();
        let requests = 0;
        gameTransport = () => {
          requests++;
          return flight.promise;
        };
        const mounted = await mount(page, sentinel);
        try {
          const fact = mounted.host.querySelector('[data-game-current-assertion]');
          expect(fact).not.toBeNull();
          const disclosure = await mounted.disclose(m.subject_editions());
          if (pending) await mounted.click(pageButton(disclosure, 'next')!);
          else await mounted.click(m.game_reader_inspect());
          const selected = mounted.host.querySelector('[data-slot="game-edition-inspection"]');
          if (!pending) expect(selected).not.toBeNull();
          const prepared: Reader = { spoilerLevel, suitability: 'blur' };
          await mounted.render(prepared);
          await mounted.render({ ...prepared });
          expect(mounted.host.querySelector('[data-game-current-assertion]')).toBe(fact);
          expect(mounted.host.querySelector('[data-slot="game-edition-inspection"]')).toBe(selected);
          expect(disclosure.isConnected && disclosure.open).toBe(true);
          expect(requests).toBe(pending ? 1 : 0);
          if (pending) {
            const reply = await fixture.read({ ...fixture.address, cursor: fixture.first.next! });
            await act(async () => flight.resolve(reply));
            expect(disclosure.textContent).toContain(m.game_reader_editions_empty());
          }
          await mounted.render({ ...prepared, spoilerLevel: spoilerLevel === 0 ? 2 : 0 });
          expect(mounted.host.querySelector('[data-game-current-assertion]')).toBeNull();
          await mounted.render(prepared);
          expect(mounted.host.textContent).toContain(m.game_reader_retired());
          await mounted.render(prepared, { ...page });
          expect(mounted.host.querySelector('[data-game-current-assertion]')).not.toBeNull();
          expect(mounted.host.querySelector('[data-slot="game-edition-inspection"]')).toBeNull();
        } finally {
          await mounted.close();
        }
      }
  },
);

test('Subject Album shows page facts before native Editions, retries its exact address and distinguishes failed/empty/unsupported/bounded rows', async () => {
  const fixture = albumFixture();
  const page = pageFor(fixture.publicRead, fixture.release);
  const flight = Promise.withResolvers<Response>();
  const calls: URL[] = [];
  let reply: Response | undefined;
  const client = createKernelClient('https://album.example', {
    fetch: Object.assign(
      async (input: RequestInfo | URL) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        calls.push(url);
        return url.pathname.endsWith('/links') ? (reply?.clone() ?? flight.promise) : Response.json(fixture.publicRead);
      },
      { preconnect: fetch.preconnect },
    ),
  });
  const definitions = { ...fixture.release, digest: fixture.publicRead.subject.release };
  editionTransport = (address) => readAlbumEditions(client, definitions, address, 'en');
  editions.mockClear();
  profile.mockClear();
  const mounted = await mount(page);
  try {
    const album = () => mounted.host.querySelector('[data-slot="music-album-reader"]')!;
    const window = () => album().querySelector('[data-slot="music-album-editions"]')!;
    const facts = album().querySelector('[data-slot="profile-group-credits"]');
    expect(album().querySelector('[data-slot="profile-group-credits"]')?.textContent).toContain('The Harbour Ensemble');
    expect(window().textContent).toContain(m.candidate_loading());
    expect(window().textContent).not.toContain(m.music_reader_empty());
    expect(profile).toHaveBeenCalledTimes(0);
    await settle(() => flight.resolve(Response.json({}, { status: 503 })));
    expect(window().textContent).toContain(m.album_tracks_unavailable());
    expect(album().textContent).toContain('The Harbour Ensemble');
    reply = Response.json({ links: [], next: null, freshness: { caught_up: true } });
    const retry = editionButton(window(), m.music_context_retry_page());
    await settle(() => {
      retry.click();
      retry.click();
    });
    expect(window().textContent).toContain(m.music_context_empty_page());
    expect(album().querySelector('[data-slot="profile-group-credits"]')).toBe(facts);
    expect(editions.mock.calls.map(([call]) => call.data)).toEqual(
      Array(2).fill({ id: fixture.publicRead.subject.id, context: fixture.publicRead.subject.context }),
    );
    expect(calls.filter((url) => url.pathname.endsWith('/links')).map((url) => url.search)).toEqual(
      Array(2).fill(calls[1]!.search),
    );
    expect(calls[1]!.searchParams.get('limit')).toBe('20');
    expect(calls[1]!.searchParams.get('cursor')).toBeNull();
    const row = editionRow('Japan CD');
    reply = Response.json({ links: [row], next: 'opaque:album/?+曲', freshness: { caught_up: false } });
    await mounted.render(undefined, { ...page });
    expect(window().querySelector('a')?.textContent).toBe('Japan CD');
    expect(album().textContent).toContain(m.profile_reader_page_incomplete({ label: m.subject_editions() }));
    expect(calls.filter((url) => url.pathname.endsWith('/links'))).toHaveLength(3);
    const credits = album().querySelector('[data-slot="profile-group-credits"]');
    reply = Response.json({}, { status: 503 });
    await settle(() => {
      pageButton(window(), 'next')!.click();
      pageButton(window(), 'next')!.click();
    });
    expect(window().textContent).toContain(m.music_context_last_good());
    expect(window().textContent).toContain(m.album_tracks_unavailable());
    expect(window().querySelector('a')?.textContent).toBe('Japan CD');
    expect(window().textContent).not.toContain(m.music_context_empty_page());
    const sparse = { links: [], next: 'native:second/+?曲', freshness: { caught_up: false } };
    reply = Response.json(sparse);
    await mounted.click(m.music_context_retry_page());
    expect(window().textContent).toContain(m.music_context_empty_page());
    expect(window().textContent).toContain(m.work_parts_pending());
    expect(pageButton(window(), 'next')?.disabled).toBe(false);
    const rows = [editionRow('Z vinyl', '02'), editionRow('A digital', '03')];
    reply = Response.json({ links: rows, next: null, freshness: { caught_up: true } });
    await mounted.click(pageButton(mounted.host.querySelector('[data-slot=music-album-editions]')!, 'next')!);
    expect(Array.from(window().querySelectorAll('a'), (link) => link.textContent)).toEqual(['Z vinyl', 'A digital']);
    expect(window().querySelector('a')?.getAttribute('target')).toBeNull();
    expect(window().textContent).toContain(m.album_tracks_current());
    expect(pageButton(window(), 'next')).toBeUndefined();
    reply = Response.json(sparse);
    await mounted.click(pageButton(mounted.host.querySelector('[data-slot=music-album-editions]')!, 'previous')!);
    reply = Response.json({ links: [row], next: 'opaque:album/?+曲', freshness: { caught_up: false } });
    await mounted.click(pageButton(mounted.host.querySelector('[data-slot=music-album-editions]')!, 'previous')!);
    expect(window().querySelector('a')?.textContent).toBe('Japan CD');
    expect(pageButton(window(), 'previous')).toBeUndefined();
    expect(
      calls
        .filter((url) => url.pathname.endsWith('/links'))
        .slice(3)
        .map((url) => url.searchParams.get('cursor')),
    ).toEqual(['opaque:album/?+曲', 'opaque:album/?+曲', 'native:second/+?曲', 'opaque:album/?+曲', null]);
    expect(album().querySelector('[data-slot="profile-group-credits"]')).toBe(credits);
    const unsupported = structuredClone(fixture.release);
    delete unsupported.properties['schema:releaseOf'];
    unsupported.properties['schema:contributor']!.labels.en = 'Replacement credit label';
    editionTransport = (address) => readAlbumEditions(client, { ...definitions, ...unsupported }, address, 'en');
    await mounted.render(undefined, { ...page, catalogue: { ...page.catalogue!, definitions: unsupported } });
    expect(window().textContent).toContain(m.album_tracks_unconfigured());
    expect(window().textContent).not.toContain(m.music_context_empty_page());
    expect(album().textContent).toContain('The Harbour Ensemble');
    expect(album().textContent).toContain('Replacement credit label');
    expect(profile).toHaveBeenCalledTimes(0);
  } finally {
    await mounted.close();
  }
});

test('Album Previous rereads only the bounded address history without retaining page bodies or refilling', async () => {
  const fixture = albumFixture();
  const calls: AlbumEditionAddress[] = [];
  editionTransport = async (address) => {
    calls.push(address);
    const index = address.cursor ? Number(address.cursor.split(':').at(-1)) : 0;
    return {
      ok: true,
      admitted: true,
      rows: [editionRow(`Edition ${index}`)],
      next: `opaque:/+曲:${index + 1}`,
      caughtUp: false,
    };
  };
  const mounted = await mount(pageFor(fixture.publicRead, fixture.release));
  try {
    const facts = mounted.host.querySelector('[data-slot="profile-group-credits"]');
    for (let index = 0; index < albumEditionHistoryLimit + 2; index++)
      await mounted.click(pageButton(mounted.host.querySelector('[data-slot=music-album-editions]')!, 'next')!);
    for (let index = 0; index < albumEditionHistoryLimit; index++)
      await mounted.click(pageButton(mounted.host.querySelector('[data-slot=music-album-editions]')!, 'previous')!);
    const window = mounted.host.querySelector('[data-slot="music-album-editions"]')!;
    expect(window.querySelector('a')?.textContent).toBe('Edition 2');
    expect(pageButton(window, 'previous')).toBeUndefined();
    expect(calls.map((address) => address.cursor)).toEqual([
      undefined,
      ...Array.from({ length: 10 }, (_, index) => `opaque:/+曲:${index + 1}`),
      ...Array.from({ length: 8 }, (_, index) => `opaque:/+曲:${9 - index}`),
    ]);
    expect(mounted.host.querySelector('[data-slot="profile-group-credits"]')).toBe(facts);
  } finally {
    await mounted.close();
  }
});

test.each(['withheld', 'invalid'] as const)(
  'Album %s continuation clears rows without claiming empty or offering retry',
  async (reason) => {
    const fixture = albumFixture();
    editionTransport = async (address) =>
      address.cursor
        ? { ok: false, reason }
        : { ok: true, admitted: true, rows: [editionRow('Japan CD')], next: 'opaque:next', caughtUp: true };
    const mounted = await mount(pageFor(fixture.publicRead, fixture.release));
    try {
      await mounted.click(pageButton(mounted.host.querySelector('[data-slot=music-album-editions]')!, 'next')!);
      const window = mounted.host.querySelector('[data-slot="music-album-editions"]')!;
      expect(window.textContent).toContain(
        reason === 'withheld' ? m.music_reader_denied() : m.music_context_invalid_address(),
      );
      expect(window.querySelector('a')).toBeNull();
      expect(window.textContent).not.toContain(m.music_context_empty_page());
      expect(editionButton(window, m.music_context_retry_page()).disabled).toBe(true);
      expect(mounted.host.textContent).toContain('The Harbour Ensemble');
    } finally {
      await mounted.close();
    }
  },
);

test.each(
  (['source', 'viewer', 'session', 'locale', 'context', 'definitions', 'withdrawal'] as const).flatMap((replacement) =>
    [false, true].map((continuation) => ({ replacement, continuation })),
  ),
)(
  'Album $replacement replacement fences pending Editions and stale facts (continuation=$continuation)',
  async ({ replacement, continuation }) => {
    const fixture = albumFixture();
    const flight = Promise.withResolvers<AlbumEditionRead>();
    editionTransport = async (address) =>
      continuation && !address.cursor
        ? { ok: true, admitted: true, rows: [editionRow('Retired edition')], next: 'opaque:retired', caughtUp: false }
        : flight.promise;
    const { MusicAlbumOverview } = await import('../src/features/catalogue/music-reader-view');
    const mounted = await mountCatalogueReader();
    const source = {};
    const props = {
      source,
      locale: 'en',
      public: fixture.publicRead,
      release: fixture.release,
      reader: null as string | null,
    };
    try {
      await mounted.renderContent(<MusicAlbumOverview {...props} />);
      expect(mounted.host.textContent).toContain('The Harbour Ensemble');
      if (continuation)
        await mounted.click(pageButton(mounted.host.querySelector('[data-slot=music-album-editions]')!, 'next')!);
      const next = {
        ...props,
        ...(replacement === 'session'
          ? {}
          : replacement === 'source'
            ? { source: {} }
            : replacement === 'viewer'
              ? { reader: 'other' }
              : replacement === 'locale'
                ? { locale: 'ja' }
                : replacement === 'context'
                  ? {
                      public: {
                        ...fixture.publicRead,
                        subject: { ...fixture.publicRead.subject, context: '00000000-0000-4000-8000-000000000099' },
                      },
                    }
                  : { release: structuredClone(fixture.release) }),
      };
      if (replacement === 'source')
        editionTransport = async () => ({ ok: true, admitted: true, rows: [], next: null, caughtUp: true });
      if (replacement === 'session')
        await act(async () => {
          mounted.client.setQueryData(['session'], { state: 'signed-in', subject: 'other', csrfToken: 'replacement' });
          mounted.client.setQueryData(['session'], { state: 'signed-out' });
        });
      await mounted.renderContent(replacement === 'withdrawal' ? null : <MusicAlbumOverview {...next} />);
      const focus = document.createElement('button');
      mounted.host.append(focus);
      focus.focus();
      await settle(() =>
        flight.resolve(
          continuation
            ? { ok: true, admitted: true, rows: [editionRow('Retired edition')], next: null, caughtUp: true }
            : { ok: false, reason: 'withheld' },
        ),
      );
      expect(document.activeElement).toBe(focus);
      focus.remove();
      expect(mounted.host.textContent).not.toContain(m.music_reader_denied());
      expect(mounted.host.textContent).not.toContain('Retired edition');
      if (replacement === 'source') {
        expect(mounted.host.textContent).toContain(m.music_context_empty_page());
        expect(pageButton(mounted.host, 'previous')).toBeUndefined();
      } else if (replacement === 'withdrawal') expect(mounted.host.textContent).toBe('');
      else {
        expect(mounted.host.querySelector('[data-slot="music-album-reader"]')).toBeNull();
        await mounted.renderContent(<MusicAlbumOverview {...props} />);
        expect(mounted.host.textContent).toContain(m.music_reader_stale());
      }
    } finally {
      await mounted.close();
    }
  },
);

test('a VN work and its exact release promote only their own destinations and retire on reader replacement', async () => {
  const fixture = gameExample('visual-novel');
  const { publicRead, release } = fixture;
  const work = publicRead.subject;
  const credit = work.statements['wdt:P178']![0]!;
  const play = 'https://play.example:8443/novel?locale=ja#start';
  const download = 'https://files.example/release-1.4';
  const fact = (id: string, content: string, n: number): typeof credit => ({
    ...credit,
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    property: { id, data_type: id === 'schema:softwareVersion' ? 'string' : 'url' },
    value: { type: 'value', content },
    qualifiers: [],
  });
  work.statements['rezics:gamePlayUrl'] = [fact('rezics:gamePlayUrl', play, 10)];
  work.statements['schema:url'] = [fact('schema:url', 'https://home.example/', 11)];
  // Activating a new catalogue with compatible fields does not repin the work or its edition.
  const activeDigest = `sha256:${'2'.repeat(64)}`;
  const page = pageFor(publicRead, release, fixture.first);
  page.catalogue!.digest = activeDigest;
  const mounted = await mount(page);
  const links = () => mounted.host.querySelector('[data-slot="game-external-links"]');
  try {
    const action = links()!.querySelector<HTMLAnchorElement>('a')!;
    expect(action.href).toBe(play);
    expect(action.textContent).toContain(m.game_reader_external_play());
    expect(action.textContent).toContain('play.example:8443');
    expect(links()!.textContent).not.toContain('home.example');
    expect(action.target).toBe('_blank');
    expect(action.rel).toContain('noopener');
    expect(action.rel).toContain('noreferrer');
    expect(mounted.host.querySelectorAll(`a[href="${play}"]`)).toHaveLength(1);
    const editions = await mounted.disclose(m.subject_editions());
    await mounted.click(m.game_reader_inspect());
    const inspection = mounted.host.querySelector('[data-slot="game-edition-inspection"]')!;
    action.focus();
    action.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await settle(() => {
      action.dispatchEvent(new MouseEvent('click', { detail: 0, cancelable: true, bubbles: true }));
      action.blur();
      window.dispatchEvent(new Event('focus'));
    });
    expect(document.activeElement).toBe(action);
    expect(editions.open && inspection.isConnected).toBe(true);

    const exact: SubjectRead = {
      ...publicRead,
      subject: {
        ...work,
        id: fixture.first.links[0]!.subject,
        type: 'wd:Q20631656',
        labels: { en: 'Festival edition' },
        statements: {
          'schema:softwareVersion': [fact('schema:softwareVersion', '1.4', 12)],
          'schema:downloadUrl': [
            fact('schema:downloadUrl', download, 13),
            fact('schema:downloadUrl', 'https://files.example/portable.zip', 15),
            fact('schema:downloadUrl', download + '?platform=private#alternate', 16),
          ],
          'rezics:gameStoreUrl': [fact('rezics:gameStoreUrl', 'https://files.example/festival', 14)],
        },
      },
    };
    const edition = pageFor(exact, release);
    edition.catalogue!.digest = activeDigest;
    await mounted.render(defaultReader, edition);
    expect(links()!.textContent).toContain('1.4');
    expect(links()!.textContent).toContain(m.game_reader_external_download());
    expect(links()!.textContent).toContain(m.game_reader_external_store());
    expect(links()!.textContent).toContain('example.test');
    const choices = Array.from(links()!.querySelectorAll('a[href^="https://files.example/"]'));
    expect(choices.map((link) => link.querySelector('bdi')?.textContent)).toEqual([
      'files.example/release-1.4 (1)',
      'files.example/portable.zip',
      'files.example/release-1.4 (2)',
      'files.example',
    ]);
    expect(choices[2]!.getAttribute('href')).toBe(download + '?platform=private#alternate');
    expect(links()!.textContent).not.toContain('private');
    expect(links()!.textContent).not.toContain('alternate');
    expect(links()!.querySelector(`a[href="${play}"]`)).toBeNull();
    await settle(() =>
      mounted.client.setQueryData(['session'], { state: 'signed-in', subject: 'other', csrfToken: 'changed' }),
    );
    expect(links()).toBeNull();
    await mounted.render(defaultReader, edition);
    expect(links()).toBeNull();
  } finally {
    await mounted.close();
  }
});
