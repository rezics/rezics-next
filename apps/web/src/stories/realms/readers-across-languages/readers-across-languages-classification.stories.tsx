import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  japaneseConcept,
  linkedModel,
  pagingNotes,
  prepareSubjectVisit,
  prepareSubjectSuggestions,
  subjectSuggestionQueries,
  translationConcept,
} from '../../../kernel/fake/realm-discovery';
import {
  interfaceRealmAddress,
  interfaceRealmId,
  participationAccountId,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { websiteSignInHref } from '../../../session/return-target';
import { threadLocation } from '../../../threads/thread-href';
import { PageStory, pageReady, type PageStoryContext } from '../../page';

const member = { visitor: 'Signed In', credentialMode: 'session', accountId: participationAccountId } as const;
const sparseModel = () => prepareSubjectVisit('sparse');
const prepareSubjectPaging = () => prepareSubjectVisit('paging');
const interruptDirectory = () => prepareSubjectVisit('unavailable');

function discussionLocation(discussion: Parameters<typeof threadLocation>[1], directory: string) {
  const locale = getLocale();
  const origin = `/${locale}/realms/${interfaceRealmId}${new URL(directory, 'https://rezics.invalid').search}`;
  return threadLocation(locale, discussion, undefined, undefined, undefined, origin);
}

const typesPath = `/realms/${interfaceRealmId}?view=classification`;
const conceptsPath = `${typesPath}&type=skos%3AConcept`;
const selectedPath = `${conceptsPath}&subject=${translationConcept.id}`;
const meta = {
  title: 'Realms/Realm - Readers Across Languages/Classification',
  id: 'realms-readers-across-languages-classification',
  parameters: { layout: 'fullscreen', admitted: ['realm.discussion_subjects', 'realm.discussion_classifications'] },
  render: () => <PageStory {...member} path={conceptsPath} prepareFixture={prepareSubjectSuggestions} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function directory(context: { canvasElement: HTMLElement }, admitted = true) {
  await pageReady(context);
  const main = within(within(context.canvasElement).getByRole('main'));
  if (admitted) await main.findByRole('link', { name: translationConcept.name });
  else await main.findByText(m.realm_linked_unavailable());
  return within(main.getByRole('region', { name: m.realm_linked_subjects() }));
}

export const Types: Story = {
  render: () => <PageStory {...member} path={typesPath} />,
};

export const BrowseModel: Story = {
  render: () => <PageStory {...member} path={typesPath} prepareFixture={sparseModel} />,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const type = await waitFor(() => {
      const link = context.canvasElement.querySelector<HTMLAnchorElement>('a[href$="type=rezics%3AAIModel"]');
      if (!link) throw new Error('Missing model type');
      return link;
    });
    await activate(type);
    const model = await view.findByRole('link', { name: linkedModel.name });
    await activate(model);
    const discussions = within(await view.findByRole('region', { name: linkedModel.name }));
    for (const row of linkedModel.discussions) {
      const result = discussions.getByRole('link', { name: row.title! });
      await expect(result).toBeVisible();
      await expect(
        new URL(result.getAttribute('href')!, 'https://rezics.invalid').searchParams.get('placeReturn'),
      ).toContain('threadCursor=');
    }
    await activate(view.getByRole('link', { name: m.realm_linked_directory_back() }));
    await waitFor(() => expect(view.getByRole('link', { name: linkedModel.name })).toHaveFocus());
    await activate(view.getByRole('link', { name: m.library_subject_chooser_all_types() }));
    await expect(await view.findByRole('list', { name: m.library_subject_chooser_all_types() })).toBeVisible();
  },
};

export const Directory: Story = {
  play: async (context) => {
    const directoryView = await directory(context);
    const translation = await directoryView.findByRole('link', { name: translationConcept.name });
    await expect(translation).toHaveAccessibleDescription(m.realm_linked_minimum_topic_count({ count: '2' }));
    await expect(directoryView.getByRole('link', { name: 'Monthly reading' })).toHaveAccessibleDescription(
      m.rw_discover_one_topic(),
    );
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('searchbox', { name: m.realm_linked_filter_names() })).toBeVisible();
    await expect(directoryView.queryByRole('searchbox')).toBeNull();
    await expect(directoryView.queryByRole('button', { name: m.realm_linked_lookup_more() })).toBeNull();
    const rows = directoryView.getAllByRole('listitem');
    await expect(rows).toHaveLength(6);
    const first = rows[0]!.getBoundingClientRect();
    const second = rows[1]!.getBoundingClientRect();
    const third = rows[2]!.getBoundingClientRect();
    await expect(first.height).toBeGreaterThanOrEqual(44);
    await expect(third.top).toBeGreaterThan(first.top);
    if (window.innerWidth <= 390) await expect(second.top).toBeGreaterThan(first.top);
    if (window.innerWidth >= 1280) await expect(second.top).toBe(first.top);
    await expect(directoryView.getByRole('link', { name: visitedPageName('next') })).toBeVisible();
  },
};

