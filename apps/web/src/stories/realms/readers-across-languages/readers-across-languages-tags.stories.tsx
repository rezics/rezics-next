import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  japaneseConcept,
  pagingNotes,
  prepareTagPaging,
  prepareTagSuggestions,
  tagSuggestionQueries,
  translationTag,
} from '../../../kernel/fake/realm-discovery';
import { interfaceRealmAddress, interfaceRealmId } from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { websiteSignInHref } from '../../../session/return-target';
import { threadLocation } from '../../../threads/thread-href';
import { PageStory, pageReady, type PageStoryContext } from '../../page';

const tagsPath = `/realms/${interfaceRealmId}?view=tags`;
const selectedPath = `${tagsPath}&tag=${translationTag.id}`;
const meta = {
  title: 'Realms/Realm - Readers Across Languages/Tags',
  id: 'realms-readers-across-languages-tags',
  parameters: { layout: 'fullscreen', admitted: ['realm_thread_tags'] },
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={tagsPath} prepareFixture={prepareTagSuggestions} />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function directory(context: { canvasElement: HTMLElement }, admitted = true) {
  await pageReady(context);
  const main = within(within(context.canvasElement).getByRole('main'));
  if (admitted) await main.findByRole('link', { name: translationTag.name });
  else await main.findByText(m.realm_tags_unavailable());
  return within(main.getByRole('region', { name: m.subject_tags() }));
}

export const Directory: Story = {
  play: async (context) => {
    const tags = await directory(context);
    const translation = await tags.findByRole('link', { name: translationTag.name });
    await expect(translation).toHaveAccessibleDescription(m.realm_tags_minimum_topic_count({ count: '2' }));
    await expect(tags.getByRole('link', { name: 'Monthly reading' })).toHaveAccessibleDescription(
      m.rw_discover_one_topic(),
    );
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('searchbox', { name: m.realm_tags_filter_names() })).toBeVisible();
    await expect(tags.queryByRole('searchbox')).toBeNull();
    await expect(tags.queryByRole('button', { name: m.rwtagfind_more() })).toBeNull();
    const rows = tags.getAllByRole('listitem');
    await expect(rows).toHaveLength(6);
    const first = rows[0]!.getBoundingClientRect();
    const second = rows[1]!.getBoundingClientRect();
    const third = rows[2]!.getBoundingClientRect();
    await expect(first.height).toBeGreaterThanOrEqual(44);
    await expect(third.top).toBeGreaterThan(first.top);
    if (window.innerWidth <= 390) await expect(second.top).toBeGreaterThan(first.top);
    if (window.innerWidth >= 1280) await expect(second.top).toBe(first.top);
    await expect(tags.getByRole('link', { name: m.rw_discovery_qa_next() })).toBeVisible();
  },
};

export const Selected: Story = {
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={selectedPath} />,
};

