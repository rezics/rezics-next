import { getLocale } from '../paraglide/runtime.js';
import { expectSelectValue } from './select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../paraglide/messages.js';
import { PageStory, pagePaths, pageReady, type PageStoryContext } from './page';
import {
  book,
  bookAuthor,
  bookCoauthor,
  bookSparse,
  bookSubjectMap,
  bookSummary,
} from '../kernel/fixtures/book-showcase';
import {
  anime,
  animeDirector,
  animeSpecial,
  animeSubjectMap,
  animeSummary,
  animeVoice,
} from '../kernel/fixtures/anime-showcase';
import { game, gameSparse, gameStudio, gameSubjectMap, gameSummary } from '../kernel/fixtures/game-showcase';
import { prepareWorkCreditSearch } from '../kernel/fake/search';
import { filterApplicationCopy } from '../search/filter-application-copy';

const meta = {
  title: 'Discovery/Search/Search Page',
  id: 'pages-discovery-search',
  excludeStories: ['mixedResultKindNavigation'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ResultFilters: Story = {
  render: () => <PageStory visitor="Signed Out" path={pagePaths['search-facet-active']} />,
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const canvas = within(main);
    const trigger = await canvas.findByRole('button', { name: new RegExp(`^${m.search_filters()} \\(`) });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    const heading = canvas.getByRole('heading', { level: 1, name: m.search_heading() });
    const results = canvas.getByText(m.search_results(), { exact: true });
    await expect(Math.abs(results.getBoundingClientRect().left - heading.getBoundingClientRect().left)).toBeLessThan(8);
    await userEvent.click(trigger);
    const body = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByText(m.search_work_advanced(), { exact: true }));
    const type = await body.findByRole('combobox', { name: m.search_subject_type() });
    await expectSelectValue(type, 'schema:Book');
    await expect(body.getByText(m.search_all_kinds(), { exact: true })).toBeVisible();
    await userEvent.click(body.getByText(m.search_choose_kinds(), { exact: true }));
    const kinds = body.getByRole('region', { name: m.search_result_kinds() });
    const choice = within(kinds).getByRole('checkbox');
    const choiceName = choice.getAttribute('aria-label')!;
    await userEvent.click(choice);
    await waitFor(() => expect(body.getByRole('checkbox', { name: choiceName })).toBeChecked());
    await expectSelectValue(body.getByRole('combobox', { name: m.search_subject_type() }), 'schema:Book');
  },
};

// Extend the existing canonical mixed-results story without changing its catalogue identity.
export async function mixedResultKindNavigation(context: { canvasElement: HTMLElement }) {
  const main = within(context.canvasElement).getByRole('main');
  const results = within(main);
  const navigation = await results.findByRole('navigation', { name: m.search_result_kinds() });
  const links = within(navigation);
  const all = links.getByRole('link', { name: m.search_kind_navigation_all() });
  const account = links
    .getAllByRole('link')
    .find((link) => new URL(link.getAttribute('href')!, window.location.href).searchParams.get('kinds') === 'account')!;
  await expect(all).toHaveAttribute('aria-current', 'page');
  await userEvent.click(account);
  await waitFor(() =>
    expect(links.getByRole('link', { name: account.textContent! })).toHaveAttribute('aria-current', 'page'),
  );
  await expect(links.getByRole('link', { name: m.search_kind_navigation_all() })).not.toHaveAttribute('aria-current');
  await userEvent.click(links.getByRole('link', { name: m.search_kind_navigation_all() }));
  await waitFor(() =>
    expect(links.getByRole('link', { name: m.search_kind_navigation_all() })).toHaveAttribute('aria-current', 'page'),
  );
}

function prepareCredits() {
  return prepareWorkCreditSearch([
    ...[book, bookSparse, bookAuthor, bookCoauthor].map(({ id }) => bookSubjectMap.get(id)!),
    ...[anime, animeSpecial, animeVoice, animeDirector].map(({ id }) => animeSubjectMap.get(id)!),
    ...[game, gameSparse, gameStudio].map(({ id }) => gameSubjectMap.get(id)!),
  ]);
}

let currentPage: PageStoryContext | undefined;
function capturePage(page: PageStoryContext) {
  currentPage = page;
  return () => {
    if (currentPage === page) currentPage = undefined;
  };
}

function WorkFiltersPage({ type }: { type: string }) {
  return (
    <PageStory
      visitor="Signed Out"
      path={`/${getLocale()}/search?type=${encodeURIComponent(type)}#search-filters`}
      prepareFixture={prepareCredits}
      onReady={capturePage}
    />
  );
}

export const BooksByAuthor: Story = { name: 'Books by author', render: () => <WorkFiltersPage type="schema:Book" /> };
export const SeriesByVoiceActor: Story = {
  name: 'Series by voice actor',
  render: () => <WorkFiltersPage type="schema:TVSeries" />,
};

export const FilmsByVoiceActor: Story = {
  name: 'Films by voice actor',
  render: () => <WorkFiltersPage type="schema:Movie" />,
};
export const GamesByDeveloper: Story = {
  name: 'Games by developer',
  render: () => <WorkFiltersPage type="schema:VideoGame" />,
};

const credits = {
  book: { work: book, person: bookAuthor, summary: bookSummary },
  series: { work: anime, person: animeVoice, summary: animeSummary },
  film: { work: animeSpecial, person: animeVoice, summary: animeSummary },
  game: { work: game, person: gameStudio, summary: gameSummary },
};

function selectCredit(family: keyof typeof credits): NonNullable<Story['play']> {
  return async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const locale = getLocale();
    const { person, work, summary } = credits[family];
    const personName = summary(person.id, locale).label.value;
    const workTitle = summary(work.id, locale).label.value;
    const picker = await body.findByPlaceholderText(m.search_work_credit_placeholder());
    const advanced = body.getByText(m.search_work_advanced(), { exact: true }).closest('details');
    await expect(advanced).not.toHaveAttribute('open');
    await userEvent.type(picker, personName);
    await userEvent.click(await body.findByRole('option', { name: new RegExp(personName) }));
    const router = currentPage!.router;
    const address = router.state.location.href;
    await expect(address).not.toContain(person.id);
    await userEvent.click(body.getByRole('button', { name: filterApplicationCopy(locale).apply }));
    await waitFor(() => expect(router.state.location.href).toContain(person.id));
    await waitFor(() => expect(body.getAllByText(workTitle, { exact: true }).length).toBeGreaterThan(0));
    router.history.back();
    await waitFor(() => expect(router.state.location.href).toBe(address));
  };
}

export const ApplyAuthor: Story = { ...BooksByAuthor, name: 'Apply author and return', play: selectCredit('book') };
export const ApplyVoiceActor: Story = {
  ...SeriesByVoiceActor,
  name: 'Apply voice actor and return',
  play: selectCredit('series'),
};

export const ApplyFilmVoice: Story = {
  ...FilmsByVoiceActor,
  name: 'Apply film voice actor and return',
  play: selectCredit('film'),
};
export const ApplyDeveloper: Story = {
  ...GamesByDeveloper,
  name: 'Apply developer and return',
  play: selectCredit('game'),
};
