import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

function settingsRail(document: Document) {
  return document.querySelector('[data-settings-sections]')?.closest<HTMLElement>('section, nav');
}

/** The phone Menu owns a temporary portal. Reacquire its links on every visit. */
export async function settingsNavigation(canvasElement: HTMLElement) {
  const document = canvasElement.ownerDocument;
  const name = m.settings_sections_label();
  if (!settingsRail(document)) {
    const canvas = within(canvasElement);
    const trigger = canvas.queryByRole('button', { name: (text) => text.startsWith(`${name} · `) });
    const opener = trigger ?? canvas.queryByRole('button', { name: m.shell_expand_navigation() });
    if (opener) await userEvent.click(opener);
  }
  const navigation = await waitFor(() => {
    const rail = settingsRail(document);
    if (!rail) throw new Error('Settings navigation is unavailable');
    expect(rail).toBeVisible();
    expect(rail).toHaveAccessibleName(name);
    return rail;
  });
  return within(navigation);
}

export async function selectSettingsCategory(
  canvasElement: HTMLElement,
  label: string,
  input: 'pointer' | 'keyboard' = 'pointer',
) {
  const document = canvasElement.ownerDocument;
  const navigation = await settingsNavigation(canvasElement);
  const name = (text: string) => text === label || text.startsWith(`${label} `);
  const link = await navigation.findByRole('link', { name });
  const href = link.getAttribute('href');
  if (!href?.startsWith('#')) throw new Error(`Expected a section link for ${label}`);
  if (input === 'keyboard') {
    link.focus();
    await userEvent.keyboard('{Enter}');
  } else await userEvent.click(link);
  const panel = await waitFor(() => {
    const active = canvasElement.querySelectorAll<HTMLElement>('[data-settings-panel]:not([hidden])');
    expect(active).toHaveLength(1);
    expect(active[0]).toHaveAttribute('data-settings-panel', href.slice(1));
    expect(active[0]).toBeVisible();
    expect(within(document.body).queryByRole('dialog', { name: m.shell_navigation() })).toBeNull();
    const rail = settingsRail(document);
    if (rail) {
      expect(rail.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
      expect(within(rail).getByRole('link', { name, current: 'location' })).toHaveAttribute('href', href);
    } else {
      expect(
        within(canvasElement).getByRole('button', { name: `${m.settings_sections_label()} · ${label}` }),
      ).toBeVisible();
    }
    return active[0]!;
  });
  return within(panel);
}
