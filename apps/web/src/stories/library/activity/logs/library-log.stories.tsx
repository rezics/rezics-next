import { prepareCredit, visitCredit } from '../../../account/profile/credit-visit';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../../.storybook/react-start';
import { storyViewerId } from '../../../../kernel/fake/identities';
import { sessionQuery } from '../../../../session/query';
import { getLocale } from '../../../../paraglide/runtime.js';
import recording from '../../../../kernel/recorded/library-published-log.json';
import {
  longPublishedLogNote,
  myLogsStoryActivity,
  setMyLogsStory,
  type MyLogsScenario,
} from '../../../../kernel/fake/my-logs';
import { m } from '../../../../paraglide/messages.js';
import { PageStory, libraryLogReady, pagePaths, type PageStoryContext } from '../../../page';

const meta = {
  title: 'Library/Published Logs/Published Log Workflow',
  id: 'pages-library-published-log',
  parameters: { layout: 'fullscreen' },
  beforeEach() {
    setMyLogsStory();
    return () => setMyLogsStory();
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const SignedIn: Story = {
  name: 'Signed In',
  play: libraryLogReady,
  render: () => <PageStory prepareFixture={prepareCredit} visitor="Signed In" path={pagePaths['library-log']} />,
};
export const SignedOut: Story = {
  name: 'Signed Out',
  play: async (context) => {
    await libraryLogReady(context);
    await visitCredit(context.canvasElement);
  },
  render: () => <PageStory prepareFixture={prepareCredit} visitor="Signed Out" path={pagePaths['library-log']} />,
};

// Constructed response variations through the real public route.
function publicScenario(value: MyLogsScenario) {
  return () => setMyLogsStory(value);
}
const publicRoute = () => (
  <PageStory prepareFixture={prepareCredit} visitor="Signed Out" path={pagePaths['library-log']} />
);
export const DeletedAuthor: Story = {
  name: 'Reading note retained after account deletion',
  beforeEach: publicScenario('public-deleted-author'),
  render: publicRoute,
  play: async (context) => {
    await libraryLogReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.thread_author_deleted())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: /@mira/ })).toBeNull();
  },
};
export const Refused: Story = {
  beforeEach: publicScenario('public-refused'),
  render: publicRoute,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: m.error_heading() });
    expect(canvas.queryByText('Kokoro', { exact: true })).toBeNull();
  },
};
export const Withdrawn: Story = {
  beforeEach: publicScenario('public-withdrawn'),
  render: publicRoute,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: m.not_found_heading() });
  },
};
export const UnavailableRecovery: Story = {
  beforeEach: publicScenario('public-recovery'),
  render: publicRoute,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { level: 1, name: m.error_heading() });
    await userEvent.click(canvas.getByRole('button', { name: m.status_retry() }));
    await libraryLogReady(context);
    expect(canvas.queryByRole('button', { name: m.library_logs_delete() })).toBeNull();
  },
};

const publication = recording.publishedLog;
const address = () => `/${getLocale()}/logs/${publication.id}`;

async function withoutOwnerControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await expect(canvas.queryByRole('link', { name: m.library_logs_back() })).toBeNull();
  await expect(canvas.queryByRole('button', { name: m.library_logs_delete() })).toBeNull();
  await expect(canvas.queryByRole('button', { name: m.library_logs_confirm_delete() })).toBeNull();
}

export const LongPublicNote: Story = {
  name: 'Read a long public note and return from the credited reader',
  beforeEach: publicScenario('long'),
  render: publicRoute,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const read = async () => {
      const heading = await canvas.findByRole('heading', { name: m.library_logs_note() });
      const note = heading.nextElementSibling!;
      await expect(note).toBeVisible();
      await expect(note.textContent).toBe(longPublishedLogNote);
      await expect(note.querySelector('em')).toBeNull();
      await expect(note.scrollWidth).toBeLessThanOrEqual(note.clientWidth);
      await expect(myLogsStoryActivity().detailId).toBe(publication.id);
      await withoutOwnerControls(canvasElement);
    };
    await read();
    await visitCredit(canvasElement);
    await read();
  },
};

