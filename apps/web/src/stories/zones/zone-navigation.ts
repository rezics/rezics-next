import { userEvent, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function followZoneMenu(
  canvasElement: HTMLElement,
  name: string,
  activate: (link: HTMLElement) => Promise<void> = userEvent.click,
) {
  const label = m.zone_navigation();
  const document = canvasElement.ownerDocument;
  const open = document.querySelector<HTMLButtonElement>('[data-zone-panel-bar] [data-zone-menu-trigger]');
  if (open) await userEvent.click(open);
  const tree = open ? within(await within(document.body).findByRole('dialog')) : null;
  const rail = document.querySelector<HTMLElement>('[data-zone-sidebar]');
  if (rail) {
    const menu = tree ?? within(rail);
    const destination = menu.queryByText(name, { selector: 'a span' });
    if (destination?.closest('a')) {
      await activate(destination.closest('a')!);
      return;
    }
    for (const disclosure of rail.querySelectorAll<HTMLButtonElement>('button[aria-expanded=false]')) {
      await userEvent.click(disclosure);
      const link = menu.queryByText(name, { selector: 'a span' })?.closest('a');
      if (link) {
        await activate(link);
        return;
      }
    }
    throw new Error('Zone navigation did not contain ' + name);
  }
  const nav = within(await within(canvasElement).findByRole('navigation', { name: label }));
  const direct = nav.queryByRole('link', { name });
  if (direct) {
    await activate(direct);
    return;
  }

  const body = within(canvasElement.ownerDocument.body);
  const branch = nav.queryByRole('button', { name });
  if (branch) {
    await userEvent.click(branch);
    const panel = within(await body.findByRole('dialog', { name }));
    await activate(await panel.findByRole('link', { name }));
    return;
  }

  const trigger = await nav.findByRole('button', { name: label });
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  // The same trailing entries open in a desktop dropdown or a phone sheet.
  const item = await body.findByText(name, { selector: '[data-slot="menu-entry-label"]' });
  if (!item.closest('a[href]')) await userEvent.click(item);
  const link = await body.findByText(name, { selector: 'a[href] [data-slot="menu-entry-label"]' });
  await activate(link.closest<HTMLAnchorElement>('a[href]')!);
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