export const Selected: Story = {
  render: () => <PageStory {...member} path={selectedPath} />,
};

export const BrowseLinkedDiscussions: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory {...member} path={conceptsPath} onReady={capture} />,
  play: async (context) => {
    const directoryView = await directory(context);
    const choice = await directoryView.findByRole('link', { name: translationConcept.name });
    await expect(choice).toHaveAttribute(
      'href',
      expect.stringContaining(`?view=classification&type=skos%3AConcept&subject=${translationConcept.id}`),
    );
    choice.focus();
    await userEvent.keyboard('{Enter}');
    const canvas = within(context.canvasElement);
    const results = within(await canvas.findByRole('region', { name: translationConcept.name }));
    await waitFor(() =>
      expect(results.getByRole('heading', { level: 2, name: translationConcept.name })).toHaveFocus(),
    );
    await expect(
      results.getAllByRole('link').find((link) => link.dataset.historyReturnKey === 'subject'),
    ).toHaveAttribute('href', expect.stringContaining(`/subjects/${translationConcept.id}/`));
    await expect(canvas.getByRole('link', { name: translationConcept.name })).toHaveAttribute('aria-current', 'true');
    await userEvent.click(canvas.getByRole('link', { name: visitedPageName('next') }));
    await expect(await canvas.findByRole('link', { name: 'Annotated editions' })).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('heading', { level: 2, name: m.realm_linked_switch() })).toHaveFocus());
    await expect(canvas.getByRole('link', { name: m.realm_linked_directory_back() })).toHaveAttribute(
      'href',
      expect.stringContaining('?view=classification&type=skos%3AConcept&directoryCursor=more_subjects'),
    );
    await expect(canvas.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
      'href',
      expect.stringContaining(`?view=classification&type=skos%3AConcept&subject=${translationConcept.id}`),
    );
    const search = () => canvas.findByRole('searchbox', { name: m.realm_linked_filter_titles() });
    const original = visit!.router.state.location.publicHref;
    await userEvent.type(await search(), 'compare{Enter}');
    const selected = translationConcept.discussions[1]!;
    const title = selected.title ?? m.threads_untitled();
    await waitFor(() =>
      expect(canvas.queryByRole('link', { name: translationConcept.discussions[0]!.title! })).toBeNull(),
    );
    await expect(visit!.router.state.location.publicHref).toBe(original);
    const topic = canvas.getByRole('link', { name: title });
    await expect(topic).toHaveAttribute('href', discussionLocation(selected, original));
    await userEvent.click(topic);
    await expect(await canvas.findByRole('heading', { level: 1, name: title })).toBeVisible();
    visit!.router.history.back();
    await waitFor(() => expect(canvas.getByRole('link', { name: title })).toHaveFocus());
    await expect(await search()).toHaveValue('compare');
    await expect(visit!.router.state.location.publicHref).toBe(original);
    await expect(canvas.getByRole('heading', { level: 2, name: translationConcept.name })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Annotated editions' })).toBeVisible();
  },
};

const directoryPath = `/realms/by-address/${interfaceRealmAddress}?view=classification&type=skos%3AConcept`;
const laterWindow = `${directoryPath}&directoryCursor=more_subjects`;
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

export const LaterSubjectPage: Story = {
  render: () => <PageStory {...member} path={laterWindow} prepareFixture={prepareSubjectSuggestions} />,
};