export const BrowseTaggedDiscussions: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={tagsPath} onReady={capture} />,
  play: async (context) => {
    const tags = await directory(context);
    const tag = await tags.findByRole('link', { name: translationTag.name });
    await expect(tag).toHaveAttribute('href', expect.stringContaining(`?view=tags&tag=${translationTag.id}`));
    tag.focus();
    await userEvent.keyboard('{Enter}');
    const canvas = within(context.canvasElement);
    const results = within(await canvas.findByRole('region', { name: translationTag.name }));
    await waitFor(() => expect(results.getByRole('heading', { level: 2, name: translationTag.name })).toHaveFocus());
    await expect(results.getByRole('link', { name: m.rw_discover_concept() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/subjects/${translationTag.id}/`),
    );
    await expect(canvas.getByRole('link', { name: translationTag.name })).toHaveAttribute('aria-current', 'true');
    await userEvent.click(canvas.getByRole('link', { name: m.rw_discovery_qa_next() }));
    await expect(await canvas.findByRole('link', { name: 'Annotated editions' })).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('heading', { level: 2, name: m.realm_tags_switch() })).toHaveFocus());
    await expect(canvas.getByRole('link', { name: m.rw_discovery_qa_back() })).toHaveAttribute(
      'href',
      expect.stringContaining('?view=tags&tagCursor=more_tags'),
    );
    await expect(canvas.getByRole('link', { name: m.rw_discovery_qa_first() })).toHaveAttribute(
      'href',
      expect.stringContaining(`?view=tags&tag=${translationTag.id}`),
    );
    const search = () => canvas.findByRole('searchbox', { name: m.realm_tags_filter_titles() });
    const original = visit!.router.state.location.publicHref;
    await userEvent.type(await search(), 'compare{Enter}');
    const selected = translationTag.discussions[1]!;
    const title = selected.title ?? m.threads_untitled();
    await waitFor(() => expect(canvas.queryByRole('link', { name: translationTag.discussions[0]!.title! })).toBeNull());
    await expect(visit!.router.state.location.publicHref).toBe(original);
    const topic = canvas.getByRole('link', { name: title });
    await expect(topic).toHaveAttribute('href', threadLocation(getLocale(), selected));
    await userEvent.click(topic);
    await expect(await canvas.findByRole('heading', { level: 1, name: title })).toBeVisible();
    visit!.router.history.back();
    await waitFor(() => expect(canvas.getByRole('link', { name: title })).toHaveFocus());
    await expect(await search()).toHaveValue('compare');
    await expect(visit!.router.state.location.publicHref).toBe(original);
    await expect(canvas.getByRole('heading', { level: 2, name: translationTag.name })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Annotated editions' })).toBeVisible();
  },
};

const directoryPath = `/realms/by-address/${interfaceRealmAddress}?view=tags`;
const laterWindow = `${directoryPath}&tagCursor=more_tags`;
let visit: PageStoryContext | undefined;

function capture(context: PageStoryContext) {
  visit = context;
  return () => {
    if (visit === context) visit = undefined;
  };
}

async function activate(element: HTMLElement) {
  element.focus();
  await expect(element).toHaveFocus();
  await userEvent.keyboard('{Enter}');
}

export const LaterTagPage: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={laterWindow} prepareFixture={prepareTagSuggestions} />
  ),
};

export const DiscoverBeyondThisWindow: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={laterWindow}
      prepareFixture={prepareTagSuggestions}
      onReady={capture}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const original = `/${getLocale()}${laterWindow}`;
    const queries: string[] = [];
    const windowReady = async () => {
      await expect(await view.findByRole('link', { name: 'Annotated editions' })).toBeVisible();
      const tags = within(view.getByRole('region', { name: m.subject_tags() }));
      await expect(tags.getByRole('link', { name: m.rw_discovery_qa_first() })).toHaveAttribute(
        'href',
        `/${getLocale()}${directoryPath}`,
      );
      await expect(visit?.router.state.location.publicHref).toBe(original);
      return view.findByRole('searchbox', { name: m.realm_tags_filter_names() });
    };

    let filter = await windowReady();
    for (const concept of [translationTag, japaneseConcept]) {
      await userEvent.type(filter, concept.name);
      await userEvent.keyboard('{Enter}');
      await expect(await view.findByText(m.rwtagfind_local())).toBeVisible();
      await expect(view.queryByRole('link', { name: 'Annotated editions' })).toBeNull();
      await expect(view.queryByRole('link', { name: concept.name })).toBeNull();
      await expect(tagSuggestionQueries()).toEqual(queries);
      await activate(view.getByRole('button', { name: m.rwtagfind_more() }));
      const suggestion = await view.findByRole('link', { name: concept.name });
      queries.push(concept.name);
      await expect(tagSuggestionQueries()).toEqual(queries);
      await expect(view.queryByText('Japanese paperback')).toBeNull();
      const selected = `/${getLocale()}${directoryPath}&tag=${concept.id}&tagCursor=more_tags`;
      await expect(suggestion).toHaveAttribute('href', selected);
      await expect(visit?.router.state.location.publicHref).toBe(original);
      await activate(suggestion);

      if (concept === translationTag) {
        const results = within(await view.findByRole('region', { name: concept.name }));
        await waitFor(() => expect(results.getByRole('heading', { level: 2, name: concept.name })).toHaveFocus());
        const discussion = translationTag.discussions[0]!;
        await expect(results.getByRole('link', { name: discussion.title ?? m.threads_untitled() })).toHaveAttribute(
          'href',
          threadLocation(getLocale(), discussion),
        );
      } else {
        const empty = await view.findByText(m.realm_tags_no_discussions());
        await expect(empty).toHaveAttribute('role', 'status');
        await waitFor(() => expect(empty).toHaveFocus());
        await expect(view.queryByRole('link', { name: m.rw_discover_concept() })).toBeNull();
        await expect(view.queryByRole('region', { name: translationTag.name })).toBeNull();
        await expect(view.queryByRole('heading', { name: m.realm_tags_switch() })).toBeNull();
      }
      await expect(visit?.router.state.location.publicHref).toBe(selected);
      const back = view.getByRole('link', { name: m.rw_discovery_qa_back() });
      await expect(back).toHaveAttribute('href', original);
      await activate(back);
      await waitFor(() => expect(view.getByRole('heading', { level: 2, name: m.subject_tags() })).toHaveFocus());
      filter = await windowReady();
      await expect(filter).toHaveValue('');
      await expect(view.queryByRole('link', { name: m.rw_discovery_qa_back() })).toBeNull();
      await expect(view.queryByText(m.realm_tags_no_discussions())).toBeNull();
      await expect(tagSuggestionQueries()).toEqual(queries);
    }
  },
};

export const PageTagsAndDiscussionsIndependently: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={directoryPath}
      prepareFixture={prepareTagPaging}
      onReady={capture}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const locale = getLocale();
    const base = `/${locale}${directoryPath}&tag=${pagingNotes.id}`;
    const tagWindows = {
      1: { query: '', name: pagingNotes.name },
      2: { query: '&tagCursor=more_tags', name: translationTag.name },
      3: { query: '&tagCursor=last_tags', name: 'Annotated editions' },
    };
    const results = { 1: '', 2: '&threadCursor=more_topics', 3: '&threadCursor=last_topics' };
    type Page = 1 | 2 | 3;
    const href = (tagPage: Page, topicPage: Page) => base + tagWindows[tagPage].query + results[topicPage];
    const tags = () => within(view.getByRole('region', { name: m.realm_tags_switch() }));
    const discussions = () => within(view.getByRole('region', { name: pagingNotes.name }));

    async function open(link: HTMLElement, tagPage: Page, topicPage: Page, focus: 'tags' | 'results') {
      const destination = href(tagPage, topicPage);
      await expect(link).toHaveAttribute('href', destination);
      await activate(link);
      await waitFor(() => expect(visit?.router.state.location.publicHref).toBe(destination));
      const name = focus === 'tags' ? m.realm_tags_switch() : pagingNotes.name;
      await waitFor(() => expect(view.getByRole('heading', { level: 2, name })).toHaveFocus());
      const list = tags();
      const selected = discussions();
      await expect(list.getByRole('link', { name: tagWindows[tagPage].name })).toBeVisible();
      const discussion = pagingNotes.discussions[topicPage - 1]!;
      const title = discussion.title ?? m.threads_untitled();
      const topics = within(selected.getByRole('list', { name: pagingNotes.name }));
      await expect(topics.getAllByRole('listitem')).toHaveLength(1);
      await expect(topics.getByRole('link', { name: title })).toHaveAttribute(
        'href',
        threadLocation(locale, discussion),
      );

      if (tagPage > 1) {
        await expect(list.getByRole('link', { name: m.rw_discovery_qa_first() })).toHaveAttribute(
          'href',
          href(1, topicPage),
        );
      } else {
        await expect(list.queryByRole('link', { name: m.rw_discovery_qa_first() })).toBeNull();
      }
      if (tagPage === 3) {
        await expect(list.queryByRole('link', { name: m.rw_discovery_qa_next() })).toBeNull();
        await expect(list.getByRole('link', { name: m.rwtagprev_tags() })).toHaveAttribute('href', href(2, topicPage));
      } else {
        await expect(list.queryByRole('link', { name: m.rwtagprev_tags() })).toBeNull();
      }
      if (topicPage > 1) {
        await expect(selected.getByRole('link', { name: m.subject_discussion_first_page() })).toHaveAttribute(
          'href',
          href(tagPage, 1),
        );
      } else {
        await expect(selected.queryByRole('link', { name: m.subject_discussion_first_page() })).toBeNull();
      }
      if (topicPage === 3) {
        await expect(selected.queryByRole('link', { name: m.threads_next_page() })).toBeNull();
        await expect(selected.getByRole('link', { name: m.rwtagprev_results() })).toHaveAttribute(
          'href',
          href(tagPage, 2),
        );
      } else {
        await expect(selected.queryByRole('link', { name: m.rwtagprev_results() })).toBeNull();
      }
    }

    await open(await view.findByRole('link', { name: pagingNotes.name }), 1, 1, 'results');
    await open(tags().getByRole('link', { name: m.rw_discovery_qa_next() }), 2, 1, 'tags');
    await open(discussions().getByRole('link', { name: m.threads_next_page() }), 2, 2, 'results');
    await open(tags().getByRole('link', { name: m.rw_discovery_qa_next() }), 3, 2, 'tags');
    await open(discussions().getByRole('link', { name: m.threads_next_page() }), 3, 3, 'results');
    await open(tags().getByRole('link', { name: m.rwtagprev_tags() }), 2, 3, 'tags');
    await open(discussions().getByRole('link', { name: m.rwtagprev_results() }), 2, 2, 'results');
    await open(tags().getByRole('link', { name: m.rw_discovery_qa_first() }), 1, 2, 'tags');
    await open(discussions().getByRole('link', { name: m.subject_discussion_first_page() }), 1, 1, 'results');
    await expect(tags().getByRole('link', { name: pagingNotes.name })).toHaveAttribute('aria-current', 'true');
  },
};

const laterNotes = `${directoryPath}&tag=${pagingNotes.id}&tagCursor=more_tags&threadCursor=more_topics`;

export const LaterTaggedDiscussions: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={laterNotes}
      prepareFixture={prepareTagPaging}
      onReady={capture}
    />
  ),
};

export const SwitchTagAndReturn: Story = {
  ...LaterTaggedDiscussions,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const locale = getLocale();
    const search = () => view.getByRole('searchbox', { name: m.realm_tags_filter_titles() });
    const switcher = () => within(view.getByRole('region', { name: m.realm_tags_switch() }));
    const translation = () => switcher().getByRole('link', { name: translationTag.name });
    const count = m.realm_tags_minimum_topic_count({ count: '2' });
    const hint = m.realm_tags_switch_hint({ name: pagingNotes.name });
    const target = `/${locale}${directoryPath}&tag=${translationTag.id}&tagCursor=more_tags`;

    await view.findByRole('region', { name: pagingNotes.name });
    await userEvent.type(search(), 'compare{Enter}');
    await expect(await view.findByText('compare')).toBeVisible();
    await expect(switcher().queryByRole('link', { name: pagingNotes.name })).toBeNull();
    await expect(switcher().getByText(hint)).toBeVisible();
    await expect(translation()).toHaveAccessibleDescription(`${count} ${hint}`);
    await expect(translation()).toHaveAttribute('href', target);
    await activate(translation());

    await waitFor(() => expect(view.getByRole('heading', { name: translationTag.name })).toHaveFocus());
    await expect(visit?.router.state.location.publicHref).toBe(target);
    await expect(search()).toHaveValue('');
    await expect(view.getByRole('link', { name: translationTag.discussions[0]!.title! })).toBeVisible();
    await expect(translation()).toHaveAccessibleDescription(count);
    await expect(view.getByRole('link', { name: m.rw_discovery_qa_back() })).toHaveAttribute(
      'href',
      `/${locale}${laterWindow}`,
    );

    visit!.router.history.back();
    await waitFor(() => expect(translation()).toHaveFocus());
    await expect(visit?.router.state.location.publicHref).toBe(`/${locale}${laterNotes}`);
    await expect(search()).toHaveValue('compare');
    await expect(switcher().getByText(hint)).toBeVisible();
  },
};

export const ExpiredSelection: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`${selectedPath}&threadCursor=expired`} />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const restart = await view.findByRole('link', { name: m.realm_shelf_restart() });
    await expect(view.queryByRole('searchbox', { name: m.realm_tags_filter_names() })).toBeNull();
    await expect(restart).toHaveAttribute('href', expect.stringContaining(`?view=tags&tag=${translationTag.id}`));
    await userEvent.click(restart);
    await expect(await view.findByRole('region', { name: translationTag.name })).toBeVisible();
  },
};

export const SignedOutSelection: Story = {
  parameters: { admitted: [] },
  render: () => <PageStory visitor="Signed Out" path={selectedPath} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const signIn = await canvas.findByRole('link', { name: m.rw_discover_sign_in() });
    await expect(canvas.queryByRole('searchbox', { name: m.realm_tags_filter_names() })).toBeNull();
    const home = `/${getLocale()}/realms/by-address/${interfaceRealmAddress}`;
    await expect(signIn).toHaveAttribute('href', websiteSignInHref(`${home}?view=tags&tag=${translationTag.id}`));
    await expect(canvas.queryByText(translationTag.name)).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.rw_discover_concept() })).toBeNull();
  },
};

export const WithoutGrant: Story = {
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={selectedPath} />,
  parameters: { admitted: [] },
  play: async (context) => {
    const tags = await directory(context, false);
    await expect(await tags.findByText(m.realm_tags_unavailable())).toBeVisible();
    await expect(
      within(context.canvasElement).queryByRole('searchbox', { name: m.realm_tags_filter_names() }),
    ).toBeNull();
    await expect(tags.queryByRole('link', { name: translationTag.name })).toBeNull();
    await expect(within(context.canvasElement).queryByRole('region', { name: translationTag.name })).toBeNull();
  },
};
