import { expect, mock, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { KernelClient } from '@rezics/client';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { ScreenReadingBoundary } = await import('../src/features/pages/screen-reading-boundary');
function bound(node: ReactNode) {
  return <ScreenReadingBoundary>{node}</ScreenReadingBoundary>;
}

const { ScreenEpisodeList } = await import('../src/features/catalogue/screen-episode-reader/view');
const { screenEpisodeContinuationHref } = await import('../src/features/catalogue/screen-episode-reader/navigation');
const { subjectVisitReturn } = await import('../src/features/pages/subject-visit-navigation');
const { subjectHref } = await import('../src/subject/subject-href');
const { m } = await import('../src/paraglide/messages.js');
const { readScreenEpisodePage, SCREEN_EPISODE_PAGE_MAX_BYTES } =
  await import('../src/features/catalogue/screen-episode-reader/read');
type ScreenEpisodeEntry = import('../src/features/catalogue/screen-episode-reader/read').ScreenEpisodeEntry;
const { screenProfileFixture } = await import('../src/kernel/fake/catalogue-screen-profile');

const seasonId = '00000000-0000-4000-8000-000000000902';
const episodeId = '00000000-0000-4000-8000-000000000903';
const seasonMembership = '00000000-0000-4000-8000-000000000912';
const episodeMembership = '00000000-0000-4000-8000-000000000913';
const realmId = '00000000-0000-4000-8000-000000000904';

function statement(
  id: string,
  parent: string,
  position?: string,
  spoiler = false,
  source = 'https://example.invalid/source',
) {
  return {
    id,
    rank: 'normal',
    property: { id: 'schema:isPartOf', data_type: 'wikibase-item' },
    value: { type: 'value', content: parent },
    qualifiers: [
      ...(position
        ? [{ property: { id: 'schema:position', data_type: 'string' }, value: { type: 'value', content: position } }]
        : []),
      ...(spoiler
        ? [
            {
              property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
              value: { type: 'value', content: { amount: '+2', unit: '1' } },
            },
          ]
        : []),
    ],
    references: [
      {
        parts: [{ property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: source } }],
        hash: 'reference-hash',
      },
    ],
    rezics: { release: 'screen-release', revision: 1 },
  } as NonNullable<ScreenEpisodeEntry['statement']>;
}

function link(subject: string, id: string, label: string, type: string, membership: ScreenEpisodeEntry['statement']) {
  return {
    subject,
    property: 'schema:isPartOf',
    statement: id,
    ...(membership ? { assertion: membership } : {}),
    type,
    label,
    summary: { id: subject, type, label: { value: label, language: 'en' } },
  };
}

function clientFor(page: unknown, queries: unknown[] = []) {
  return {
    subjects: ({ id }: { id: string }) => ({
      links: {
        get: async ({ query }: { query: Record<string, unknown> }) => {
          queries.push({ id, ...query });
          return { status: 200, data: page };
        },
      },
    }),
  } as unknown as KernelClient;
}

function linkPage(links: unknown[], count?: { value: number; exact: boolean }, next: string | null = null) {
  return {
    ...(count ? { count } : {}),
    next,
    freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
    links,
  };
}

