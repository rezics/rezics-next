import { prepareStoryServerRequests } from '../../../../../.storybook/react-start';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  longPublishedLogNote,
  myLogsStoryActivity,
  setMyLogsStory,
  type MyLogsScenario,
} from '../../../../kernel/fake/my-logs';
import recording from '../../../../kernel/recorded/library-published-logs.json';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { fullDateTime } from '../../../../threads/byline';
import { PageStory } from '../../../page';

const meta = {
  title: 'Library/Published Logs/My Published Logs',
  id: 'pages-library-my-published-logs',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Actual history route and owner reader, using opt-in responses derived from the existing FULL published-log recording. Refusal, null-subject and pagination variations are constructed consumer examples. Open Kokoro to withdraw it, undo or return to history. Writes are simulated in memory.',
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

const render = () => (
  <PageStory
    visitor="Signed In"
    prepareFixture={prepareStoryServerRequests}
    prepareSessionOnEntry
    path="/library/logs"
  />
);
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

export const Owner: Story = { name: 'Open a log, withdraw it or undo', render, play: ready };
export const WithoutProgress: Story = {
  name: 'Reading progress withheld',
  render,
  parameters: { admitted: ['personal_library', 'collections'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.library_my_logs_denied());
    const activity = within(canvas.getByRole('navigation', { name: m.library_workspace_activity() }));
    await expect(activity.queryByRole('link', { name: m.library_progress_heading() })).toBeNull();
    await expect(activity.queryByRole('link', { name: m.library_activity_history() })).toBeNull();
    await expect(activity.getByRole('link', { name: m.library_activity_logs(), current: 'page' })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/logs`,
    );
    await expect(activity.getByRole('link', { name: m.library_activity_statistics() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/insights`,
    );
  },
};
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
export const LaterEmptyRecovery: Story = {
  beforeEach: scenario('empty'),
  render: () => <PageStory visitor="Signed In" path="/library/logs?cursor=older" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.library_my_logs_no_visible());
    setMyLogsStory('ready');
    await userEvent.click(canvas.getByRole('link', { name: m.library_my_logs_newest() }));
    await ready({ canvasElement });
  },
};
export const UnknownSubject: Story = { render, beforeEach: scenario('unknown') };
function retryHistory(state: 'denied' | 'unavailable' | 'preparing'): Story {
  return {
    render,
    beforeEach: scenario(state),
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const message =
        state === 'denied'
          ? m.library_my_logs_denied()
          : state === 'preparing'
            ? m.library_my_logs_preparing()
            : m.library_my_logs_unavailable();
      await canvas.findByText(message);
      await expect(canvas.queryByText(m.library_logs_empty())).toBeNull();
      const retry = await canvas.findByRole('button', { name: m.library_my_logs_retry() });
      retry.focus();
      setMyLogsStory('ready');
      await userEvent.keyboard('{Enter}');
      await ready({ canvasElement });
    },
  };
}
export const Denied = retryHistory('denied');
export const Unavailable = retryHistory('unavailable');
export const Preparing = retryHistory('preparing');
export const NewestPage: Story = {
  render,
  play: async (context) => {
    await ready(context);
    const canvas = within(context.canvasElement);
    const supplied = recording.publishedLogs[0]!;
    let list = await canvas.findByRole('list', { name: m.library_logs_heading() });
    let first = within(list).getAllByRole('listitem')[0]!;
    expect(first.querySelector('time')?.getAttribute('datetime')).toBe(supplied.publishedAt);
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
  render: () => (
    <PageStory
      visitor="Signed In"
      prepareFixture={prepareStoryServerRequests}
      prepareSessionOnEntry
      path="/library/logs?cursor=expired-epoch"
    />
  ),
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

async function logPreviewJourney({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const list = await canvas.findByRole('list', { name: m.library_logs_heading() });
  const rows = within(list).getAllByRole('listitem');
  const first = rows[0]!;
  const second = rows[1]!;
  const note = first.querySelector<HTMLDetailsElement>('details')!;
  const otherNote = second.querySelector<HTMLDetailsElement>('details')!;
  const summary = note.querySelector('summary')!;
  const fullText = note.querySelector('p')!;
  const preview = summary.querySelector<HTMLElement>('[aria-hidden="true"]')!;
  const link = await within(first).findByRole('link', { name: /.+/ });
  const destination = link.getAttribute('href')!;
  const selectedId = decodeURIComponent(destination.split('/').at(-1)!);
  const reads = myLogsStoryActivity();

  await expect(longPublishedLogNote.length).toBe(1000);
  await expect(rows).toHaveLength(2);
  await expect(note.open).toBe(false);
  await expect(otherNote.open).toBe(false);
  await expect(fullText).not.toBeVisible();
  await expect(preview).toBeVisible();
  await expect(preview.getBoundingClientRect().height).toBeLessThanOrEqual(
    parseFloat(getComputedStyle(preview).lineHeight) * 3 + 1,
  );
  await expect(note.scrollWidth).toBeLessThanOrEqual(note.clientWidth);
  await expect(reads.listReads).toBe(1);
  await expect(reads.detailReads).toBe(0);

  await userEvent.click(summary);
  await expect(note.open).toBe(true);
  await expect(otherNote.open).toBe(false);
  await expect(preview).not.toBeVisible();
  await expect(fullText).toBeVisible();
  await expect(fullText.textContent).toBe(longPublishedLogNote);
  await expect(fullText.querySelector('em')).toBeNull();
  await expect(note.scrollWidth).toBeLessThanOrEqual(note.clientWidth);

  await userEvent.click(otherNote.querySelector('summary')!);
  await expect(otherNote.open).toBe(true);
  await expect(note.open).toBe(true);
  await userEvent.click(summary);
  await expect(note.open).toBe(false);
  await expect(otherNote.open).toBe(true);
  await expect(myLogsStoryActivity()).toEqual(reads);
  await expect(link.getAttribute('href')).toBe(destination);

  // Follow the real selected-log reader and its existing owner publication controls.
  await userEvent.click(link);
  await canvas.findByRole('heading', { name: m.library_logs_page_heading() });
  const noteHeading = await canvas.findByRole('heading', { name: m.library_logs_note() });
  await expect(noteHeading.nextElementSibling?.textContent).toBe(longPublishedLogNote);
  const remove = await canvas.findByRole('button', { name: m.library_logs_delete() });
  await userEvent.click(remove);
  await expect(await canvas.findByRole('button', { name: m.library_logs_confirm_delete() })).toBeVisible();
  await userEvent.click(canvas.getByRole('button', { name: m.library_logs_cancel() }));
  await expect(canvas.getByRole('button', { name: m.library_logs_delete() })).toBeVisible();
  await expect(myLogsStoryActivity().detailId).toBe(selectedId);

  // Leave the canonical long story on its original, collapsed list for subsequent review.
  const back = await canvas.findByRole('link', { name: m.library_logs_back() });
  await expect(back.getAttribute('href')).toMatch(/\/library\/logs$/);
  await expect(back.getAttribute('href')).not.toContain('cursor=');
  await userEvent.click(back);
  await canvas.findByRole('heading', { name: m.library_my_logs_heading() });
  const restoredList = await canvas.findByRole('list', { name: m.library_logs_heading() });
  await expect(restoredList.querySelector<HTMLDetailsElement>('details')?.open).toBe(false);
}
