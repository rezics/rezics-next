import { readSelectValue } from '../../support/select-option';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { getLocale } from '../../../paraglide/runtime.js';
import type { SampleZone } from '../../../zones/previews/sample-page';

export function catalogueField(canvasElement: HTMLElement) {
  const input = canvasElement.querySelector<HTMLInputElement>('[data-header-search] input[type="search"]');
  if (!input) throw new Error('The catalogue should own the header search.');
  return input;
}

export async function searchCatalogue(canvasElement: HTMLElement, query: string) {
  await userEvent.keyboard('{Control>}k{/Control}');
  await waitFor(() => expect(catalogueField(canvasElement)).toHaveFocus());
  await userEvent.keyboard(query);
  await userEvent.keyboard('{Enter}');
}

/** Open the count by keyboard and compare it with the whole catalogue, including later result pages. */
export async function openPreviewCatalogue(canvasElement: HTMLElement, zone: SampleZone, path: string, label: string) {
  const catalogue = zone.pages.get(path)?.catalogue;
  if (!catalogue) throw new Error(`Missing ${zone.slug} catalogue at ${path}`);
  const count = new Set(catalogue.works.map((work) => work.subjectId ?? work.id)).size;
  const main = within(await within(canvasElement).findByRole('main'));
  canvasElement.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
  const toolbar = within(await main.findByRole('group', { name: zone.name }));
  const name = `${new Intl.NumberFormat(getLocale()).format(count)} ${label}`;
  const statistic = await toolbar.findByRole('link', { name });
  await expect(statistic).toBeVisible();
  await expect(statistic).toHaveAttribute('href', `/${getLocale()}/zones/preview/${zone.slug}/${path}`);
  statistic.focus();
  await userEvent.keyboard('{Enter}');
  await expect(await main.findByRole('heading', { level: 1, name: catalogue.title })).toBeVisible();
  await expect(await main.findByText(`${count} ${count === 1 ? 'result' : 'results'}`)).toBeVisible();
  await waitFor(() => {
    expect(main.queryByRole('searchbox', { name: 'Search' })).toBeNull();
    expect(catalogueField(canvasElement)).toHaveValue('');
    expect(readSelectValue(main.getByRole('combobox', { name: 'Sort' }))).toBe('');
    expect(main.queryByRole('link', { name: 'Clear filters' })).toBeNull();
  });
  return count;
}
