import { useCallback } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { selectShellErrorStory, shellErrorOfferId, shellErrorReads } from '../../../kernel/fake/shell-errors';
import offer from '../../../kernel/recorded/offer.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

export function RouteErrorFixture({ outcome }: { outcome: Parameters<typeof selectShellErrorStory>[0] }) {
  const prepareFixture = useCallback(() => selectShellErrorStory(outcome), [outcome]);
  return <PageStory visitor="Signed Out" path={`/offers/${shellErrorOfferId}`} prepareFixture={prepareFixture} />;
}

type Canvas = { canvasElement: HTMLElement };

export async function checkUnavailableRoute({ canvasElement }: Canvas) {
  const canvas = within(canvasElement);
  const main = within(await canvas.findByRole('main'));
  await main.findByRole('heading', { name: m.error_heading() });
  await expect(canvas.getAllByRole('main')).toHaveLength(1);
  await expect(main.getByRole('link', { name: m.status_home() })).toHaveAttribute('href', `/${getLocale()}`);
  await expect(main.getByRole('link', { name: m.status_search() })).toHaveAttribute('href', `/${getLocale()}/search`);
  await expect(shellErrorReads()).toBe(1);
  return main;
}

export async function exerciseRouteRetry(context: Canvas, { keyboard = false, stillUnavailable = false } = {}) {
  const main = await checkUnavailableRoute(context);
  const retry = main.getByRole('button', { name: m.status_retry() });
  await waitFor(() => expect(retry).toBeEnabled());
  if (keyboard) {
    retry.focus();
    await userEvent.keyboard('{Enter}');
  } else {
    await userEvent.click(retry);
  }
  await waitFor(() => expect(shellErrorReads()).toBe(2));
  if (stillUnavailable) {
    await expect(await main.findByText(m.route_retry_failed())).toBeVisible();
    await waitFor(() => expect(main.getByRole('button', { name: m.status_retry() })).toBeEnabled());
    await expect(main.getByRole('heading', { name: m.error_heading() })).toBeVisible();
    await expect(main.queryByText(offer.offer.title)).toBeNull();
  } else {
    await expect(await main.findByRole('heading', { name: offer.offer.title })).toBeVisible();
    await expect(main.queryByRole('heading', { name: m.error_heading() })).toBeNull();
  }
  await expect(within(context.canvasElement).getAllByRole('main')).toHaveLength(1);
}

export async function checkRouteWithoutRetry({ canvasElement }: Canvas, heading: string) {
  const main = within(await within(canvasElement).findByRole('main'));
  await main.findByRole('heading', { name: heading });
  await expect(main.queryByRole('button', { name: m.status_retry() })).toBeNull();
}
