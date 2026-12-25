import { draftDecisionRecovery } from './settings-navigation.interaction';
import { useSyncExternalStore } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { settingsNavigationExample } from '../../../kernel/fake/settings-account';
import { m } from '../../../paraglide/messages.js';
import {
  SectionsNavigation,
  selectedSettingsSection,
  type SettingsSection,
} from '../../../settings/sections-navigation';

const meta = {
  title: 'Account/Settings/Settings Navigation',
  id: 'patterns-account-settings-navigation',
  component: SectionsNavigation,
  parameters: { layout: 'padded' },
  beforeEach: () => {
    const original = window.location.href;
    return () => window.history.replaceState(null, '', original);
  },
} satisfies Meta<typeof SectionsNavigation>;
export default meta;
type Story = StoryObj<typeof Example>;

function subscribeHash(refresh: () => void) {
  window.addEventListener('hashchange', refresh);
  return () => window.removeEventListener('hashchange', refresh);
}

function Example({
  state = 'ready',
  pending = false,
  longLabels = false,
}: {
  state?: 'ready' | 'closed' | 'preparing' | 'unavailable';
  pending?: boolean;
  longLabels?: boolean;
}) {
  const descriptions: Partial<Record<SettingsSection['id'], string>> = {
    reading: m.settings_spoiler_legend(),
    notifications: m.settings_notifications_text(),
    privacy: m.settings_privacy_text(),
    account: m.settings_account_safety_text(),
  };
  const sections = settingsNavigationExample(state)
    .filter((section) => !pending || !['privacy', 'verification'].includes(section.id))
    .map((section) => ({
      ...section,
      label: longLabels && descriptions[section.id] ? `${section.label} · ${descriptions[section.id]}` : section.label,
    }));
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.slice(1),
    () => '',
  );
  const selected = selectedSettingsSection(sections, hash, false);
  return (
    <nav aria-label={m.settings_sections_label()} className="mx-auto w-full max-w-64 px-2">
      <SectionsNavigation sections={sections} selected={selected.id} admission={pending ? 'unknown' : 'available'} />
    </nav>
  );
}

export const Default: Story = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const navigation = within(canvas.getByRole('navigation', { name: m.settings_sections_label() }));
    const first = navigation.getByRole('link', { name: m.settings_reading_heading() });
    first.focus();
    await userEvent.keyboard('{Enter}');
    await expect(window.location.hash).toBe('#reading');
    await userEvent.click(navigation.getByRole('link', { name: m.settings_account_heading() }));
    await expect(window.location.hash).toBe('#account');
    await expect(navigation.getAllByRole('list')).toHaveLength(4);
    await waitFor(() =>
      expect(navigation.getByRole('link', { name: m.settings_account_heading() })).toHaveAttribute(
        'aria-current',
        'location',
      ),
    );
    window.history.back();
    await waitFor(() => expect(window.location.hash).toBe('#reading'));
  },
};

export const LongLabels: Story = {
  render: () => <Example longLabels />,
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation');
    for (const anchor of within(nav).getAllByRole('link')) await expect(anchor).toBeVisible();
    await expect(nav.scrollWidth).toBeLessThanOrEqual(nav.clientWidth);
  },
};

export const PendingAdmission: Story = {
  render: () => <Example pending />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(m.settings_sections_loading());
  },
};

export const Closed: Story = {
  render: () => <Example state="closed" />,
  play: async ({ canvasElement }) => {
    const nav = within(within(canvasElement).getByRole('navigation'));
    await expect(nav.queryByRole('link', { name: m.settings_privacy_heading() })).toBeNull();
    await expect(nav.queryByRole('link', { name: m.settings_verification_heading() })).toBeNull();
    await expect(nav.queryByRole('link', { name: m.settings_notifications_heading() })).toBeNull();
  },
};

export const Preparing: Story = {
  render: () => <Example state="preparing" />,
};

export const TransportUnavailable: Story = {
  render: () => <Example state="unavailable" />,
  play: async ({ canvasElement }) => {
    const nav = within(within(canvasElement).getByRole('navigation'));
    await userEvent.click(nav.getByRole('link', { name: m.settings_account_heading() }));
    await expect(window.location.hash).toBe('#account');
    await expect(
      await nav.findByRole('link', { name: `${m.settings_reading_heading()} ${m.settings_unavailable_title()}` }),
    ).toBeVisible();
  },
};

export const DraftDecisionRecovery = {
  ...draftDecisionRecovery,
  name: 'Draft Decision Recovery',
  tags: ['interaction'],
  parameters: {
    docs: {
      description: { story: 'Exercises keyboard and browser-history draft decisions in the connected navigation.' },
    },
  },
};
