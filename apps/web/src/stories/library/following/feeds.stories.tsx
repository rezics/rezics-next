import { chooseSelectOptionByName } from '../../support/select-option';
import type { WorkReleaseCard } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { useLayoutEffect, useState } from 'react';
import { FeedBrowsingMode, type FeedBrowsing } from '../../../features/feed/browsing';
import { comparisonProperties, editionProperty } from '../../../features/catalogue/work-release-cards';
import { pageContext, type SubjectPageData } from '../../../features/pages/page-model';
import { bookStatement } from '../../../kernel/fixtures/book-showcase';
import type { Fixtures } from '../../../kernel/fake';
import { isRecord } from '../../../kernel/fake/languages';
import { communityThreadPage } from '../../../kernel/fake/subject-community';
import definitions from '../../../kernel/fixtures.json';
import recording from '../../../kernel/recorded/subject.json';
import { defaultSidebar } from '../../../shell/sidebar-model';
import {
  prepareRoutedReadingFixture,
  readingFixture,
  readingPageFixture,
} from '../../../kernel/fake/settings-preferences-reading';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Following/Feeds',
  id: 'pages-library-feeds',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
const owner = '0193ca00-0000-7000-8000-000000000101';
const collectionId = '0193ca00-0000-7000-8000-000000000102';
const author = { id: '0193ca00-0000-7000-8000-000000000103', type: 'schema:Person', label: 'Ines Martin' };
const book = {
  id: '0193ca00-0000-7000-8000-000000000104',
  type: 'schema:Book',
  label: 'Night Train',
  day: '2026-06-03',
};
const earlier = { ...book, id: '0193ca00-0000-7000-8000-000000000108', label: 'Winter Letters', day: '2026-01-23' };
const later = {
  ...book,
  id: '0193ca00-0000-7000-8000-000000000109',
  label: 'A Field Guide to the Lost Stations of the Northern Railway',
  day: '2026-06-20',
};

// Four followed works per timeline read. Page two includes a simultaneous release in two formats.
const finch = { label: 'The Finch and the Bell', day: '2026-07-06' };
const shelf = [
  book,
  earlier,
  ...[
    'Three Summers on the Coast',
    'The Archive of Borrowed Names',
    'Walking Home in the Rain',
    finch.label,
    'Twenty Letters from Kew',
    'Snow at the Ferry',
    'The Garden at Low Tide',
    'River of Glass',
    'The First Observatory',
    'Copper Leaves',
    'Notes from a Hill Town',
    'Tides of the Eastern Sea',
    'The Lace Maker',
    'The Library at Dawn',
    'Wild Pears in Winter',
    'A Room in the Lighthouse',
    'The Roads to Marseille',
    'The Coastline Atlas',
    'The Lantern Festival',
    'Under the Ash Trees',
    'The Paper Harbour',
    'The Hours of the Clockmaker',
    'A Boat Called Tuesday',
    'The Last Workshop',
    'The Bird Atlas',
    'A Place to Return',
  ].map((label, i) => ({
    ...book,
    id: '0193ca00-0000-7000-8000-' + String(200 + i).padStart(12, '0'),
    day: label === finch.label ? finch.day : '2026-0' + (1 + ((i * 5) % 6)) + '-' + String(1 + i).padStart(2, '0'),
    label,
  })),
];
const finchWork = shelf.find((work) => work.label === finch.label)!;
const editions = shelf.map((work, i) => ({
  ...work,
  id: '0193ca00-0000-7000-8000-' + String(400 + i).padStart(12, '0'),
  type: 'bf:Instance',
  day: work === finchWork ? work.day : '2026-07-' + String(i + 1).padStart(2, '0'),
  label: work === finchWork ? work.label : work.label + (i % 2 ? ' · Illustrated edition' : ' · Paperback'),
}));
const web = editions[shelf.indexOf(finchWork)]!;
const pocket = { ...web, id: '0193ca00-0000-7000-8000-000000000505' };
const works = [later, ...shelf, ...editions, pocket];

