import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { myLogsStoryActivity, setMyLogsStory, type MyLogsScenario } from '../../../kernel/fake/my-logs';
import recording from '../../../kernel/recorded/library-published-logs.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { fullDateTime } from '../../../threads/byline';
import { PageStory } from '../../page';
import { logPreviewJourney } from '../../../../tests/log-preview-journey.test';

const meta = {
  title: 'Library/Published Logs/My Published Logs',
  id: 'pages-library-my-published-logs',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Actual history route and owner reader, using opt-in responses derived from the existing FULL published-log recording. Refusal, null-subject and pagination variations are constructed consumer examples. Ordinary Web review, native and privacy proof remain pending.',
      },
    },
  },
  beforeEach() {
    setMyLogsStory('ready');
    return () => setMyLogsStory();
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const render = () => <PageStory visitor="Signed In" path="/library/logs" />;
function scenario(value: MyLogsScenario) {
  return () => {
    setMyLogsStory(value);
  };
}
async function ready({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { name: m.library_my_logs_heading() });
  await expect(await canvas.findByText('Kokoro', { exact: true })).toBeVisible();
  await expect(canvas.queryByText(m.library_logs_empty())).toBeNull();
}

export const Owner: Story = { render, play: ready };
export const Empty: Story = {
  render,
  beforeEach: scenario('empty'),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.library_logs_empty());
  },
};
export const Long: Story = {
  render,
  beforeEach: scenario('long'),
  play: async (context) => {
    await context.step('Published logs remain scannable with expandable full notes', () => logPreviewJourney(context));
  },
};
export const UnknownSubject: Story = { render, beforeEach: scenario('unknown') };
export const Denied: Story = {
  render,
  beforeEach: scenario('denied'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_my_logs_denied());
    await expect(canvas.queryByText(m.library_logs_empty())).toBeNull();
  },
};
export const Unavailable: Story = {
  render,
  beforeEach: scenario('unavailable'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_my_logs_unavailable());
    await expect(canvas.queryByText(m.library_logs_empty())).toBeNull();
  },
};
export const Preparing: Story = { render, beforeEach: scenario('preparing') };
export const NewestPage: Story = {
  render,
  play: async (context) => {
    await ready(context);
    const canvas = within(context.canvasElement);
    const supplied = recording.publishedLogs[0]!;
    let list = await canvas.findByRole('list', { name: m.library_logs_heading() });
    let first = within(list).getAllByRole('listitem')[0]!;
    expect(first.querySelector('time')?.getAttribute('datetime')).toBe(supplied.publishedAt);
    const summary = first.querySelector('summary')!;
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await within(first).findByText(supplied.note!, { selector: 'p' })).toBeVisible();
    await expect(within(summary).getByText(m.library_progress_log_reader_collapse_note())).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: m.library_my_logs_next() }));
    await canvas.findByText(m.library_subject_unavailable());
    await userEvent.click(canvas.getByRole('link', { name: m.library_my_logs_next() }));
    await canvas.findByText(`${m.library_logs_session_state()}: ${m.library_progress_state_abandoned()}`);
    await userEvent.click(canvas.getByRole('link', { name: m.library_my_logs_previous() }));
    await canvas.findByText(m.library_subject_unavailable());
    await userEvent.click(canvas.getByRole('link', { name: m.library_my_logs_newest() }));
    await ready(context);
    list = await canvas.findByRole('list', { name: m.library_logs_heading() });
    first = within(list).getAllByRole('listitem')[0]!;
    await userEvent.click(
      within(first).getByRole('link', {
        name: m.library_my_logs_read({ title: 'Kokoro', date: fullDateTime(supplied.publishedAt, getLocale()) }),
      }),
    );
    await canvas.findByRole('heading', { name: m.library_logs_page_heading() });
    await expect(canvas.getByRole('heading', { name: m.library_logs_note() })).toBeVisible();
    await expect(await canvas.findByText(supplied.note!)).toBeVisible();
    const dates = canvas.getByRole('region', { name: m.library_logs_dates() });
    const published = dates.querySelector(`time[datetime="${supplied.publishedAt}"]`);
    await expect(published).toBeVisible();
    await expect(published?.textContent).toBe(fullDateTime(supplied.publishedAt, getLocale()));
    const subject = await canvas.findByRole('link', { name: 'Kokoro' });
    expect(subject.getAttribute('href')).toContain('/subjects/');
  },
};
export const Restarted: Story = {
  name: 'Restarted owner history is empty',
  beforeEach: scenario('restart-empty'),
  render: () => <PageStory visitor="Signed In" path="/library/logs?cursor=expired-epoch" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.library_logs_empty());
    await expect(canvas.getByText(m.library_my_logs_restarted())).toHaveAttribute('role', 'status');
  },
};
export const SignedOut: Story = {
  name: 'Signed out owner route requires sign in',
  render: () => <PageStory visitor="Signed Out" path="/library/logs" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const destination = `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/library/logs`)}`;
    await waitFor(() => expect(myLogsStoryActivity().listReads).toBe(0));
    expect(canvas.queryByText('Kokoro', { exact: true })).toBeNull();
    expect(canvas.queryByRole('list', { name: m.library_logs_heading() })).toBeNull();
    expect(canvas.queryByText(m.library_logs_empty())).toBeNull();
    const signIn =
      canvas.queryByRole('link', { name: m.library_my_logs_sign_in() }) ??
      canvas.queryByRole('link', { name: m.account_sign_in() });
    if (signIn) expect(signIn).toHaveAttribute('href', destination);
    else {
      const url = new URL(window.location.href);
      expect(`${url.pathname}${url.search}`).toBe(destination);
    }
  },
};