let visit: PageStoryContext;
const ownerRoute = () => (
  <PageStory
    visitor="Signed In"
    path="/library/logs"
    prepareFixture={prepareStoryServerRequests}
    prepareSessionOnEntry
    onReady={(context) => {
      visit = context;
    }}
  />
);

async function openAsOwner(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const list = await canvas.findByRole('list', { name: m.library_logs_heading() });
  const link = within(list).getByRole('link', { name: /Kokoro/ });
  await expect(link).toHaveAttribute('href', address());
  await userEvent.click(link);
  const button = await canvas.findByRole('button', { name: m.library_logs_delete() });
  await expect(button).toBeEnabled();
  await expect(canvas.getByText(publication.note!)).toBeVisible();
  await expect(visit.router.state.location.publicHref).toBe(address());
  // Stop before confirming. The next read changes the decision in this mounted route.
  await userEvent.click(button);
  return canvas.findByRole('button', { name: m.library_logs_confirm_delete() });
}

export const OwnerReadRefused: Story = {
  name: 'Access refused while reviewing withdrawal',
  parameters: {
    docs: {
      description: {
        story:
          'A constructed 403 on the active route replaces the public note and the open withdrawal choice. Losing the session alone keeps a published note readable.',
      },
    },
  },
  beforeEach: publicScenario('ready'),
  render: ownerRoute,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const confirm = await openAsOwner(canvasElement);
    // Constructed Web refusal. Another reader normally receives the public snapshot without a revision.
    setMyLogsStory('public-refused');
    await visit.router.invalidate();
    await canvas.findByRole('heading', { level: 1, name: m.error_heading() });
    await expect(visit.router.state.location.publicHref).toBe(address());
    await expect(myLogsStoryActivity().detailId).toBe(publication.id);
    await expect(confirm).not.toBeInTheDocument();
    await expect(canvas.queryByText('Kokoro')).toBeNull();
    await expect(canvas.queryByText(publication.note!)).toBeNull();
    await withoutOwnerControls(canvasElement);
  },
};

async function observeReader(signedIn: boolean) {
  setStoryRequestContext({
    visitor: signedIn ? 'Signed In' : 'Signed Out',
    url: visit.router.state.location.publicHref,
  });
  const session = await visit.queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
  await expect(session.subject).toBe(signedIn ? storyViewerId : null);
}

async function returnToUnavailableLog(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const confirm = await openAsOwner(canvasElement);
  await observeReader(false);
  await waitFor(() => expect(confirm).not.toBeInTheDocument());
  await withoutOwnerControls(canvasElement);
  await expect(canvas.getByText(publication.note!)).toBeVisible();

  setMyLogsStory('public-recovery');
  await observeReader(true);
  const retry = await canvas.findByRole('button', { name: m.access_reload() });
  await expect(retry).toBeEnabled();
  await expect(myLogsStoryActivity()).toMatchObject({ detailId: publication.id, detailReads: 1 });
  await expect(canvas.getByText(m.exposure_actions_unavailable())).toBeVisible();
  await expect(canvas.getByText(publication.note!)).toBeVisible();
  await withoutOwnerControls(canvasElement);
  return retry;
}

export const OwnerReadUnavailable: Story = {
  name: 'Read only while the returning owner cannot check access',
  beforeEach: publicScenario('ready'),
  render: ownerRoute,
  play: async ({ canvasElement }) => {
    await returnToUnavailableLog(canvasElement);
  },
};

export const OwnerReadRecovery: Story = {
  ...OwnerReadUnavailable,
  name: 'Recover controls when the same reader returns',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retry = await returnToUnavailableLog(canvasElement);
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('button', { name: m.library_logs_delete() })).toBeEnabled();
    await expect(canvas.getByRole('group', { name: m.library_logs_page_heading() })).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: m.library_logs_confirm_delete() })).toBeNull();
    await expect(retry).not.toBeInTheDocument();
    await expect(canvas.getByText(publication.note!)).toBeVisible();
    await expect(visit.router.state.location.publicHref).toBe(address());
    await expect(myLogsStoryActivity()).toMatchObject({ detailId: publication.id, detailReads: 2 });
  },
};