test('screen episode windows retain ordered original memberships, disclosures, citations and selected return', async () => {
  const fixture = screenProfileFixture('ready', 'en', true, 'schema:TVSeries');
  const profile = await fixture.transport.load();
  if (!profile.ok || !profile.public) throw new Error('Expected a current Screen profile');
  const queries: unknown[] = [];
  const membership = statement(seasonMembership, profile.public.subject.id, '1');
  const special = statement(episodeMembership, profile.public.subject.id, 'SP 1');
  const client = clientFor(
    linkPage(
      [
        link(seasonId, seasonMembership, 'Season One', 'schema:TVSeason', membership),
        link(episodeId, episodeMembership, 'The Special', 'schema:Episode', special),
      ],
      { value: 2, exact: false },
      'next-window',
    ),
    queries,
  );

  const membershipProperty = profile.release.properties['schema:isPartOf']!;
  const release = {
    ...profile.release,
    properties: {
      ...profile.release.properties,
      'schema:isPartOf': {
        ...membershipProperty,
        qualifiers: membershipProperty.qualifiers.filter((property) => property !== 'schema:position'),
      },
    },
  };
  const read = await readScreenEpisodePage(client, release, profile.public, 'en', realmId, 'opaque-page-two');
  expect(queries).toEqual([
    {
      id: profile.public.subject.id,
      property: 'schema:isPartOf',
      language: 'en',
      limit: 20,
      context: realmId,
      cursor: 'opaque-page-two',
    },
  ]);
  expect(read).toMatchObject({
    ok: true,
    state: 'ready',
    entries: [
      {
        membershipId: seasonMembership,
        holderId: seasonId,
        parentId: profile.public.subject.id,
        type: 'schema:TVSeason',
        statement: {
          id: seasonMembership,
          value: { content: profile.public.subject.id },
          qualifiers: [{ property: { id: 'schema:position' }, value: { content: '1' } }],
        },
      },
      {
        membershipId: episodeMembership,
        holderId: episodeId,
        type: 'schema:Episode',
        statement: {
          id: episodeMembership,
          references: [{ parts: [{ value: { content: 'https://example.invalid/source' } }] }],
          qualifiers: [{ property: { id: 'schema:position' }, value: { content: 'SP 1' } }],
        },
      },
    ],
    next: 'next-window',
  });
  if (!read.ok) throw new Error('Expected a disclosed episode window');
  expect(read.entries.map((entry) => entry.position)).toEqual([undefined, undefined]);

  const list = subjectHref({ id: profile.public.subject.id, label: 'The Observatory' }, 'en').href;
  const origin = {
    pathname: list,
    searchStr: `?realm=${realmId}&screenCursor=opaque-page-two&screenSelection=${seasonMembership}`,
    hash: `#screen-episode-entry-${seasonMembership}`,
  };
  const contentsHref = `${list}/contents?realm=${realmId}`;
  const html = renderToStaticMarkup(
    bound(<ScreenEpisodeList locale="en" read={read} release={release} origin={origin} contentsHref={contentsHref} />),
  );
  expect(html).toContain(`href="${contentsHref}"`);
  expect(html).toContain(`/en/subjects/${seasonId}/season-one`);
  expect(html).toContain(`/en/subjects/${episodeId}/the-special`);
  expect(html).not.toContain('SP 1');
  expect(html).toContain('aria-current="true"');
  expect(html).not.toContain('https://example.invalid/source');
  expect(html).not.toContain(`statement=${seasonMembership}`);
  expect(html).not.toMatch(/type="checkbox"|aria-checked|Mark watched|completed/i);
  expect(html).not.toContain('/library/progress');
  const seasons = renderToStaticMarkup(
    bound(<ScreenEpisodeList locale="en" read={{ ...read, entries: read.entries.slice(0, 1) }} origin={origin} />),
  );
  expect(seasons).toContain(`/en/subjects/${seasonId}/season-one`);
  expect(seasons).not.toContain(`/en/subjects/${episodeId}/the-special`);
  expect(seasons).not.toContain('/contents?');

  const specialHref = html.match(/href="([^"]*the-special[^"]*)"/)?.[1];
  if (!specialHref) throw new Error('Expected the exact Episode destination');
  const target = new URL(specialHref.replaceAll('&amp;', '&'), 'https://site.invalid');
  const via = target.searchParams.get('via');
  if (!via) throw new Error('Expected a bounded SubjectVisitReturn');
  expect(subjectVisitReturn(via, 'en')).toBe(via);
  const returned = new URL(via, 'https://site.invalid');
  expect(returned.pathname).toBe(new URL(list, 'https://site.invalid').pathname);
  expect(returned.searchParams.get('screenCursor')).toBe('opaque-page-two');
  expect(returned.searchParams.get('screenSelection')).toBe(episodeMembership);
  expect(returned.searchParams.get('realm')).toBe(realmId);
  expect(returned.hash).toBe(`#screen-episode-entry-${episodeMembership}`);
  expect(screenEpisodeContinuationHref(origin, 'next-window')).not.toContain(`screenSelection=${seasonMembership}`);
});

test('an episode return chooses the exact available parent when two memberships disagree', async () => {
  const { screenParent } = await import('../src/features/catalogue/screen-episode-reader/parent');
  const profile = await screenProfileFixture('ready', 'en', true, 'schema:Episode').transport.load();
  if (!profile.ok || !profile.public) throw new Error('Expected an Episode profile');
  const read = profile.public;
  const seriesId = '00000000-0000-4000-8000-000000000915';
  read.subject.statements['schema:isPartOf'] = [
    statement(episodeMembership, seriesId, 'SP 1'),
    statement(seasonMembership, seasonId, '4'),
  ];
  read.related = {
    [seriesId]: { type: 'schema:TVSeries', labels: { en: 'Observatory' } },
    [seasonId]: { type: 'schema:TVSeason', labels: { en: 'Night watch' } },
  };
  read.subject.relationCounts = { 'schema:isPartOf': 2 };
  const hint = { id: seasonId, membershipId: seasonMembership };
  expect(screenParent(read, profile.release, 'en')).toBeUndefined();
  expect(screenParent(read, profile.release, 'en', hint)).toMatchObject({ type: 'schema:TVSeason', position: '4' });
  expect(screenParent(read, profile.release, 'en', { ...hint, id: seriesId })).toBeUndefined();
  read.subject.statements['schema:isPartOf'] = [statement(seasonMembership, seasonId, '4')];
  expect(screenParent(read, profile.release, 'en')).toBeUndefined();
  read.subject.relationCounts = {};
  expect(screenParent(read, profile.release, 'en')).toMatchObject({ id: seasonId });
  delete read.related[seasonId];
  expect(screenParent(read, profile.release, 'en', hint)).toBeUndefined();
});

