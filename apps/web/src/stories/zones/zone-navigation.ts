import { userEvent, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function followZoneMenu(
  canvasElement: HTMLElement,
  name: string,
  activate: (link: HTMLElement) => Promise<void> = userEvent.click,
) {
  const label = m.zone_navigation();
  const nav = within(await within(canvasElement).findByRole('navigation', { name: label }));
  const direct = nav.queryByRole('link', { name });
  if (direct) {
    await activate(direct);
    return;
  }

  const body = within(canvasElement.ownerDocument.body);
  const trigger = nav.queryByRole('button', { name: label });
  if (trigger) {
    trigger.focus();
    await userEvent.keyboard('{Enter}');
  }
  const menu = trigger ? within(await body.findByRole('dialog', { name: label })) : nav;
  const branch = menu.queryByRole('button', { name });
  if (branch) await userEvent.click(branch);
  const destinations = branch ? within(await body.findByRole('dialog', { name })) : menu;
  await activate(await destinations.findByRole('link', { name }));
}

export async function followZoneHome(
  canvasElement: HTMLElement,
  activate: (link: HTMLElement) => Promise<void> = userEvent.click,
) {
  const home = canvasElement.querySelector<HTMLAnchorElement>(
    '[data-zone-masthead]:not([inert]) a[data-zone-header-title], [data-shell-header]:not([inert]) a[data-zone-header-title]',
  );
  if (!home) throw new Error('The Zone header did not provide its home link.');
  await activate(home);
}
