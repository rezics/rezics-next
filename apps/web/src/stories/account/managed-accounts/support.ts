import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

export function directoryLinkName(account: { displayName: string; handle: string }) {
  return `${account.displayName} · ${m.acctdirectory_details({ handle: `@${account.handle}` })}`;
}

export const reviewParameters = {
  layout: 'fullscreen',
  admitted: ['organizations'],
  viewport: {
    viewports: {
      phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' as const },
      desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' as const },
    },
  },
};
export async function ready({ canvasElement }: { canvasElement: HTMLElement }) {
  const main = within(await within(canvasElement).findByRole('main'));
  await expect(await main.findByRole('button', { name: m.managed_refresh() })).toBeVisible();
}

export async function inspectChangeHelp(canvasElement: HTMLElement) {
  const help = within(canvasElement).getByRole('button', { name: m.managed_changes_title() });
  await userEvent.click(help);
  await waitFor(() => expect(screen.getByText(m.managed_operation_status())).toBeVisible());
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(help).toHaveFocus());
}
