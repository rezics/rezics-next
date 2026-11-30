import { expectSelectValue } from './select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../paraglide/messages.js';
import { searchOverlayAt, searchOverlayHref } from '../search/search-overlay-address';
import { PageStory, pagePaths, pageReady } from './page';

const meta = {
  title: 'Discovery/Search/Header Results',
  id: 'pages-discovery-search',
  excludeStories: ['mixedResultKindNavigation', 'searchStoryPath', 'searchStoryResults'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export function searchStoryPath(address: string) {
  return searchOverlayHref('/', new URL(address, 'https://rezics.invalid').search);
}

export function searchStoryResults(canvasElement: HTMLElement) {
  return waitFor(() => {
    const results = canvasElement.querySelector<HTMLElement>('[data-search-overlay-results]');
    expect(results).toBeInTheDocument();
    return results!;
  });
}

export const ResultFilters: Story = {
  render: () => <PageStory visitor="Signed Out" path={searchStoryPath(pagePaths['search-facet-active'])} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(await searchStoryResults(context.canvasElement));
    const header = within(context.canvasElement.querySelector<HTMLElement>('[data-shell-header]')!);
    const trigger = await header.findByRole('button', { name: new RegExp(`^${m.search_filters()} \\(`) });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    const heading = await canvas.findByRole('heading', { level: 2, name: m.search_heading() });
    const results = await canvas.findByText(m.search_results(), { exact: true });
    await expect(Math.abs(results.getBoundingClientRect().left - heading.getBoundingClientRect().left)).toBeLessThan(8);
    await userEvent.click(trigger);
    const body = canvas;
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
  const results = within(await searchStoryResults(context.canvasElement));
  const navigation = await results.findByRole('navigation', { name: m.search_result_kinds() });
  const links = within(navigation);
  const all = links.getByRole('link', { name: m.search_kind_navigation_all() });
  const account = links
    .getAllByRole('link')
    .find(
      (link) => new URLSearchParams(searchOverlayAt(link.getAttribute('href')!)?.search).get('kinds') === 'account',
    )!;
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
