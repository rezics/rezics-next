import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLocation } from '@tanstack/react-router';
import { shelfDisplay, validateShelfSearch } from '../../../library/shelf/shelf-params';
import { AppShell } from '../../../shell/shell';
import { expect, spyOn, userEvent, waitFor, within } from 'storybook/test';
import {
  bulkStatusSender,
  type BulkStatusOperation,
  type BulkStatusPreviewRequest,
} from '../../../library/bulk-status';
import type { PersonalLibraryEntry, PersonalLibraryView } from '../../../library/shelf/entries-read';
import { PersonalShelfOrigin, type ShelfOrigin } from '../../../library/shelf/personal-shelf-origin';
import { createShelfLabelWork, PersonalShelfLabelSelection } from '../../../library/shelf/shelf-label-selection';
import { statusSelectionReader } from '../../../library/shelf/selection-page';
import { inventoryRow } from '../../../library/shelf/inventory/csv';
import { PersonalLibraryPage } from '../../../library/shelf/entries-page';
import { continueProgress } from '../../../library/continue/continue-read';
import type { ContinueView } from '../../../library/continue/continue-source';
import { recordedContinueSessions } from '../../../kernel/fake/library-continue';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { m } from '../../../paraglide/messages.js';
import { readerStateText } from '../../../shell/reader-facts';
import { getLocale } from '../../../paraglide/runtime.js';
import { chooseShelfView, libraryShortcuts, openShelfView, phoneLibrary } from '../navigation';
import { PatternStory } from '../../page';
import recordedDefinitions from '../../../kernel/recorded/definitions-release.json';
import { libraryStateOptions } from '../../../library/profiles';
import { contextExampleRelease } from './work-context-examples';
import { prepareShelfWorkContext } from '../../../library/shelf/shelf-work-context/context';
import type { Release } from '../../../subject/definitions';
import { resetLabelAssignmentStory, setLibraryLabelStorySizes } from '../../../kernel/fake/library-label-assignments';
import { setLibraryEntriesStoryMode } from '../../../kernel/fake/library-entries-story';

const meta = {
  title: 'Library/Shelf/Selection and sorting',
  id: 'patterns-library-personal-library',
  beforeEach: () => setLibraryEntriesStoryMode('recorded'),
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'reading_progress', 'library_continue.list', 'collections'],
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Exercise the actual page's consumer states; the current native adapter remains explicitly unavailable. */
function render(state: ContinueView) {
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  return (
    <PatternStory visitor="Signed In" path="/library">
      <AppShell>
        <PersonalLibraryPage
          page={{ signedIn: true, entries: [], next: null }}
          continueState={state}
          locale={getLocale()}
          display={{ layout: 'grid', size: 'm' }}
        />
      </AppShell>
    </PatternStory>
  );
}

function example(state: ContinueView): Story {
  return { render: () => render(state) };
}

export const ContinueAbsent: Story = {
  name: 'Continue destination with no current sessions',
  tags: ['!dev', 'interaction'],
  ...example({ state: 'loaded', entries: [], next: null }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_heading() })).toBeVisible();
    await expect(canvas.queryByRole('heading', { level: 2, name: m.library_progress_index_list_heading() })).toBeNull();
    await expect(canvas.queryByRole('region', { name: m.library_progress_index_list_heading() })).toBeNull();
    await expect(canvas.getByRole('heading', { level: 2, name: m.library_tracked_entries() })).toBeVisible();
    const empty = await canvas.findByRole('heading', { level: 3, name: m.library_entries_page_empty() });
    const panel = empty.closest<HTMLElement>('[data-slot="empty-state"]')!;
    await expect(within(panel).getByRole('link', { name: m.library_browse() })).toHaveAttribute(
      'href',
      `/${getLocale()}/catalogue`,
    );
    await expect(canvas.queryByText(m.library_empty_title())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_view() })).toBeNull();
    await expect(canvas.queryByText(m.library_shelf_view_details())).toBeNull();
    await expect(canvasElement.querySelector('[data-shelf-sort]')).toBeNull();
    await expect(canvas.queryByText(m.library_continue_empty())).toBeNull();
    const destinations = await libraryShortcuts(canvasElement, m.library_nav_tracked_entries());
    const link = within(destinations).getByRole('link', { name: m.library_continue() });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', `/${getLocale()}/library/continue`);
    if (phoneLibrary()) {
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(destinations).not.toBeInTheDocument());
      await expect(
        canvas.getByRole('button', {
          name: `${m.library_nav_tracked_entries()} ${m.library_nav_selector()}`,
        }),
      ).toHaveFocus();
    }
  },
};

