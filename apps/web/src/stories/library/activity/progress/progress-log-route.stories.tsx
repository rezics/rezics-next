import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  progressLogsStoryCursors as cursors,
  progressLogsStoryNote,
  setLibraryProgressLogsStory,
  type LibraryProgressLogsStory,
} from '../../../../kernel/fake/library-progress-logs-story';
import logsRecording from '../../../../kernel/recorded/library-published-logs.json';
import { m } from '../../../../paraglide/messages.js';
import { PageStory, pagePaths, pageReady } from '../../../page';

const meta = {
  title: 'Library/Progress/Progress Log Reader',
  id: 'pages-library-progress-log-reader',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Progress route uses recorded public snapshots from the viewer’s account. A stale log cursor restarts at the newest page, preserves change and unit positions and shows a recovery notice. See Progress Log Reader Recovery for additional states.',
      },
    },
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' },
      },
    },
  },
  globals: {},
  beforeEach() {
    setLibraryProgressLogsStory();
    return () => setLibraryProgressLogsStory();
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const sessionPath = pagePaths['library-progress-session'];
const sessionId = sessionPath.slice('/library/progress/'.length);
const retained = { changes: cursors.changes, units: cursors.units };

function path(logs?: string) {
  return `${sessionPath}?${new URLSearchParams({ ...retained, ...(logs ? { logs } : {}) })}`;
}

function scenario(value: LibraryProgressLogsStory, logs?: string) {
  return {
    beforeEach: () => setLibraryProgressLogsStory(value),
    render: () => <PageStory visitor="Signed In" path={path(logs)} />,
  };
}

async function logsRegion(canvasElement: HTMLElement) {
  await pageReady({ canvasElement });
  return within(await within(canvasElement).findByRole('region', { name: m.library_logs_heading() }));
}

function searchOf(link: HTMLElement) {
  return Object.fromEntries(new URL(link.getAttribute('href')!, document.baseURI).searchParams);
}

function sessionOf(link: HTMLElement) {
  return decodeURIComponent(
    new URL(link.getAttribute('href')!, document.baseURI).pathname.split('/library/progress/')[1]!,
  );
}

export const LongUnavailableSummaries: Story = {
  globals: {},
  ...scenario('long'),
  play: async ({ canvasElement }) => {
    const view = await logsRegion(canvasElement);
    const rows = view.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByRole('heading', { level: 3, name: m.thread_author_unknown() })).toBeVisible();
    const expand = within(rows[0]!).getByRole('button', { name: m.library_progress_log_reader_full_note() });
    const other = within(rows[2]!).getByRole('button', { name: m.library_progress_log_reader_full_note() });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(expand);
    expect(expand).toHaveAttribute('aria-expanded', 'true');
    expect(other).toHaveAttribute('aria-expanded', 'false');
    expect(canvasElement.ownerDocument.getElementById(expand.getAttribute('aria-controls')!)!.textContent).toBe(
      progressLogsStoryNote,
    );
    const more = await view.findByRole('link', { name: (_, link) => link.getAttribute('rel') === 'next' });
    expect(sessionOf(more)).toBe(sessionId);
    expect(searchOf(more)).toEqual({ ...retained, logs: cursors.next });
    expect(
      view.queryByRole('link', { name: (name) => name.startsWith(m.library_collections_first_page()) }),
    ).not.toBeInTheDocument();
  },
};

export const FirstEmpty: Story = {
  ...scenario('empty'),
  play: async ({ canvasElement }) => {
    const view = await logsRegion(canvasElement);
    expect(view.getByText(m.library_logs_empty())).toBeVisible();
    expect(view.queryByRole('link')).not.toBeInTheDocument();
  },
};

export const LaterEmptyWithContinuation: Story = {
  ...scenario('later-empty', cursors.later),
  play: async ({ canvasElement }) => {
    const view = await logsRegion(canvasElement);
    expect(view.getByText(m.library_progress_log_reader_page_empty())).toBeVisible();
    expect(view.queryByText(m.library_logs_empty())).not.toBeInTheDocument();
    const first = await view.findByRole('link', {
      name: (name) => name.startsWith(m.library_collections_first_page()),
    });
    const more = await view.findByRole('link', { name: (_, link) => link.getAttribute('rel') === 'next' });
    expect(sessionOf(first)).toBe(sessionId);
    expect(searchOf(first)).toEqual(retained);
    expect(searchOf(more)).toEqual({ ...retained, logs: cursors.next });
  },
};

export const StaleCursorRestart: Story = {
  ...scenario('restart', cursors.stale),
  play: async ({ canvasElement }) => {
    const view = await logsRegion(canvasElement);
    expect(view.getByText(logsRecording.publishedLogs[0]!.note!)).toBeVisible();
    expect(await view.findByText(m.library_my_logs_restarted())).toBeVisible();
    expect(view.queryByRole('navigation')).not.toBeInTheDocument();
  },
};