function finchRelease(edition: typeof web, label: string, formatId: string) {
  const summary = (id: string, type: string, value: string): WorkReleaseCard['summary'] => ({
    id,
    type,
    types: [type],
    creativeWork: type === 'bf:Instance',
    label: { language: 'en', value },
    cover: null,
  });
  const fact = (property: string, content: unknown) => ({ ...bookStatement(property, content), references: [] });
  const format = { id: formatId, type: 'skos:Concept', label };
  const related = { [formatId]: summary(format.id, format.type, label) };
  const membership = fact(editionProperty, finchWork.id);
  const statements = {
    [editionProperty]: [membership],
    'wdt:P437': [fact('wdt:P437', format.id)],
    'schema:datePublished': [
      fact('schema:datePublished', {
        time: '+' + edition.day + 'T00:00:00Z',
        precision: 11,
        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
      }),
    ],
  };
  const fields = Object.fromEntries(
    Object.keys(comparisonProperties).map((property) => [property, { state: 'missing' }]),
  ) as WorkReleaseCard['fields'];
  fields['wdt:P437'] = { state: 'available', statements: statements['wdt:P437'], related };
  fields['schema:datePublished'] = { state: 'available', statements: statements['schema:datePublished'], related: {} };
  const card: WorkReleaseCard = {
    subject: edition.id,
    type: edition.type,
    summary: summary(edition.id, edition.type, edition.label),
    membership,
    related,
    fields,
  };
  return { card, format, statements };
}
const finchReleases = [
  finchRelease(web, 'Web', '0193ca00-0000-7000-8000-000000000601'),
  finchRelease(pocket, 'Pocket paperback', '0193ca00-0000-7000-8000-000000000602'),
];
const finchCards = finchReleases.map(({ card }) => card);

const feedId = '0193ca00-0000-7000-8000-000000000105';
const authorClaim = {
  id: '0193ca00-0000-7000-8000-000000000106',
  rank: 'normal',
  property: { id: 'schema:author' },
  value: { type: 'value', content: author.id },
  qualifiers: [],
};

// The same identities must open from the timeline and the source directory.
const subjects: Fixtures['subjects'] = [author, ...works, ...finchReleases.map(({ format }) => format)].map(
  ({ id, type, label }) => ({
    id,
    type,
    labels: { en: label },
    revision: 1,
    release: recording.subject.release,
    context: recording.subject.context,
    resolution: {},
    relationCounts: {},
    descriptions: {},
    aliases: {},
    statements: finchReleases.find(({ card }) => card.subject === id)?.statements ?? {},
    sourceRecords: [],
  }),
);

// Only the source work has a known empty review window. Leave other reads and failures intact.
async function finchOverview(response: Response) {
  if (response.status !== 200) return response;
  const page = (await response.clone().json()) as SubjectPageData;
  if (page.subject !== finchWork.id) return response;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    ...pageContext(page),
    literaryReviewPreview: true,
  });
  for (const [key, read] of Object.entries(plan.reads)) {
    if (
      read.kind !== 'subjectThreads' ||
      read.threadKind !== 'review' ||
      read.id !== finchWork.id ||
      read.place !== PAGE_GLOBAL_CONTEXT
    )
      continue;
    const result = page.reads[key];
    if (result?.status !== 404 || !isRecord(result.body) || result.body.code !== 'not_found') continue;
    page.reads[key] = { status: 200, body: communityThreadPage('review', finchWork, [], null, read.place) };
    return Response.json(page);
  }
  return response;
}