export const DiscoverBeyondThisWindow: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory {...member} path={laterWindow} prepareFixture={prepareSubjectSuggestions} onReady={capture} />
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const original = `/${getLocale()}${laterWindow}`;
    const queries: string[] = [];
    const windowReady = async () => {
      await expect(await view.findByRole('link', { name: 'Annotated editions' })).toBeVisible();
      const directoryView = within(view.getByRole('region', { name: m.realm_linked_subjects() }));
      await expect(directoryView.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
        'href',
        `/${getLocale()}${directoryPath}`,
      );
      await expect(visit?.router.state.location.publicHref).toBe(original);
      return view.findByRole('searchbox', { name: m.realm_linked_filter_names() });
    };

    let filter = await windowReady();
    for (const concept of [translationConcept, japaneseConcept]) {
      await userEvent.type(filter, concept.name);
      await userEvent.keyboard('{Enter}');
      await expect(await view.findByText(m.realm_linked_lookup_local())).toBeVisible();
      await expect(view.queryByRole('link', { name: 'Annotated editions' })).toBeNull();
      await expect(view.queryByRole('link', { name: concept.name })).toBeNull();
      await expect(subjectSuggestionQueries()).toEqual(queries);
      await activate(view.getByRole('button', { name: m.realm_linked_lookup_more() }));
      const suggestion = await view.findByRole('link', { name: concept.name });
      queries.push(concept.name);
      await expect(subjectSuggestionQueries()).toEqual(queries);
      await expect(view.queryByText('Japanese paperback')).toBeNull();
      const selected = `/${getLocale()}${directoryPath}&subject=${concept.id}&directoryCursor=more_subjects`;
      await expect(suggestion).toHaveAttribute('href', selected);
      await expect(visit?.router.state.location.publicHref).toBe(original);
      await activate(suggestion);

      if (concept === translationConcept) {
        const results = within(await view.findByRole('region', { name: concept.name }));
        await waitFor(() => expect(results.getByRole('heading', { level: 2, name: concept.name })).toHaveFocus());
        const discussion = translationConcept.discussions[0]!;
        await expect(results.getByRole('link', { name: discussion.title ?? m.threads_untitled() })).toHaveAttribute(
          'href',
          discussionLocation(discussion, selected),
        );
      } else {
        const empty = await view.findByText(m.realm_linked_no_discussions());
        await expect(empty).toHaveAttribute('role', 'status');
        await waitFor(() => expect(empty).toHaveFocus());
        await expect(context.canvasElement.querySelector('[data-history-return-key=subject]')).toBeNull();
        await expect(view.queryByRole('region', { name: translationConcept.name })).toBeNull();
        await expect(view.queryByRole('heading', { name: m.realm_linked_switch() })).toBeNull();
      }
      await expect(visit?.router.state.location.publicHref).toBe(selected);
      const back = view.getByRole('link', { name: m.realm_linked_directory_back() });
      await expect(back).toHaveAttribute('href', original);
      await activate(back);
      await waitFor(() =>
        expect(
          view.getByRole('heading', { level: 2, name: (name) => name.startsWith(m.realm_linked_subjects()) }),
        ).toHaveFocus(),
      );
      filter = await windowReady();
      await expect(filter).toHaveValue('');
      await expect(view.queryByRole('link', { name: m.realm_linked_directory_back() })).toBeNull();
      await expect(view.queryByText(m.realm_linked_no_discussions())).toBeNull();
      await expect(subjectSuggestionQueries()).toEqual(queries);
    }
  },
};