test('a supplied episode cover uses current reader suitability without another native read', async () => {
  const fixture = screenProfileFixture('ready', 'en', true, 'schema:TVSeries');
  const profile = await fixture.transport.load();
  if (!profile.ok || !profile.public) throw new Error('Expected a current Screen profile');
  const membership = statement(episodeMembership, profile.public.subject.id);
  const entry = link(episodeId, episodeMembership, 'The Special', 'schema:Episode', membership);
  const cover = {
    media: 'episode-cover',
    width: 640,
    height: 360,
    placeholder: { color: '#465c72', thumbhash: '' },
    variants: [{ format: 'webp', width: 640 }],
    focalPoint: null,
    credit: null,
    withheld: 'suitability',
  } satisfies NonNullable<ScreenEpisodeEntry['cover']>;
  const queries: unknown[] = [];
  const read = await readScreenEpisodePage(
    clientFor(linkPage([{ ...entry, summary: { ...entry.summary, cover } }]), queries),
    profile.release,
    profile.public,
    'en',
  );
  const origin = { pathname: '/en/subjects/example', searchStr: '' };
  const render = (suitability: 'blur' | 'show') =>
    renderToStaticMarkup(
      bound(<ScreenEpisodeList locale="en" read={read} origin={origin} suitability={suitability} />),
    );
  expect(render('blur')).toContain('data-state="withheld"');
  expect(render('blur')).not.toContain('/media/episode-cover/');
  expect(render('show')).toContain('/media/episode-cover/webp-640');
  expect(queries).toHaveLength(1);
});

test('installed release reads membership position without deriving it from the episode', async () => {
  const fixture = screenProfileFixture('ready', 'en', true, 'schema:TVSeries');
  const profile = await fixture.transport.load();
  if (!profile.ok || !profile.public) throw new Error('Expected a current Screen profile');
  const position = statement(episodeMembership, profile.public.subject.id, '2');
  const read = await readScreenEpisodePage(
    clientFor(linkPage([link(episodeId, episodeMembership, 'The Special', 'schema:Episode', position)])),
    bundledRelease,
    profile.public,
    'en',
    realmId,
  );
  expect(read).toMatchObject({
    ok: true,
    state: 'ready',
    entries: [
      {
        membershipId: episodeMembership,
        holderId: episodeId,
        id: episodeId,
        type: 'schema:Episode',
        position: '2',
      },
    ],
  });
});

test('spoiler membership titles stay out of the tree and unsupported membership does not use a fallback stream', async () => {
  const fixture = screenProfileFixture('ready', 'en', true, 'schema:TVSeries');
  const profile = await fixture.transport.load();
  if (!profile.ok || !profile.public) throw new Error('Expected a current Screen profile');
  const privateMembership = statement(episodeMembership, profile.public.subject.id, 'SP 1', true);
  const spoiled = await readScreenEpisodePage(
    clientFor(
      linkPage([link(episodeId, episodeMembership, 'Secret title', 'schema:Episode', privateMembership)], {
        value: 1,
        exact: true,
      }),
    ),
    profile.release,
    profile.public,
    'en',
  );
  const html = renderToStaticMarkup(
    bound(
      <ScreenEpisodeList
        locale="en"
        read={spoiled}
        release={profile.release}
        readerSpoilerLevel={0}
        origin={{ pathname: '/en/subjects/00000000-0000-4000-8000-000000000901/the-observatory', searchStr: '' }}
      />,
    ),
  );
  expect(html).toContain('aria-label="Show spoilers"');
  expect(html).not.toContain('Secret title');
  expect(html).not.toContain(`/en/subjects/${episodeId}`);
  const prepared = renderToStaticMarkup(
    bound(
      <ScreenEpisodeList
        locale="en"
        read={spoiled}
        release={profile.release}
        readerSpoilerLevel={2}
        origin={{
          pathname: '/en/subjects/00000000-0000-4000-8000-000000000901/the-observatory',
          searchStr: `?screenSelection=${episodeMembership}`,
        }}
      />,
    ),
  );
  expect(prepared).toContain('Secret title');
  expect(prepared).toContain(`/en/subjects/${episodeId}`);
  expect(prepared).toContain('aria-current="true"');
  expect(prepared).not.toContain(`screen-episode-evidence-${episodeMembership}`);
  expect(prepared).not.toContain('https://example.invalid/source');

  let requests = 0;
  const noMembershipRelease = { ...profile.release, properties: {} } as typeof profile.release;
  const unsupported = await readScreenEpisodePage(
    {
      subjects: () => ({
        links: {
          get: async () => {
            requests += 1;
            return { status: 200, data: linkPage([]) };
          },
        },
      }),
    } as unknown as KernelClient,
    noMembershipRelease,
    profile.public,
    'en',
  );
  expect(unsupported).toEqual({ ok: false, reason: 'unsupported' });
  expect(requests).toBe(0);
});

