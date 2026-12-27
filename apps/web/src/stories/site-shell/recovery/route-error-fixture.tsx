import { useCallback } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { selectShellErrorStory, shellErrorOfferId, shellErrorReads } from '../../../kernel/fake/shell-errors';
import offer from '../../../kernel/recorded/offer.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { offerPageReady, PageStory } from '../../page';

export function RouteErrorFixture({ outcome }: { outcome: Parameters<typeof selectShellErrorStory>[0] }) {
  const prepareFixture = useCallback(() => selectShellErrorStory(outcome), [outcome]);
  return <PageStory visitor="Signed Out" path={`/offers/${shellErrorOfferId}`} prepareFixture={prepareFixture} />;
}

type Canvas = { canvasElement: HTMLElement };

export async function checkUnavailableRoute({ canvasElement }: Canvas) {
  const canvas = within(canvasElement);
  const main = within(await canvas.findByRole('main'));
  await main.findByRole('heading', { name: m.dependency_unavailable_heading() });
  await expect(canvas.getAllByRole('main')).toHaveLength(1);
  await expect(main.getByRole('link', { name: m.status_home() })).toHaveAttribute('href', `/${getLocale()}`);
  await expect(main.getByRole('link', { name: m.status_search() })).toHaveAttribute('href', `/${getLocale()}/search`);
  await expect(main.queryByRole('button', { name: m.offer_buy() })).toBeNull();
  await expect(main.queryByText(offer.offer.title)).toBeNull();
  await waitFor(() => expect(main.getByRole('button', { name: m.status_retry() })).toBeEnabled(), { timeout: 3000 });
  await expect(shellErrorReads()).toBe(1);
  return main;
}

export async function exerciseRouteRetry(context: Canvas, { keyboard = false, stillUnavailable = false } = {}) {
  const main = await checkUnavailableRoute(context);
  const retry = main.getByRole('button', { name: m.status_retry() });
  if (keyboard) {
    retry.focus();
    await userEvent.keyboard('{Enter}');
  } else {
    await userEvent.click(retry);
  }
  await waitFor(() => expect(shellErrorReads()).toBe(2));
  if (stillUnavailable) {
    await expect(await main.findByText(m.route_retry_failed())).toBeVisible();
    await waitFor(() => expect(main.getByRole('button', { name: m.status_retry() })).toBeEnabled(), { timeout: 3000 });
    await expect(main.getByRole('heading', { name: m.dependency_unavailable_heading() })).toBeVisible();
    await expect(main.queryByText(offer.offer.title)).toBeNull();
  } else {
    await offerPageReady(context);
    const restored = within(within(context.canvasElement).getByRole('main'));
    await expect(restored.getByRole('heading', { name: m.benefit_heading() })).toBeVisible();
    await expect(restored.queryByRole('heading', { name: m.dependency_unavailable_heading() })).toBeNull();
    await expect(shellErrorReads()).toBe(2);
  }
  await expect(within(context.canvasElement).getAllByRole('main')).toHaveLength(1);
}

export async function checkRouteWithoutRetry({ canvasElement }: Canvas, heading: string) {
  const main = within(await within(canvasElement).findByRole('main'));
  await main.findByRole('heading', { name: heading });
  await expect(main.queryByRole('button', { name: m.status_retry() })).toBeNull();
}
