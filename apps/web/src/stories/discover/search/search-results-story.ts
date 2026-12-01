import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { searchOverlayAt, searchOverlayHref } from '../../../search/search-overlay-address';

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
