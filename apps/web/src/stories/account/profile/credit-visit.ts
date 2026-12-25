import { expect, userEvent, waitFor, within } from 'storybook/test';
import { localizeHref } from '../../../paraglide/runtime.js';
import { installProfileAccessFixture } from './profile-access-fixture';

// The default overview recording for @mira belongs to a different account than these credits.
export const prepareCredit = () => installProfileAccessFixture('visitor');

export async function visitCredit(canvasElement: HTMLElement) {
  const view = within(canvasElement);
  const credit = () => view.getByRole('link', { name: /Mira Okabe.*@mira/ });
  const link = credit();
  await expect(link).toHaveAttribute('href', localizeHref('/@mira'));
  link.focus();
  await userEvent.keyboard('{Enter}');
  await expect(await view.findByRole('heading', { level: 1, name: 'Mira Okabe' })).toBeVisible();
  canvasElement.ownerDocument.defaultView!.history.back();
  await waitFor(() => expect(credit()).toHaveFocus());
}
