import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

/** The phone Menu owns a temporary portal. Reacquire its links on every visit. */
export async function settingsNavigation(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  const name = m.settings_sections_label();
  const trigger = canvas.queryByRole('button', { name: (text) => text.startsWith(name) });
  const expand = canvas.queryByRole('button', { name: m.shell_expand_navigation() });
  if (!page.queryByRole('region', { name }) && !canvas.queryByRole('navigation', { name })) {
    if (trigger) await userEvent.click(trigger);
    else if (expand) await userEvent.click(expand);
  }
  const navigation = await waitFor(
    () => page.queryByRole('region', { name }) ?? canvas.getByRole('navigation', { name }),
  );
  return within(navigation);
}

export async function selectSettingsCategory(
  canvasElement: HTMLElement,
  label: string,
  input: 'pointer' | 'keyboard' = 'pointer',
) {
  const navigation = await settingsNavigation(canvasElement);
  const link = await navigation.findByRole('link', { name: (name) => name === label || name.startsWith(`${label} `) });
  const id = link.getAttribute('href')!.slice(1);
  if (input === 'keyboard') {
    link.focus();
    await userEvent.keyboard('{Enter}');
  } else await userEvent.click(link);
  await waitFor(() => {
    const active = canvasElement.querySelectorAll('[data-settings-panel]:not([hidden])');
    expect(active).toHaveLength(1);
    expect(active[0]).toHaveAttribute('data-settings-panel', id);
    if (link.isConnected) expect(link).toHaveAttribute('aria-current', 'location');
    expect(within(canvasElement.ownerDocument.body).queryByRole('dialog', { name: m.shell_navigation() })).toBeNull();
  });
}
