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
  return body.findByRole('menu', { name });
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

export async function openStoryFilters(canvasElement: HTMLElement, panel: 'advanced' | 'common' = 'advanced') {
  const page = await searchStoryResults(canvasElement);
  const trigger = await waitFor(() => {
    const control =
      page.querySelector<HTMLButtonElement>('#search-filter-entry[aria-haspopup="dialog"]') ??
      within(page).getByRole('button', { name: m.search_context_about() });
    expect(control).toBeVisible();
    return control!;
  });
  if (trigger.getAttribute('aria-expanded') !== 'true') await userEvent.click(trigger);
  if (trigger.id !== 'search-filter-entry') {
    const options = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.search_context_about(),
    });
    await userEvent.click(within(options).getByRole('button', { name: m.search_advanced_filters() }));
  }
  const form = await waitFor(() => {
    const editor = page.ownerDocument.querySelector<HTMLFormElement>('#desktop-filter-form, form#search-filters');
    expect(editor).toBeVisible();
    return editor!;
  });
  const choice = within(form).queryByRole('button', {
    name: panel === 'advanced' ? m.search_advanced_filters() : m.search_basic_filters(),
    pressed: false,
  });
  if (choice) await userEvent.click(choice);
  return form;
}

export async function openStoryCriteria(canvasElement: HTMLElement) {
  const label = m.search_context_about();
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await within(canvasElement).findByRole('button', { name: label }));
  const options = within(await body.findByRole('dialog', { name: label }));
  await userEvent.click(await options.findByText(m.search_constraint_identity_details(), { selector: 'summary' }));
}

export async function storyRemoval(canvasElement: HTMLElement, name: (text: string) => boolean) {
  const role = { name };
  const link = within(canvasElement)
    .queryAllByRole('link', role)
    .find((node) => node.closest('[data-search-constraints], [data-filter-option][aria-current]'));
  if (link) return link;
  const more = await waitFor(() => {
    const button = canvasElement.querySelector<HTMLButtonElement>('[data-filter-more]:not([inert])');
    expect(button).toBeVisible();
    return button!;
  });
  await userEvent.click(more);
  const sheet = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
  return waitFor(() => sheet.queryByRole('link', role) ?? sheet.getByRole('button', role));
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