export const PageSubjectsAndDiscussionsIndependently: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory {...member} path={directoryPath} prepareFixture={prepareSubjectPaging} onReady={capture} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const locale = getLocale();
    const base = `/${locale}${directoryPath}&subject=${pagingNotes.id}`;
    const subjectWindows = {
      1: { query: '', name: pagingNotes.name },
      2: { query: '&directoryCursor=more_subjects', name: translationConcept.name },
      3: { query: '&directoryCursor=last_subjects', name: 'Annotated editions' },
    };
    const results = { 1: '', 2: '&threadCursor=more_topics', 3: '&threadCursor=last_topics' };
    type Page = 1 | 2 | 3;
    const href = (subjectPage: Page, topicPage: Page) => base + subjectWindows[subjectPage].query + results[topicPage];
    const directoryView = () => within(view.getByRole('region', { name: m.realm_linked_switch() }));
    const discussions = () => within(view.getByRole('region', { name: pagingNotes.name }));

    async function open(link: HTMLElement, subjectPage: Page, topicPage: Page, focus: 'classification' | 'results') {
      const destination = href(subjectPage, topicPage);
      await expect(link).toHaveAttribute('href', destination);
      await activate(link);
      await waitFor(() => expect(visit?.router.state.location.publicHref).toBe(destination));
      const name = focus === 'classification' ? m.realm_linked_switch() : pagingNotes.name;
      await waitFor(() => expect(view.getByRole('heading', { level: 2, name })).toHaveFocus());
      const list = directoryView();
      const selected = discussions();
      await expect(await list.findByRole('link', { name: subjectWindows[subjectPage].name })).toBeVisible();
      const discussion = pagingNotes.discussions[topicPage - 1]!;
      const title = discussion.title ?? m.threads_untitled();
      const topics = within(selected.getByRole('list', { name: pagingNotes.name }));
      await expect(topics.getAllByRole('listitem')).toHaveLength(1);
      await expect(await topics.findByRole('link', { name: title })).toHaveAttribute(
        'href',
        discussionLocation(discussion, destination),
      );

      if (subjectPage > 1) {
        await expect(list.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
          'href',
          href(1, topicPage),
        );
      } else {
        await expect(list.queryByRole('link', { name: visitedPageName('first') })).toBeNull();
      }
      if (subjectPage === 3) {
        await expect(list.queryByRole('link', { name: visitedPageName('next') })).toBeNull();
        await expect(list.getByRole('link', { name: visitedPageName('previous') })).toHaveAttribute(
          'href',
          href(2, topicPage),
        );
      } else if (subjectPage === 1) {
        await expect(list.queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
      }
      if (topicPage > 1) {
        await expect(selected.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
          'href',
          href(subjectPage, 1),
        );
      } else {
        await expect(selected.queryByRole('link', { name: visitedPageName('first') })).toBeNull();
      }
      if (topicPage === 3) {
        await expect(selected.queryByRole('link', { name: visitedPageName('next') })).toBeNull();
        await expect(selected.getByRole('link', { name: visitedPageName('previous') })).toHaveAttribute(
          'href',
          href(subjectPage, 2),
        );
      } else if (topicPage === 1) {
        await expect(selected.queryByRole('link', { name: visitedPageName('previous') })).toBeNull();
      }
    }

    await open(await view.findByRole('link', { name: pagingNotes.name }), 1, 1, 'results');
    await open(directoryView().getByRole('link', { name: visitedPageName('next') }), 2, 1, 'classification');
    await open(discussions().getByRole('link', { name: visitedPageName('next') }), 2, 2, 'results');
    await open(directoryView().getByRole('link', { name: visitedPageName('next') }), 3, 2, 'classification');
    await open(discussions().getByRole('link', { name: visitedPageName('next') }), 3, 3, 'results');
    await open(directoryView().getByRole('link', { name: visitedPageName('previous') }), 2, 3, 'classification');
    await open(discussions().getByRole('link', { name: visitedPageName('previous') }), 2, 2, 'results');
    await open(directoryView().getByRole('link', { name: visitedPageName('first') }), 1, 2, 'classification');
    await open(discussions().getByRole('link', { name: visitedPageName('first') }), 1, 1, 'results');
    await expect(directoryView().getByRole('link', { name: pagingNotes.name })).toHaveAttribute('aria-current', 'true');
  },
};

const laterNotes = `${directoryPath}&subject=${pagingNotes.id}&directoryCursor=more_subjects&threadCursor=more_topics`;

export const LaterLinkedDiscussions: Story = {
  render: () => <PageStory {...member} path={laterNotes} prepareFixture={prepareSubjectPaging} onReady={capture} />,
};

