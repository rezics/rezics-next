import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

export function searchPageAction(label: string) {
  return { name: (name: string) => name === label || name.startsWith(`${label} · `) };
}

export function searchStoryResults(canvasElement: HTMLElement) {
  return waitFor(() => {
    const results = canvasElement.querySelector<HTMLElement>('main [data-search-page]');
    expect(results).toBeInTheDocument();
    return results!;
  });
}

export async function openStoryOrder(canvasElement: HTMLElement) {
  const trigger = canvasElement.querySelector<HTMLButtonElement>('button[data-search-order]')!;
  await userEvent.click(trigger);
  const body = within(canvasElement.ownerDocument.body);
  const name = m.search_sort_label();
  return waitFor(() => body.queryByRole('menu', { name }) ?? body.getByRole('dialog', { name }));
}

export async function openStoryRatingPopulation(canvasElement: HTMLElement) {
  const menu = await openStoryOrder(canvasElement);
  await userEvent.click(within(menu).getByText(m.search_population_label()));
  return waitFor(() => {
    const form = canvasElement.ownerDocument.querySelector<HTMLFormElement>('form[data-search-order-form]');
    expect(form).toBeVisible();
    return form!;
  });
}

export async function openStoryFilters(canvasElement: HTMLElement) {
  const page = await searchStoryResults(canvasElement);
  const desktop = window.matchMedia('(min-width: 1024px)').matches;
  const trigger = await waitFor(() => {
    const control = page.querySelector<HTMLButtonElement>('#search-filter-entry');
    expect(control).toBeVisible();
    return control!;
  });
  if (trigger.getAttribute('aria-expanded') !== 'true') await userEvent.click(trigger);
  const form = await waitFor(() => {
    const editor = desktop
      ? page.ownerDocument.querySelector<HTMLFormElement>('#desktop-filter-form')
      : canvasElement.ownerDocument.querySelector<HTMLFormElement>('form#search-filters');
    expect(editor).toBeVisible();
    return editor!;
  });
  const advanced = within(form).queryByRole('button', { name: m.search_advanced_filters(), pressed: false });
  if (advanced) await userEvent.click(advanced);
  return form;
}

export function searchStoryField(canvasElement: HTMLElement) {
  const input = canvasElement.querySelector<HTMLInputElement>('[data-header-search] input[name="q"]');
  if (!input) throw new Error('Missing the header search field.');
  return input;
}

export async function openStorySearch(canvasElement: HTMLElement) {
  const input = searchStoryField(canvasElement);
  const owner = input.closest<HTMLElement>('[data-header-search]')!;
  const trigger = owner.querySelector<HTMLElement>('.header-search-trigger');
  await userEvent.click(trigger?.getClientRects().length ? trigger : input);
  await waitFor(() => expect(input).toHaveFocus());
  return { input, header: within(owner) };
}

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
      (link) => new URL(link.getAttribute('href')!, 'https://rezics.invalid').searchParams.get('kinds') === 'account',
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
    const main = within(context.canvasElement).getByRole('main');
    expect(main.contains(context.canvasElement.ownerDocument.activeElement)).toBe(true);
    expect(main.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(2);
    expect(within(main).queryByRole('link', { name: 'Mira’s Atlas' })).toBeNull();
  });
  await userEvent.click((await currentLinks()).getByRole('link', { name: m.search_kind_navigation_all() }));
  await waitFor(async () => {
    expect((await currentLinks()).getByRole('link', { name: m.search_kind_navigation_all() })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const page = await searchStoryResults(context.canvasElement);
    expect(page.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(4);
  });
}