export const ContinuePresent: Story = {
  name: 'Exact resume link for one session',
  tags: ['!dev', 'interaction'],
  render: () => {
    const session = recordedContinueSessions(getLocale())[0]!;
    return render({
      state: 'loaded',
      entries: [
        {
          subjectId: session.subjectId,
          label: session.subject.label.value,
          language: session.subject.label.language,
          summary: session.subject,
          progress: continueProgress(session),
        },
      ],
      next: null,
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const session = recordedContinueSessions(getLocale())[0]!;
    await expect(
      await canvas.findByRole('heading', { level: 2, name: m.library_progress_index_list_heading() }),
    ).toBeVisible();
    await expect(
      await canvas.findByRole('link', { name: m.home_continue_label({ title: session.subject.label.value }) }),
    ).toHaveAttribute('href', `/${getLocale()}/library/progress/${encodeURIComponent(session.id)}`);
    await expect(canvas.queryByText(m.library_continue_empty())).toBeNull();
  },
};

function uncertain(state: ContinueView, message: () => string): Story {
  return {
    ...example(state),
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await expect(
        await canvas.findByRole('heading', { level: 2, name: m.library_progress_index_list_heading() }),
      ).toBeVisible();
      await expect(await canvas.findByText(message(), { exact: true })).toBeVisible();
      await expect(canvas.queryByText(m.library_continue_empty())).toBeNull();
    },
  };
}

export const ContinuePreparing: Story = uncertain({ state: 'preparing', retryAfter: 30 }, () =>
  m.library_continue_preparing(),
);
export const ContinueUnknown: Story = uncertain({ state: 'unknown' }, () => m.library_continue_loading());
export const ContinueUnavailable: Story = uncertain({ state: 'unavailable', status: 503 }, () =>
  m.library_continue_unavailable(),
);

export const TypePickerSecondPage: Story = {
  name: 'Type chooser, another bounded page',
  ...example({ state: 'loaded', entries: [], next: null }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const action = await canvas.findByRole('button', { name: m.library_type_action({ type: m.library_types_all() }) });
    await waitFor(() => expect(action).toBeEnabled());
    await userEvent.click(action);
    const dialog = within(await within(document.body).findByRole('dialog', { name: m.library_types_heading() }));
    await userEvent.click(
      await dialog.findByRole('button', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.library_types_heading()].join(' · '),
      }),
    );
    await expect(
      await dialog.findByRole('button', {
        name: [m.search_window_previous(), m.library_window_number({ page: 1 }), m.library_types_heading()].join(' · '),
      }),
    ).toBeVisible();
    await expect(
      dialog.queryByRole('button', {
        name: [m.search_window_next(), m.library_window_number({ page: 3 }), m.library_types_heading()].join(' · '),
      }),
    ).toBeNull();
    await expect(dialog.getByRole('link', { name: m.library_types_all() })).toBeVisible();
  },
};

function ChronologicalPage({ page }: { page: PersonalLibraryView }) {
  const location = useLocation();
  return (
    <PersonalLibraryPage
      page={page}
      continueState={{ state: 'loaded', entries: [], next: null }}
      locale={getLocale()}
      display={shelfDisplay(validateShelfSearch(location.search))}
    />
  );
}

function chronological(
  page: PersonalLibraryView,
  path = '/library?orderBy=finishedAt&direction=asc&layout=table',
): Story {
  return {
    render: () => {
      setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
      return (
        <PatternStory visitor="Signed In" path={path}>
          <AppShell>
            <ChronologicalPage page={page} />
          </AppShell>
        </PatternStory>
      );
    },
  };
}

