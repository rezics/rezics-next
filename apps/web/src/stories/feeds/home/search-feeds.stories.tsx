import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { fantasyBookCondition } from '../../../kernel/fake/search-link';
import { defaultSidebar } from '../../../shell/sidebar-model';
import {
  prepareRoutedReadingFixture,
  readingFixture,
  readingPageFixture,
} from '../../../kernel/fake/settings-preferences-reading';
import { useCallback, useRef } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { readSearchFeedQuery } from '../../../feeds/search-query';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { PageStory, type PageStoryContext } from '../../page';
import {
  almanacCatalogue,
  almanacQuery,
  ericWork,
  siege,
  stargazing,
  warfare,
} from '../../discover/search/glass-almanac';

const meta = {
  title: 'Feeds/Home/Search feeds',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

function prepare(catalogue?: typeof almanacCatalogue) {
  const requests = prepareStoryServerRequests();
  const preferences = prepareRoutedReadingFixture(discussionReaderId);
  selectBookListReview(catalogue ? { catalogue } : 'large');
  return () => {
    selectBookListReview(undefined, false);
    preferences();
    requests();
  };
}

function prepareLarge() {
  return prepare();
}

function member(query: Record<string, string>) {
  return (
    <PageStory
      visitor="Signed In"
      path={`/search?${new URLSearchParams(query)}`}
      accountId={discussionReaderId}
      prepareSessionOnEntry
      prepareFixture={prepareLarge}
    />
  );
}

export const Advanced: StoryObj<typeof meta> = {
  name: 'Save, read and refine a Book search',
  render: () => member({ condition: JSON.stringify(fantasyBookCondition), language: 'en' }),
};

export const Refine: StoryObj<typeof meta> = {
  name: 'Interpret an exclusion before saving',
  render: () => member({ q: '我想看点建筑，但不要二次元', syntax: 'advanced' }),
};

export const Spelling: StoryObj<typeof meta> = {
  name: 'Correct a Book title and keep its filters',
  render: () => member({ q: 'The Atlas of Quiet Harbuors', type: 'schema:Book', syntax: 'advanced' }),
};

const closed = {
  id: '0193ca00-0000-7000-8000-000000000107',
  title: 'Club reading',
  pinned: true,
  query: new URLSearchParams({
    filter: JSON.stringify({ collection: { id: '0193ca00-0000-7000-8000-000000000111' } }),
    q: 'Mira closed',
  }).toString(),
};

function prepareClosed() {
  const requests = prepareStoryServerRequests();
  const preferences = prepareRoutedReadingFixture(
    discussionReaderId,
    readingFixture('default', {
      sidebar: { ...defaultSidebar, feedTabs: ['home', 'following', closed.id], searchFeeds: [closed] },
    }),
  );
  return () => {
    preferences();
    requests();
  };
}

export const Closed: StoryObj<typeof meta> = {
  name: 'Reopen a closed Collection search',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/feeds/${closed.id}`}
      accountId={discussionReaderId}
      prepareSessionOnEntry
      prepareFixture={prepareClosed}
    />
  ),
};

const tag = ({ id, scheme }: typeof stargazing) => ({
  statement: { property: 'schema:keywords', in: [id], concept: { scheme: scheme.id } },
});
const condition = { and: [tag(stargazing), { not: tag(warfare) }] };
const ranges = {
  'rezics:characterCount': { type: 'quantity', unit: '1', gte: '800000', lte: '1200000' },
  'rezics:chapterCount': { type: 'quantity', unit: '1', gte: '101' },
};
const query = new URLSearchParams({
  type: 'schema:Book',
  q: almanacQuery,
  condition: JSON.stringify(condition),
  ...Object.fromEntries(Object.entries(ranges).map(([key, value]) => ['r.' + key, JSON.stringify(value)])),
});
query.append('language', 'zh-Hans');
query.append('language', 'en');

const visits = new WeakMap<HTMLElement, PageStoryContext>();
function prepareAlmanac() {
  return prepare(almanacCatalogue);
}

function AlmanacVisit() {
  const host = useRef<HTMLDivElement>(null);
  const capture = useCallback((context: PageStoryContext) => {
    const element = host.current;
    if (!element) return;
    visits.set(element, context);
    return () => visits.delete(element);
  }, []);
  return (
    <div ref={host} data-almanac-visit>
      <PageStory
        visitor="Signed In"
        path={'/search?' + query}
        accountId={discussionReaderId}
        prepareSessionOnEntry
        prepareFixture={prepareAlmanac}
        onReady={capture}
      />
    </div>
  );
}

export const SavedAlmanac: StoryObj<typeof meta> = {
  name: 'Save an empty Book search and return when a Work qualifies',
  globals: { locale: 'en' },
  tags: ['interaction'],
  render: () => <AlmanacVisit />,
  play: async ({ canvas, canvasElement, userEvent, step }) => {
    const page = within(canvasElement.ownerDocument.body);
    const name = 'Night reading';
    const options = () => canvas.findByText(m.search_context_about(), { selector: 'summary' });
    const empty = () => canvas.findByRole('heading', { name: m.search_no_results() });
    const check = async (element: HTMLElement) => {
      await waitFor(() => {
        expect(element).toHaveTextContent(m.search_book_tag_required({ tag: 'Stargazing · Almanac themes' }));
        expect(element).toHaveTextContent(m.search_book_tag_excluded({ tag: 'Warfare · Almanac themes' }));
        expect(element).toHaveTextContent(m.search_book_characters() + ' 800,000–1,200,000');
        expect(element).toHaveTextContent(m.search_book_chapters() + ' ≥ 101');
      });
    };
    await step('Discard 102 chapters before saving the empty search', async () => {
      await empty();
      await userEvent.click(
        await canvas.findByRole('button', { name: (label) => label.includes(m.search_book_length_tags()) }),
      );
      await userEvent.click(
        await within(await page.findByRole('dialog')).findByRole('button', { name: m.search_advanced_filters() }),
      );
      const min = await page.findByRole('textbox', { name: m.search_book_chapters() + ' · ' + m.search_book_min() });
      await userEvent.clear(min);
      await userEvent.type(min, '102');
      await userEvent.click(page.getByRole('button', { name: m.search_filter_revert_action() }));
      await userEvent.keyboard('{Escape}');
      await userEvent.click(await options());
      await userEvent.click(await canvas.findByRole('button', { name: m.feeds_search_save() }));
      const dialog = await page.findByRole('dialog', { name: m.feeds_search_save() });
      await check(dialog);
      const input = within(dialog).getByRole('textbox', { name: m.library_label_name() });
      await userEvent.clear(input);
      await userEvent.type(input, name);
      await userEvent.click(within(dialog).getByRole('button', { name: m.library_copy_save() }));
      await canvas.findByRole('heading', { name });
      await empty();
      const stored = readingPageFixture()
        ?.current()
        .sidebar?.searchFeeds?.find((feed) => feed.title === name);
      await expect(readSearchFeedQuery(stored!.query)).toMatchObject({
        query: almanacQuery,
        type: 'schema:Book',
        condition,
        ranges,
        languages: ['zh-Hans', 'en'],
        sort: undefined,
        cursor: undefined,
      });
    });

    const updated = almanacCatalogue.map((book) => (book === ericWork ? { ...book, chapters: 101 } : book));
    await step('Leave and reopen the named search after Eric’s Work gains its own chapter count', async () => {
      const main = within(canvas.getByRole('main'));
      await userEvent.click(main.getByRole('link', { name: m.feeds_title() }));
      await canvas.findByRole('heading', { name: m.feeds_search_heading() });
      selectBookListReview({ catalogue: updated });
      await userEvent.click(within(canvas.getByRole('main')).getByRole('link', { name }));
      await canvas.findByRole('heading', { name });
      const summary = await options();
      await userEvent.click(summary);
      await check(summary.closest('details')!);
      await userEvent.click(summary);
    });

    await step('Compare public namesakes and inspect an unavailable label without changing the search', async () => {
      const summary = await options();
      const changeLabels = async (label: string) => {
        selectBookListReview({
          catalogue: updated.map((book) =>
            book === siege ? { ...siege, keywords: [stargazing, { ...warfare, label }] } : book,
          ),
        });
        await userEvent.click(summary);
        return summary.closest('details')!;
      };
      const both = await changeLabels(stargazing.label);
      await waitFor(() => {
        expect(both).toHaveTextContent(
          m.search_book_tag_required({ tag: stargazing.label + ' · ' + shortenIdentifier(stargazing.id) }),
        );
        expect(both).toHaveTextContent(
          m.search_book_tag_excluded({ tag: stargazing.label + ' · ' + shortenIdentifier(warfare.id) }),
        );
      });
      await userEvent.click(summary);
      const missing = await changeLabels('');
      await waitFor(() => {
        expect(missing).toHaveTextContent(m.search_book_tag_required({ tag: 'Stargazing · Almanac themes' }));
        expect(missing).toHaveTextContent(
          m.search_book_tag_excluded({ tag: shortenIdentifier(warfare.id) + ' · Almanac themes' }),
        );
      });
      await userEvent.click(summary);
      selectBookListReview({ catalogue: updated });
    });

    await step('Open the one matching Work and return to its link', async () => {
      const { router } = visits.get(canvasElement.querySelector<HTMLElement>('[data-almanac-visit]')!)!;
      const href = router.state.location.publicHref;
      const eric = () =>
        waitFor(() => {
          const links = canvasElement.querySelectorAll<HTMLAnchorElement>(
            '[data-search-feed] a[data-slot="list-row-link"]',
          );
          expect(links).toHaveLength(1);
          expect(links[0]!.href).toContain('/subjects/' + ericWork.id + '/');
          return links[0]!;
        });
      await userEvent.click(await eric());
      await canvas.findByRole('heading', { level: 1, name: ericWork.labels.en });
      router.history.back();
      const link = await eric();
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(href);
        expect(link).toHaveFocus();
      });
    });
  },
};
