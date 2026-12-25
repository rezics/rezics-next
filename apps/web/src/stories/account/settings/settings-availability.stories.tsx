import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, waitFor, userEvent } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { notificationRecoveryTransport } from '../../../kernel/fake/settings-notifications';
import { selectSettingsCategory } from './category-navigation';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Account/Settings/Service Availability',
  id: 'pages-settings-availability',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj;

async function unavailable(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  const alert = await view.findByRole('alert');
  await expect(alert).toHaveTextContent(m.settings_unavailable_title());
  await expect(alert).toHaveAttribute('data-response-status', '503');
  await expect(view.queryByRole('radio')).toBeNull();
  await expect(view.queryByText(m.settings_preparing_text())).toBeNull();
  return { view, alert };
}

export const GenericServiceFailure: Story = {
  render: () => <PageStory visitor="Signed In" path="/settings?notification-state=generic#reading" />,
  play: async (context) => {
    const { view, alert } = await unavailable(context);
    await expect(alert).toHaveAttribute('data-response-code', '');
    await expect(view.getByRole('button', { name: m.settings_retry() })).toBeEnabled();
  },
};

export const DeadlineWithRetryAfter: Story = {
  render: () => <PageStory visitor="Signed In" path="/settings?notification-state=deadline#reading" />,
  play: async (context) => {
    const { view, alert } = await unavailable(context);
    await expect(alert).toHaveAttribute('data-response-code', 'deadline_exceeded');
    await expect(alert).toHaveAttribute('data-retry-after', '30');
    await expect(view.getByRole('timer')).toBeVisible();
    await expect(view.getByRole('button', { name: m.settings_retry() })).toBeDisabled();
  },
};

let recovery: ReturnType<typeof notificationRecoveryTransport>;
function prepareRecovery() {
  const original = globalThis.fetch;
  const transport = notificationRecoveryTransport(original);
  recovery = transport;
  transport.failNextRead(503, 'deadline_exceeded', '3');
  globalThis.fetch = transport.fetcher;
  return () => {
    if (globalThis.fetch === transport.fetcher) globalThis.fetch = original;
  };
}

export const ResumeReading: Story = {
  render: () => <PageStory visitor="Signed In" path="/settings#reading" prepareFixture={prepareRecovery} />,
  play: async (context) => {
    const { view } = await unavailable(context);
    const retry = view.getByRole('button', { name: m.settings_retry() });
    await expect(retry).toBeDisabled();
    const profile = await selectSettingsCategory(context.canvasElement, m.settings_profile_heading());
    const name = await profile.findByRole('textbox', { name: m.settings_profile_display_name() });
    await userEvent.clear(name);
    await userEvent.type(name, 'Local name');
    // The desktop shell can read the same endpoint before the Settings workspace registers.
    const initialReads = recovery.reads.length;
    const display = await selectSettingsCategory(context.canvasElement, m.settings_display_heading());
    const displayRetry = display.getByRole('button', { name: m.settings_retry() });
    await waitFor(() => expect(displayRetry).toBeEnabled(), { timeout: 6000 });
    await expect(recovery.reads).toHaveLength(initialReads);
    recovery.failNextRead(503, 'dependency_unavailable');
    await userEvent.click(displayRetry);
    await waitFor(() =>
      expect(display.getByRole('alert')).toHaveAttribute('data-response-code', 'dependency_unavailable'),
    );
    await expect(recovery.reads).toHaveLength(initialReads + 1);
    await selectSettingsCategory(context.canvasElement, m.settings_reading_heading(), 'keyboard');
    recovery.pauseNextRead();
    try {
      await userEvent.click(retry);
      await waitFor(() => expect(recovery.reads).toHaveLength(initialReads + 2));
      await expect(retry).toBeDisabled();
      await expect(view.queryByRole('radio')).toBeNull();
    } finally {
      recovery.releaseRead();
    }
    await view.findAllByRole('radio');
    await waitFor(() => expect(view.getByRole('heading', { name: m.settings_reading_heading() })).toHaveFocus());
    await expect(name).toHaveValue('Local name');
    await expect(view.getByRole('group', { name: m.rwunsavedprefs_review() })).toBeVisible();
    await expect(recovery.commands).toHaveLength(0);
    await expect(recovery.reads).toHaveLength(initialReads + 2);
  },
};