test('unknown totals keep a sparse disclosed window continuable and oversized evidence is refused whole', async () => {
  const fixture = screenProfileFixture('ready', 'en', true, 'schema:TVSeries');
  const profile = await fixture.transport.load();
  if (!profile.ok || !profile.public) throw new Error('Expected a current Screen profile');
  const terminalEmpty = await readScreenEpisodePage(clientFor(linkPage([])), profile.release, profile.public, 'en');
  expect(terminalEmpty).toEqual({ ok: true, state: 'empty', entries: [], next: null });
  const emptyHtml = renderToStaticMarkup(
    bound(
      <ScreenEpisodeList
        locale="en"
        read={terminalEmpty}
        release={profile.release}
        origin={{ pathname: '/en/subjects/00000000-0000-4000-8000-000000000901/the-observatory', searchStr: '' }}
      />,
    ),
  );
  expect(emptyHtml).toContain(m.screen_reader_empty({}, { locale: 'en' }));

  const terminalQueries: unknown[] = [];
  const terminalContinuation = await readScreenEpisodePage(
    clientFor(linkPage([]), terminalQueries),
    profile.release,
    profile.public,
    'en',
    realmId,
    'opaque-terminal-window',
  );
  expect(terminalContinuation).toEqual({ ok: true, state: 'ready', entries: [], next: null });
  expect(terminalQueries).toEqual([
    {
      id: profile.public.subject.id,
      property: 'schema:isPartOf',
      language: 'en',
      limit: 20,
      context: realmId,
      cursor: 'opaque-terminal-window',
    },
  ]);

  const continuationHtml = renderToStaticMarkup(
    bound(
      <ScreenEpisodeList
        locale="en"
        read={terminalContinuation}
        release={profile.release}
        origin={{
          pathname: '/en/subjects/00000000-0000-4000-8000-000000000901/the-observatory',
          searchStr: '?screenCursor=opaque-terminal-window',
        }}
        visit={
          {
            previousHref:
              '/en/subjects/00000000-0000-4000-8000-000000000901/the-observatory?screenCursor=opaque-previous',
          } as unknown as NonNullable<Parameters<typeof ScreenEpisodeList>[0]['visit']>
        }
      />,
    ),
  );
  expect(continuationHtml).toContain(m.screen_episode_reader_empty_range({}, { locale: 'en' }));
  expect(continuationHtml).toContain(m.screen_episode_reader_previous({}, { locale: 'en' }));
  expect(continuationHtml).not.toContain(m.screen_episode_reader_continue({}, { locale: 'en' }));
  expect(continuationHtml).not.toContain('This film or series has no admitted profile facts yet.');

  const membership = statement(seasonMembership, profile.public.subject.id, ' 1/2 ');
  const sparse = await readScreenEpisodePage(
    clientFor(
      linkPage(
        [link(seasonId, seasonMembership, 'Season One', 'schema:TVSeason', membership)],
        undefined,
        'next-window',
      ),
    ),
    profile.release,
    profile.public,
    'en',
  );
  expect(sparse).toMatchObject({
    ok: true,
    state: 'ready',
    entries: [
      {
        statement: {
          qualifiers: [{ property: { id: 'schema:position' }, value: { content: ' 1/2 ' } }],
        },
      },
    ],
    next: 'next-window',
  });

  const oversized = statement(
    episodeMembership,
    profile.public.subject.id,
    undefined,
    false,
    'x'.repeat(SCREEN_EPISODE_PAGE_MAX_BYTES),
  );
  const refused = await readScreenEpisodePage(
    clientFor(linkPage([link(episodeId, episodeMembership, 'Large evidence', 'schema:Episode', oversized)])),
    profile.release,
    profile.public,
    'en',
  );
  expect(refused).toEqual({ ok: false, reason: 'unavailable' });
});