function prepareFeeds(saved = false, busy = false) {
  const requests = prepareStoryServerRequests();
  const settings = prepareRoutedReadingFixture(
    owner,
    saved
      ? readingFixture('default', {
          sidebar: {
            ...defaultSidebar,
            feedMixes: [{ id: '0193ca00-0000-7000-8000-000000000106', title: 'Beyond animation', stream: 'home' }],
            feeds: [
              {
                id: feedId,
                title: 'Book club',
                sources: ['books', 'authors'],
                events: ['releases', 'updates'],
                pinned: true,
                collectionId,
                collectionSources: ['authors'],
              },
            ],
          },
        })
      : undefined,
  );
  let retry = false;
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin === storyKernelOrigin) {
      const route = url.pathname;
      if (route === '/v1/pages:read') {
        const request = input instanceof Request ? input.clone() : new Request(input, init);
        const { target, continuation, stream } = await request.clone().json();
        if (subjects.some((subject) => subject.id === target?.subject)) {
          const { pageRead } = await import('../../../kernel/fake');
          const response = await pageRead(
            { subjects, properties: definitions.properties, types: definitions.types, redirects: {} },
            request,
          );
          if (
            busy &&
            target.subject === finchWork.id &&
            (target.view ?? 'overview') === 'overview' &&
            Object.keys(target).every((key) => key === 'subject' || key === 'view') &&
            !continuation &&
            !stream
          )
            return finchOverview(response);
          return response;
        }
      }
      if (route === '/v1/subjects/' + author.id)
        return Response.json({ subject: subjects[0], account: null, related: {} });
      if (route === '/v1/follows') {
        const more = url.searchParams.has('cursor');
        const start = Number(url.searchParams.get('cursor')?.split('-')[1] ?? 0);
        const size = Number(url.searchParams.get('limit'));
        if ((busy ? start === 8 : more) && !retry) {
          retry = true;
          return new Response(null, { status: 503 });
        }
        const books =
          url.searchParams.get('targetType') !== 'subject'
            ? []
            : busy
              ? shelf.slice(start, start + size)
              : more
                ? [later]
                : saved
                  ? [book, earlier]
                  : [book];
        return Response.json({
          next: busy
            ? start + size < shelf.length
              ? 'books-' + (start + size)
              : null
            : books.length > 1
              ? 'more-books'
              : null,
          follows: books.map((target) => ({
            state: 'following',
            targetType: 'subject',
            targetId: target.id,
            target,
            reason: 'explicit',
          })),
        });
      }
      if (route === '/v1/collections')
        return Response.json({
          collections: [
            { id: collectionId, curatorAccountId: owner, title: 'Writers group', membershipKind: 'curated' },
          ],
          next: null,
        });
      if (route === '/v1/collections/' + collectionId + '/members')
        return Response.json({ members: [{ subject: author, subjectId: author.id }], next: null });
      if (route === '/v1/accounts' && url.searchParams.get('agent') === author.id)
        return Response.json({ accounts: [] });
      const work = works.find((item) => route.startsWith('/v1/subjects/' + item.id));
      if (work) {
        if (route.endsWith('/links')) {
          if (busy && work === finchWork)
            return Response.json({
              links: finchCards.map(({ subject, membership, summary }) => ({
                subject,
                property: editionProperty,
                statement: membership.id,
                assertion: membership,
                date: work.day,
                summary,
              })),
              workReleaseCards: { state: 'available', cards: finchCards },
              freshness: { caught_up: true },
              next: null,
            });
          const edition = busy && editions[shelf.indexOf(work)];
          const assertion = {
            ...authorClaim,
            property: { id: 'schema:exampleOfWork' },
            value: { type: 'value', content: work.id },
          };
          return Response.json({
            links: edition
              ? [
                  {
                    subject: edition.id,
                    property: assertion.property.id,
                    statement: assertion.id,
                    assertion,
                    date: edition.day,
                    summary: { id: edition.id, type: edition.type, label: { value: edition.label } },
                  },
                ]
              : [],
            freshness: { caught_up: true },
            next: null,
          });
        }
        if (route === '/v1/subjects/' + work.id)
          return Response.json({
            subject: {
              ...subjects.find((subject) => subject.id === work.id),
              statements: {
                'schema:author': work === book ? [authorClaim] : [],
                'schema:datePublished': [
                  {
                    id: '0193ca00-0000-7000-8000-000000000107',
                    rank: 'normal',
                    property: { id: 'schema:datePublished' },
                    value: {
                      type: 'value',
                      content: {
                        time: '+' + work.day + 'T00:00:00Z',
                        precision: 11,
                        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
                      },
                    },
                    qualifiers: [],
                  },
                ],
              },
            },
          });
        if (route === '/v1/subjects/' + work.id + '/hostedCatalogues')
          return Response.json({ subjectId: work.id, items: [], nextCursor: null });
      }
      if (route === '/v1/subjects/' + author.id + '/links')
        return Response.json({
          links: [
            {
              subject: book.id,
              property: authorClaim.property.id,
              statement: authorClaim.id,
              assertion: authorClaim,
              summary: { id: book.id, type: book.type, label: { value: book.label } },
            },
          ],
          freshness: { caught_up: true },
          next: null,
        });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    settings();
    requests();
  };
}

export const FeedDirectory: StoryObj<typeof meta> = {
  render: () => (
    <PageStory visitor="Signed In" accountId={owner} path="/feeds" prepareFixture={() => prepareFeeds(true)} />
  ),
};

export const Activity: StoryObj<typeof meta> = {
  name: 'Order releases and retry loading more sources',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path={`/feeds/${feedId}`}
      prepareFixture={() => prepareFeeds(true)}
    />
  ),
};

const reading = (
  <PageStory
    visitor="Signed In"
    accountId={owner}
    path={`/feeds/${feedId}`}
    prepareFixture={() => prepareFeeds(true, true)}
  />
);

export const Reading: StoryObj<typeof meta> = {
  name: 'Book club · releases across many sources',
  render: () => reading,
};