export const SwitchSubjectAndReturn: Story = {
  ...LaterLinkedDiscussions,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const locale = getLocale();
    const search = () => view.getByRole('searchbox', { name: m.realm_linked_filter_titles() });
    const switcher = () => within(view.getByRole('region', { name: m.realm_linked_switch() }));
    const translation = () => switcher().getByRole('link', { name: translationConcept.name });
    const count = m.realm_linked_minimum_topic_count({ count: '2' });
    const hint = m.realm_linked_switch_hint({ name: pagingNotes.name });
    const target = `/${locale}${directoryPath}&subject=${translationConcept.id}&directoryCursor=more_subjects`;

    await view.findByRole('region', { name: pagingNotes.name });
    await userEvent.type(search(), 'compare{Enter}');
    await expect(await view.findByText('compare')).toBeVisible();
    await expect(switcher().queryByRole('link', { name: pagingNotes.name })).toBeNull();
    await expect(switcher().getByText(hint)).toBeVisible();
    await expect(translation()).toHaveAccessibleDescription(`${count} ${hint}`);
    await expect(translation()).toHaveAttribute('href', target);
    await activate(translation());

    await waitFor(() => expect(view.getByRole('heading', { name: translationConcept.name })).toHaveFocus());
    await expect(visit?.router.state.location.publicHref).toBe(target);
    await expect(search()).toHaveValue('');
    await expect(view.getByRole('link', { name: translationConcept.discussions[0]!.title! })).toBeVisible();
    await expect(translation()).toHaveAccessibleDescription(count);
    await expect(view.getByRole('link', { name: m.realm_linked_directory_back() })).toHaveAttribute(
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

export const LinkedUnavailable: Story = {
  parameters: { admitted: ['realm_discussion_directory'] },
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${laterWindow}&subject=${translationConcept.id}`}
      prepareFixture={interruptDirectory}
      onReady={capture}
    />
  ),
};

export const RecoverThroughRealmChoices: Story = {
  ...LinkedUnavailable,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const switchDirectory = await view.findByRole('link', { name: m.rcm_combine() });
    await expect(view.getByRole('button', { name: m.realm_shelf_retry() })).toBeVisible();
    await expect(view.queryByText(translationConcept.name)).toBeNull();
    await expect(switchDirectory).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/by-address/${interfaceRealmAddress}?view=classification&source=managed&subject=${translationConcept.id}`,
    );
    await activate(switchDirectory);
    await waitFor(() => expect(view.getByRole('heading', { name: m.rcm_managed() })).toHaveFocus());
    await expect(await view.findByRole('link', { name: translationConcept.discussions[0]!.title! })).toBeVisible();
    visit!.router.history.back();
    await waitFor(() => expect(view.getByRole('link', { name: m.rcm_combine() })).toHaveFocus());
  },
};

export const ExpiredSelection: Story = {
  render: () => <PageStory {...member} path={`${selectedPath}&threadCursor=expired`} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const restart = await view.findByRole('link', { name: m.realm_shelf_restart() });
    await expect(view.queryByRole('searchbox', { name: m.realm_linked_filter_names() })).toBeNull();
    await expect(restart).toHaveAttribute(
      'href',
      expect.stringContaining(`?view=classification&type=skos%3AConcept&subject=${translationConcept.id}`),
    );
    await userEvent.click(restart);
    await expect(await view.findByRole('region', { name: translationConcept.name })).toBeVisible();
  },
};

export const SignedOutSelection: Story = {
  parameters: { admitted: [] },
  render: () => <PageStory visitor="Signed Out" path={selectedPath} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const signIn = await canvas.findByRole('link', { name: m.realm_linked_sign_in() });
    await expect(canvas.queryByRole('searchbox', { name: m.realm_linked_filter_names() })).toBeNull();
    const home = `/${getLocale()}/realms/by-address/${interfaceRealmAddress}`;
    await expect(signIn).toHaveAttribute(
      'href',
      websiteSignInHref(`${home}?view=classification&type=skos%3AConcept&subject=${translationConcept.id}`),
    );
    await expect(canvas.queryByText(translationConcept.name)).toBeNull();
    await expect(context.canvasElement.querySelector('a[href*="source=managed"]')).toBeNull();
    await expect(context.canvasElement.querySelector('[data-history-return-key=subject]')).toBeNull();
  },
};

export const WithoutGrant: Story = {
  render: () => <PageStory {...member} path={selectedPath} />,
  parameters: { admitted: [] },
  play: async (context) => {
    const directoryView = await directory(context, false);
    await expect(await directoryView.findByText(m.realm_linked_unavailable())).toBeVisible();
    await expect(context.canvasElement.querySelector('a[href*="source=managed"]')).toBeNull();
    await expect(
      within(context.canvasElement).queryByRole('searchbox', { name: m.realm_linked_filter_names() }),
    ).toBeNull();
    await expect(directoryView.queryByRole('link', { name: translationConcept.name })).toBeNull();
    await expect(within(context.canvasElement).queryByRole('region', { name: translationConcept.name })).toBeNull();
  },
};
