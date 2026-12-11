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
  const currentLinks = async () => {
    const results = within(await searchStoryResults(context.canvasElement));
    return within(await results.findByRole('navigation', { name: m.search_result_kinds() }));
  };
  const links = await currentLinks();
  const all = links.getByRole('link', { name: m.search_kind_navigation_all() });
  const account = links
    .getAllByRole('link')
    .find(
      (link) => new URLSearchParams(searchOverlayAt(link.getAttribute('href')!)?.search).get('kinds') === 'account',
    )!;
  await expect(all).toHaveAttribute('aria-current', 'page');
  const accountName = account.textContent!;
  account.focus();
  await expect(account).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await waitFor(async () => {
    const current = await currentLinks();
    await expect(current.getByRole('link', { name: accountName })).toHaveAttribute('aria-current', 'page');
    await expect(current.getByRole('link', { name: m.search_kind_navigation_all() })).not.toHaveAttribute(
      'aria-current',
    );
  });
  await waitFor(() => {
    const panel = context.canvasElement.querySelector('[data-search-overlay-panel]');
    expect(panel?.contains(context.canvasElement.ownerDocument.activeElement)).toBe(true);
  });
  await userEvent.click((await currentLinks()).getByRole('link', { name: m.search_kind_navigation_all() }));
  await waitFor(async () =>
    expect((await currentLinks()).getByRole('link', { name: m.search_kind_navigation_all() })).toHaveAttribute(
      'aria-current',
      'page',
    ),
  );
}