export const Pagination: StoryObj<typeof meta> = {
  tags: ['interaction'],
  name: 'Book club · retry and keep reading across browsing modes',
  render: () => <FeedBrowsingMode value="pages">{reading}</FeedBrowsingMode>,
  play: async ({ canvasElement, mount }) => {
    // Simulate a second tab changing Display without writing a browser preference.
    let change!: (mode: FeedBrowsing) => void;
    function Visit() {
      const [mode, setMode] = useState<FeedBrowsing>('pages');
      useLayoutEffect(() => {
        change = setMode;
      }, []);
      return <FeedBrowsingMode value={mode}>{reading}</FeedBrowsingMode>;
    }
    await mount(<Visit />);
    const main = within(await within(canvasElement).findByRole('main'));
    const choose = async (page: number) => {
      const name = [m.search_window_next(), m.library_window_number({ page }), m.feeds_activity()].join(' · ');
      const controls = await main.findAllByRole('button', { name });
      controls.at(-1)!.focus();
      await userEvent.keyboard('{Enter}');
    };
    await choose(2);
    const second = await main.findByRole('link', { name: editions[7]!.label });
    await waitFor(() => expect(second).toHaveFocus());
    await choose(3);
    const retry = await main.findByRole('button', { name: m.library_follow_retry() });
    await waitFor(() => expect(retry).toHaveFocus());
    await expect(second).toBeInTheDocument();
    change('continuous');
    await waitFor(() =>
      expect(main.queryByRole('button', { name: (name) => name.includes(m.search_window_next()) })).toBeNull(),
    );
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const third = await main.findByRole('link', { name: editions[11]!.label });
    await waitFor(() => expect(third).toHaveFocus());
    await expect(second).toBeInTheDocument();
    change('pages');
    await waitFor(() => expect(second).not.toBeInTheDocument());
    await expect(third).toHaveFocus();
    await main.findAllByRole('button', {
      name: [m.search_window_next(), m.library_window_number({ page: 4 }), m.feeds_activity()].join(' · '),
    });
  },
};

export const MoreSources: StoryObj<typeof meta> = {
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="continuous">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  tags: ['interaction'],
  render: Activity.render!,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const button = await main.findByRole('button', { name: m.home_feed_more() });
    button.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await main.findByRole('button', { name: m.library_follow_retry() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await main.findByRole('link', { name: later.label })).toHaveFocus();
  },
};

export const Sources: StoryObj<typeof meta> = {
  name: 'Pinned feed sources',
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path={`/feeds/${feedId}?view=sources`}
      prepareFixture={() => prepareFeeds(true)}
    />
  ),
};

export const BookClub: StoryObj<typeof meta> = {
  tags: ['interaction'],
  name: 'Followed books and writers from a collection',
  render: () => (
    <PageStory visitor="Signed In" accountId={owner} path="/feeds/books" prepareFixture={() => prepareFeeds()} />
  ),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const main = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await main.findByRole('button', { name: m.curation_puck_duplicate() }));
    const editor = within(await body.findByRole('dialog', { name: m.feeds_new() }));
    const name = editor.getByRole('textbox', { name: m.library_label_name() });
    await userEvent.clear(name);
    await userEvent.type(name, 'Book club');
    const sources = within(editor.getByRole('group', { name: m.feeds_sources() }));
    const authors = sources.getByRole('checkbox', { name: m.feeds_authors() });
    await userEvent.click(authors);
    await chooseSelectOptionByName(
      sources.getByRole('combobox', { name: m.feeds_source_origin({ source: m.feeds_authors() }) }),
      m.library_following_kind_collection(),
    );
    await chooseSelectOptionByName(
      editor.getByRole('combobox', { name: m.library_collections_heading() }),
      'Writers group',
    );
    await userEvent.click(authors);
    await userEvent.click(authors);
    await expect(
      sources.getByRole('combobox', { name: m.feeds_source_origin({ source: m.feeds_books() }) }),
    ).toHaveTextContent(m.library_following_heading());
    await editor.findByRole('link', { name: /Writers group/ });
    await userEvent.click(editor.getByRole('button', { name: m.library_copy_save() }));
    await main.findByRole('heading', { name: 'Book club', level: 1 });
    const reopen = main.getByRole('button', { name: m.library_collection_edit() });
    await userEvent.click(reopen);
    await body.findByRole('dialog', { name: m.feeds_edit() });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(reopen).toHaveFocus());
    expect(readingPageFixture()?.current().sidebar?.feeds).toMatchObject([
      { title: 'Book club', pinned: true, collectionId, collectionSources: ['authors'], sources: ['books', 'authors'] },
    ]);
    const release = (await main.findByRole('heading', { name: book.label })).closest('li')!;
    await expect(within(release).getByRole('link', { name: author.label })).toBeVisible();
    await expect(release).toHaveTextContent(m.realm_question_author());
    await userEvent.click(await main.findByRole('tab', { name: m.feeds_sources() }));
    const tab = within(await within(canvasElement).findByRole('tabpanel', { name: m.feeds_sources() }));
    for (const { label, id } of [author, book]) {
      const link = await tab.findByRole('link', { name: new RegExp(label) });
      await expect(link).toHaveTextContent(
        id === author.id ? m.feeds_selected_collection() : m.library_following_heading(),
      );
      await expect(link.getAttribute('href')).toContain('/subjects/' + id + '/');
    }
  },
};