export const ChronologicalOrder: Story = {
  ...chronological({
    signedIn: true,
    sort: { orderBy: 'finishedAt', direction: 'asc' },
    sortExplicit: true,
    entries: [
      {
        subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000011',
        state: 'reading.arc-1',
        stateLabel: 'Reading',
        revision: 1,
        incarnationId: '0192f3a0-6c1e-7b2a-9d4e-000000000012',
        createdAt: '2026-01-01T00:00:00.123456Z',
        updatedAt: '2026-01-02T00:00:00.123456Z',
        lastActivityAt: '2026-01-03T00:00:00.123456Z',
        finishedAt: null,
        subject: null,
        changeKey: '0192f3a0-6c1e-7b2a-9d4e-000000000031',
        removeKey: '0192f3a0-6c1e-7b2a-9d4e-000000000032',
      },
      {
        subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
        state: 'completed',
        get stateLabel() {
          return readerStateText('schema:Book', 'completed', getLocale())!;
        },
        revision: 2,
        createdAt: '2026-01-01T00:00:00.123456Z',
        updatedAt: '2026-01-02T00:00:00.123456Z',
        lastActivityAt: '2026-01-04T00:00:00.123456Z',
        finishedAt: '2026-01-02T00:00:00.123456Z',
        subject: {
          id: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
          type: 'schema:Book',
          types: ['schema:Book'],
          label: { value: 'A completed book', language: 'en' },
          cover: null,
        },
        changeKey: '0192f3a0-6c1e-7b2a-9d4e-000000000033',
        removeKey: '0192f3a0-6c1e-7b2a-9d4e-000000000034',
      },
    ],
    next: 'constructed-next-page',
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.library_heading(), level: 1 });
    await expect(
      await canvas.findByRole('button', {
        name: [m.library_sort_by(), m.library_sort_finished(), m.library_sort_oldest()].join(' '),
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('link', {
        name: (name) => name.includes(m.prq_next()) && name.includes(m.rwshelfspot_page_links()),
      }),
    ).toHaveAttribute(
      'href',
      `/${getLocale()}/library?orderBy=finishedAt&direction=asc&layout=table&cursor=constructed-next-page`,
    );
    // Unsupported columns are plain headings; the three native dates carry the only sort buttons.
    await expect(
      canvas.getByRole('columnheader', { name: m.library_column_title() }).querySelector('button'),
    ).toBeNull();
    await expect(canvas.getByRole('columnheader', { name: m.library_sort_finished() })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
  },
};

export const ChronologicalPreparing: Story = chronological({
  signedIn: true,
  entries: [],
  next: null,
  readState: 'preparing',
  sort: { orderBy: 'finishedAt', direction: 'asc' },
});
export const ChronologicalDenied: Story = chronological({
  signedIn: true,
  entries: [],
  next: null,
  readState: 'denied',
  sort: { orderBy: 'finishedAt', direction: 'asc' },
});
export const ChronologicalUnavailable: Story = chronological({
  signedIn: true,
  entries: [],
  next: null,
  readState: 'unavailable',
  sort: { orderBy: 'finishedAt', direction: 'asc' },
});

// Constructed outcomes exercise the shelf at its server-function boundary.
const selectionId = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(6000 + n).padStart(12, '0')}`;
function selectionEntries(
  titles = ['A new reading state', 'A concurrent change', 'A restricted entry', 'Already in this state'],
): PersonalLibraryEntry[] {
  const options = libraryStateOptions(recordedDefinitions.release as unknown as Release, 'schema:Book', getLocale());
  return titles.map((title, index) => {
    const n = index + 1;
    return {
      subjectId: selectionId(n),
      state: options[n === 4 ? 1 : 0]!.id,
      stateLabel: options[n === 4 ? 1 : 0]!.label.text,
      stateOptions: options,
      revision: 2,
      incarnationId: selectionId(100 + n),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      subject: {
        id: selectionId(n),
        type: 'schema:Book',
        types: ['schema:Book'],
        label: {
          value: title,
          language: 'en',
        },
        cover: null,
      },
      changeKey: crypto.randomUUID(),
      removeKey: crypto.randomUUID(),
    };
  });
}
function RefreshedStatusShelf() {
  const [entries, setEntries] = useState(() => selectionEntries());
  return (
    <PersonalLibraryPage
      page={{ signedIn: true, entries, next: null }}
      continueState={{ state: 'loaded', entries: [], next: null }}
      locale={getLocale()}
      display={{ layout: 'list', size: 'm' }}
      isCurrent={() => true}
      refreshAfterBulk={async () => {
        const status = entries[0]!.stateOptions![1]!;
        return () =>
          setEntries(
            entries.map((entry, index) =>
              index
                ? entry
                : {
                    ...entry,
                    revision: entry.revision + 1,
                    state: status.id,
                    stateLabel: status.label.text,
                    changeKey: crypto.randomUUID(),
                    removeKey: crypto.randomUUID(),
                  },
            ),
          );
      }}
    />
  );
}

function selectionExample(scenario: 'standard' | 'incompatible' | 'ambiguous' | 'editions' = 'standard'): Story {
  return {
    parameters: {
      admitted: [
        'personal_library',
        'reading_progress',
        'collections',
        'library_operation.preview',
        'library_operation.confirm',
        'library_operation.get',
        'library_operation.outcomes',
      ],
    },
    render: () => {
      const entries = selectionEntries(
        scenario === 'editions'
          ? ['Kokoro', 'Kokoro']
          : scenario === 'ambiguous'
            ? [
                'Winter Light',
                'Night Ferry',
                '',
                'The long walk from the western station to the river',
                'Whisper',
                'Winter Light',
                'Atlas',
              ]
            : undefined,
      );
      if (scenario === 'editions') {
        setLibraryLabelStorySizes({ scenario: 'editions', subject: 1 });
        resetLabelAssignmentStory();
        entries.forEach((entry, index) => {
          entry.facts = { 'schema:datePublished': [{ kind: 'time', year: index === 0 ? 1997 : 2018 }] };
          entry.workContext = prepareShelfWorkContext(entry, contextExampleRelease, getLocale());
        });
      }
      if (scenario === 'ambiguous') {
        for (const [index, author, year] of [
          [0, 'Min Park', 1997],
          [5, 'Elena Costa', 2018],
        ] as const) {
          const entry = entries[index]!;
          entry.facts = {
            'schema:author': [{ kind: 'item', id: selectionId(700 + index), labels: { en: author } }],
            'schema:datePublished': [{ kind: 'time', year }],
          };
          entry.workContext = prepareShelfWorkContext(entry, contextExampleRelease, getLocale());
        }
      }
      if (scenario === 'incompatible')
        entries[1] = {
          ...entries[1]!,
          stateOptions: [{ ...entries[0]!.stateOptions![0]!, label: { text: 'A different meaning', lang: 'en' } }],
        };
      setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
      return (
        <PatternStory visitor="Signed In" path="/library">
          <AppShell>
            <PersonalLibraryPage
              page={{ signedIn: true, entries, next: null }}
              continueState={{ state: 'loaded', entries: [], next: null }}
              locale={getLocale()}
              display={{ layout: 'grid', size: 'm' }}
            />
          </AppShell>
        </PatternStory>
      );
    },
  };
}
function statusResponses(loseConfirmation = false, count = 4, shelf?: PersonalLibraryEntry[]) {
  const id = selectionId(500);
  const outcomes = (
    [
      ['applied', null],
      ['conflict', 'revision_mismatch'],
      ['denied', 'target_denied'],
      ['no_effect', null],
      ...Array.from({ length: count - 4 }, () => ['applied', null] as const),
    ] as const
  ).map(([state, reason], index) => ({
    ordinal: String(index),
    target: { family: 'subject' as const, id: selectionId(index + 1) },
    subjectId: selectionId(index + 1),
    memberId: null,
    resultingMemberId: null,
    state,
    reason,
    deletion: null,
    memberDeletion: null,
  }));
  let state = '';
  let targets: readonly string[] = [];
  let confirmed = false;
  let confirmationKey: string | undefined;
  const operation = (phase: BulkStatusOperation['phase']): BulkStatusOperation => {
    const landed = phase === 'completed' ? 1 : 0;
    return {
      id,
      route: 1,
      action: 'set_status',
      selectionKind: 'explicit',
      selectionSource: null,
      state,
      collectionId: null,
      phase,
      selectionComplete: true,
      occurrencesComplete: true,
      cancelRequested: false,
      counts: {
        scannedCandidates: count,
        selectedSubjects: count,
        scannedOccurrences: 0,
        capturedOccurrences: 0,
        targets: count,
        pending: landed ? 0 : count,
        reconciling: 0,
        applied: landed ? count - (shelf ? 0 : 3) : 0,
        no_effect: shelf ? 0 : landed,
        conflict: shelf ? 0 : landed,
        denied: shelf ? 0 : landed,
        failed: 0,
        cancelled: 0,
      },
      summary: null,
      admittedAt: '2026-11-03T01:00:00.000Z',
      targetBoundAt: null,
      expiresAt: shelf ? new Date(Date.now() + 3600000).toISOString() : '2026-11-04T01:00:00.000Z',
      resultsExpireAt: shelf ? new Date(Date.now() + 7200000).toISOString() : '2026-11-05T01:00:00.000Z',
      finishedAt: landed ? '2026-11-03T02:00:00.000Z' : null,
      reason: null,
    };
  };
  const preview = spyOn(bulkStatusSender, 'preview').mockImplementation(async ({ body }) => {
    const request = JSON.parse(body) as BulkStatusPreviewRequest;
    targets = request.selection.targets.map((target) => target.subjectId);
    if (shelf) {
      count = targets.length;
      confirmed = false;
      confirmationKey = undefined;
    } else expect(targets).toEqual(outcomes.map((item) => item.subjectId));
    state = request.state;
    return operation('preview');
  });
  const confirm = spyOn(bulkStatusSender, 'confirm').mockImplementation(async ({ operationId, idempotencyKey }) => {
    expect(operationId).toBe(id);
    confirmationKey ??= idempotencyKey;
    expect(idempotencyKey).toBe(confirmationKey);
    confirmed = true;
    if (loseConfirmation) {
      loseConfirmation = false;
      throw new TypeError('Confirmation response lost');
    }
    return operation('queued');
  });
  const read = spyOn(bulkStatusSender, 'read').mockImplementation(async ({ operationId }) => {
    expect(operationId).toBe(id);
    if (!shelf) return { operation: operation('completed'), outcomes };
    return {
      operation: operation(confirmed ? 'completed' : 'preview'),
      outcomes: targets.map((subjectId, index) => ({
        ...outcomes[0]!,
        ordinal: String(index),
        target: { family: 'subject' as const, id: subjectId },
        subjectId,
        state: confirmed ? ('applied' as const) : ('pending' as const),
      })),
    };
  });
  return () => {
    preview.mockRestore();
    confirm.mockRestore();
    read.mockRestore();
  };
}

function assistantEntries() {
  const entries = selectionEntries([
    'Winter Light',
    'Night Ferry',
    'Quiet Waters',
    'North Star',
    'Whisper',
    'Winter Light',
    'Atlas',
  ]);
  entries.forEach((entry, index) => {
    entry.audience = index === 5 ? 'public' : 'private';
    if (index === 0 || index === 5) {
      entry.facts = { 'schema:datePublished': [{ kind: 'time', year: index === 0 ? 1997 : 2018 }] };
      entry.workContext = prepareShelfWorkContext(entry, contextExampleRelease, getLocale());
    }
  });
  return entries;
}

function assistantStory(changed: boolean): Story {
  return {
    ...selectionExample(),
    beforeEach() {
      setLibraryEntriesStoryMode('recorded');
      const entries = assistantEntries();
      const reset = statusResponses(true, entries.length, entries);
      const read = spyOn(statusSelectionReader, 'read').mockImplementation(async () =>
        entries.map((entry, index) => ({
          subjectId: entry.subjectId,
          revision: changed && index === 0 ? entry.revision + 1 : entry.revision,
          incarnationId: entry.incarnationId!,
          audience: entry.audience!,
          inventory: inventoryRow(entry),
        })),
      );
      return () => {
        reset();
        read.mockRestore();
      };
    },
    render() {
      const origin: ShelfOrigin = {
        viewer: () => selectionId(990),
        current: () => true,
        capture: () => () => true,
        watch: () => () => {},
        headers: () => new Headers({ 'x-csrf-token': 'shelf-story' }),
        version: () => 'shelf-story',
      };
      const locale = getLocale();
      return (
        <PatternStory visitor="Signed In" path="/library">
          <AppShell>
            <PersonalShelfOrigin.Provider value={origin}>
              <PersonalShelfLabelSelection.Provider
                value={{
                  address: { locale, orderBy: 'lastActivity', direction: 'desc', state: null, type: null },
                  selection: null,
                  work: createShelfLabelWork(),
                }}
              >
                <PersonalLibraryPage
                  page={{ signedIn: true, entries: assistantEntries(), next: null }}
                  continueState={{ state: 'loaded', entries: [], next: null }}
                  locale={locale}
                  display={{ layout: 'grid', size: 'm' }}
                />
              </PersonalShelfLabelSelection.Provider>
            </PersonalShelfOrigin.Provider>
          </AppShell>
        </PatternStory>
      );
    },
  };
}

export const AssistantStatus = assistantStory(false);
export const AssistantStatusChanged = assistantStory(true);

async function reviewSelection(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
  const select = await canvas.findByRole('button', { name: m.library_selection_page() });
  await waitFor(() => expect(select).toBeEnabled());
  await userEvent.click(select);
  await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_review() }));
  const dialog = await within(document.body).findByRole('dialog', { name: m.library_selection_review_title() });
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}

async function confirmStatus(canvasElement: HTMLElement) {
  const review = await reviewSelection(canvasElement);
  const options = libraryStateOptions(recordedDefinitions.release as unknown as Release, 'schema:Book', getLocale());
  await userEvent.click(review.getByRole('combobox', { name: m.library_selection_state() }));
  await userEvent.click(await within(document.body).findByRole('option', { name: options[1]!.label.text }));
  await userEvent.click(review.getByRole('button', { name: m.library_bulk_status_review() }));
  const canvas = within(canvasElement);
  await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  const confirm = await canvas.findByRole('button', { name: m.library_bulk_status_confirm() });
  await waitFor(() => expect(confirm).toBeEnabled());
  await userEvent.click(confirm);
}

export const SelectedPartialOutcomes: Story = {
  ...selectionExample(),
  name: 'Selected entries, partial outcomes',
  beforeEach: () => statusResponses(),
  render: () => (
    <PatternStory visitor="Signed In" path="/library">
      <AppShell>
        <RefreshedStatusShelf />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    await confirmStatus(canvasElement);
    await within(canvasElement).findByRole('heading', { name: m.library_selection_results() });
    const options = libraryStateOptions(recordedDefinitions.release as unknown as Release, 'schema:Book', getLocale());
    await expect(
      within(canvasElement).getByText(m.library_bulk_status_requested({ status: options[1]!.label.text })),
    ).toBeVisible();
    const shelf = within(canvasElement.querySelector<HTMLElement>('[data-personal-library-shelf-focus]')!);
    await waitFor(() => expect(shelf.getAllByText(options[1]!.label.text)).toHaveLength(2));
    for (const state of ['applied', 'conflict', 'denied', 'no_effect']) {
      await expect(canvasElement.querySelectorAll(`[data-bulk-status-outcome="${state}"]`)).toHaveLength(1);
    }
  },
};

export const SelectedUnknownRecovered: Story = {
  ...selectionExample(),
  name: 'Selected entries, lost confirmation recovered',
  beforeEach: () => statusResponses(true),
  play: async ({ canvasElement }) => {
    await confirmStatus(canvasElement);
    const canvas = within(canvasElement);
    await canvas.findByText(m.library_bulk_status_confirmation_uncertain());
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: m.library_bulk_status_retry_confirmation() })).toBeEnabled(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.library_bulk_status_retry_confirmation() }));
    await expect(await canvas.findByRole('heading', { name: m.library_selection_results() })).toBeVisible();
  },
};

export const SelectedAmbiguousTitles: Story = {
  ...selectionExample('ambiguous'),
  name: 'Selected entries, missing and repeated titles across review pages',
  play: async ({ canvasElement }) => {
    const review = await reviewSelection(canvasElement);
    await expect(review.getByText('Min Park')).toBeVisible();
    await expect(review.queryByText(selectionId(1))).toBeNull();
    await expect(review.getByRole('button', { name: (label) => label.startsWith(m.resource_id_copy()) })).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.library_window_number({ page: 2 }) }));
    await expect(review.getByText('Elena Costa')).toBeVisible();
    await expect(review.queryByRole('button', { name: (label) => label.startsWith(m.resource_id_copy()) })).toBeNull();
    await userEvent.click(review.getByRole('button', { name: m.library_window_number({ page: 1 }) }));
    await expect(review.getByText('Min Park')).toBeVisible();
  },
};

export const SelectedStatusAcrossPages: Story = {
  ...selectionExample('ambiguous'),
  name: 'Selected entries, confirm across review pages',
  globals: { viewport: { value: 'phone390' } },
  parameters: {
    ...selectionExample('ambiguous').parameters,
    docs: {
      description: {
        story:
          'Review all seven entries, including the two authors of Winter Light. One entry already has the requested status. Confirm to see simulated results for four changes, one conflict, one denial and one unchanged entry.',
      },
    },
  },
  beforeEach: () => statusResponses(false, 7),
  play: async ({ canvasElement }) => {
    const review = await reviewSelection(canvasElement);
    const options = libraryStateOptions(recordedDefinitions.release as unknown as Release, 'schema:Book', getLocale());
    await userEvent.click(review.getByRole('button', { name: m.library_window_number({ page: 2 }) }));
    await expect(review.getByText('Elena Costa')).toBeVisible();
    await userEvent.click(review.getByRole('combobox', { name: m.library_selection_state() }));
    await userEvent.click(await within(document.body).findByRole('option', { name: options[1]!.label.text }));
    const estimate = m.library_bulk_status_estimate({ changes: 6, already: 1 });
    await expect(review.getByText(estimate)).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.library_bulk_status_review() }));
    const preview = within(await within(canvasElement).findByRole('region', { name: m.library_bulk_status_journey() }));
    await expect(await preview.findByText(estimate)).toBeVisible();
    await expect(preview.getByText('Min Park')).toBeVisible();
    await expect(preview.getByRole('button', { name: m.library_bulk_status_confirm() })).toBeEnabled();
  },
};

export const SelectedOneEdition: Story = {
  ...selectionExample('editions'),
  name: 'Selected entries, one of two editions',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
    await userEvent.click(canvas.getAllByRole('checkbox', { name: /Kokoro/ })[0]!);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_review() }));
    const review = within(await within(document.body).findByRole('dialog', { name: m.library_selection_review() }));
    await expect(await review.findByText('1997')).toBeVisible();
    await expect(review.queryByText('2018')).toBeNull();
    await expect(review.getByRole('combobox', { name: m.library_selection_state_single() })).toBeEnabled();
  },
};

export const SelectedNoCommonState: Story = {
  ...selectionExample('incompatible'),
  name: 'Selected entries, no common state',
  play: async ({ canvasElement }) => {
    const review = await reviewSelection(canvasElement);
    await expect(review.getByText(m.library_selection_no_common())).toBeVisible();
    await expect(review.getByRole('button', { name: m.library_bulk_status_review() })).toBeDisabled();
  },
};

export const ChosenColumns: Story = {
  ...chronological(
    { signedIn: true, entries: selectionEntries(), next: null },
    '/library?layout=table&columns=title,status',
  ),
  name: 'Chosen table columns retained',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', { name: m.library_view() })).toBeEnabled());
    await expect(canvas.getByRole('columnheader', { name: m.library_column_status() })).toBeInTheDocument();
    await expect(canvas.queryByRole('columnheader', { name: m.library_sort_activity() })).toBeNull();
    const picker = await openShelfView(canvasElement);
    await userEvent.click(picker.getByText(m.library_view_show(), { selector: 'summary' }));
    await expect(picker.getByRole('checkbox', { name: m.library_column_title() })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.click(picker.getByRole('checkbox', { name: m.library_column_cover() }));
    await waitFor(() => expect(picker.getByRole('checkbox', { name: m.library_column_cover() })).toBeChecked());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.getByRole('button', { name: m.library_view() })).toHaveFocus());
    await chooseShelfView(canvasElement, m.library_layout_list());
    await chooseShelfView(canvasElement, m.library_layout_table());
    await waitFor(() =>
      expect(canvas.getByRole('columnheader', { name: m.library_column_cover() })).toBeInTheDocument(),
    );
    await expect(canvas.queryByRole('columnheader', { name: m.library_sort_activity() })).toBeNull();
    await expect(
      canvas.getByRole('button', { name: m.library_entry_actions({ title: 'A new reading state' }) }),
    ).toBeEnabled();
  },
};

function selectedLabelResponses() {
  const original = globalThis.fetch;
  let unknown = true;
  globalThis.fetch = (async (input, init) => {
    const request = new Request(input, init);
    if (request.method !== 'POST' || !/^\/v1\/libraryLabels\/[^/]+:assign$/.test(new URL(request.url).pathname))
      return original(input, init);
    const body = (await request.json()) as { subjectId: string };
    if (body.subjectId === selectionId(2) && unknown) {
      unknown = false;
      return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    }
    return Response.json({ assignment: { id: selectionId(200 + Number(body.subjectId.slice(-1))), revision: 1 } });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

async function chooseReadingLabel(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
  const select = await canvas.findByRole('button', { name: m.library_selection_page() });
  await waitFor(() => expect(select).toBeEnabled());
  await userEvent.click(select);
  const more = canvas.queryByRole('button', { name: m.library_selection_more() });
  if (more) await userEvent.click(more);
  const page = within(document.body);
  await userEvent.click(await page.findByRole('button', { name: m.library_selected_labels_open() }));
  const dialog = within(await page.findByRole('dialog', { name: m.library_selected_labels_open() }));
  await userEvent.type(dialog.getByRole('textbox', { name: m.library_selected_labels_search() }), 'Read');
  await userEvent.click(await dialog.findByRole('radio', { name: 'Reading list' }));
  return dialog;
}

export const MixedEditionLabels: Story = {
  ...selectionExample('editions'),
  name: 'Only one edition has the label',
  parameters: {
    admitted: [
      'personal_library',
      'reading_progress',
      'collections',
      'library_label.list',
      'library_label.assign',
      'library_label.assignment_list',
      'library_label.unassign',
    ],
  },
  play: async ({ canvasElement }) => {
    const dialog = await chooseReadingLabel(canvasElement);
    await userEvent.click(dialog.getByRole('button', { name: m.library_selection_review() }));
    await expect(
      await dialog.findByText(m.library_selected_labels_confirm({ name: 'Reading list', count: 1 })),
    ).toBeVisible();
    await expect(dialog.getByText(m.library_selected_labels_present())).toBeVisible();
    await expect(dialog.getByText(m.library_selected_labels_add())).toBeVisible();
    await expect(dialog.getByText('1997')).toBeVisible();
    await expect(dialog.getByText('2018')).toBeVisible();
  },
};

async function applySelectedLabel({ canvasElement }: { canvasElement: HTMLElement }) {
  const dialog = await chooseReadingLabel(canvasElement);
  await expect(dialog.getByText(m.library_selected_labels_confirm({ name: 'Reading list', count: 4 }))).toBeVisible();
  await userEvent.click(dialog.getByRole('button', { name: m.library_selected_labels_apply() }));
  await waitFor(() => expect(canvasElement.querySelectorAll('[data-label-outcome="unknown"]')).toHaveLength(1));
  await expect(canvasElement.querySelectorAll('[data-label-outcome="assigned"]')).toHaveLength(1);
  await expect(canvasElement.querySelectorAll('[data-label-outcome="not-attempted"]')).toHaveLength(2);
}

export const SelectedLabelPartialOutcomes: Story = {
  ...selectionExample(),
  name: 'Selected entries, label assignment partly unknown',
  parameters: {
    admitted: [
      'personal_library',
      'reading_progress',
      'library_continue.list',
      'collections',
      'library_label.list',
      'library_label.assign',
    ],
  },
  beforeEach: selectedLabelResponses,
  play: applySelectedLabel,
};

export const SelectedLabelUnknownRecovered: Story = {
  ...selectionExample(),
  name: 'Selected entries, exact label assignment recovered',
  parameters: {
    admitted: [
      'personal_library',
      'reading_progress',
      'library_continue.list',
      'collections',
      'library_label.list',
      'library_label.assign',
    ],
  },
  beforeEach: selectedLabelResponses,
  play: async (context) => {
    await applySelectedLabel(context);
    const receipt = within(document.body).queryByRole('dialog', { name: m.library_selected_labels_results() });
    const canvas = within(receipt ?? context.canvasElement);
    await userEvent.click(
      canvas.getByRole('button', {
        name: m.library_selected_labels_retry_title({
          title: 'A concurrent change',
          name: 'Reading list',
        }),
      }),
    );
    await waitFor(() =>
      expect(context.canvasElement.querySelectorAll('[data-label-outcome="unknown"]')).toHaveLength(0),
    );
    await expect(context.canvasElement.querySelectorAll('[data-label-outcome="assigned"]')).toHaveLength(2);
    await expect(context.canvasElement.querySelectorAll('[data-label-outcome="not-attempted"]')).toHaveLength(2);
  },
};
