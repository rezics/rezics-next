import { setLibraryEntriesStoryMode, setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { recordedDayLabel } from '../../../library/activity/private-diary/timeline';
import { ReadingPeriod } from '../../../library/activity/private-diary/reading-period';
import type { ReportedYearSummary } from '../../../library/activity/private-diary/native';
import { PageStory, PatternStory } from '../../page';
import {
  diarySessionId,
  setPrivateDiaryScenario,
  setViewingDatesStory,
  setViewingReactionsStory,
  type PrivateDiaryScenario,
} from '../../../kernel/fake/private-diary';

const meta = {
  title: 'Library/Private Data/Private Diary',
  id: 'pages-library-private-diary',
  beforeEach() {
    setPrivateDiaryScenario();
    return () => setPrivateDiaryScenario();
  },
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Actual history and occurrence routes use opt-in constructed native contract shapes. Journal forms remain manually editable. Summary panels retain supplied responses. These examples do not establish native, browser or compiler acceptance.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const counts = (n = '0') => ({
  completedOccurrences: n,
  distinctCompletedSubjects: n,
  repeatOccurrences: '0',
  completedOccurrencesWithUnknownProfile: '0',
  finishPrecision: { year: n, month: '0', day: '0' },
});
const summary: ReportedYearSummary = {
  ...counts('1'),
  scope: 'retained_native_sessions',
  year: 2020,
  calendar: 'gregorian',
  dateSource: 'explicitly_reported_journal_finish',
  months: Array.from({ length: 12 }, (_, i) => ({ ...counts(), month: i + 1 })),
  monthUnallocated: counts('1'),
  coverage: {
    nativeSessions: 'complete',
    initializedSessions: '3',
    retainedSessions: '3',
    completedOccurrencesWithMissingFinish: '2',
    completedOccurrencesWithUnsupportedFinish: '0',
    otherHistory: 'unavailable',
    unitMeaning: 'not_evaluated',
  },
  currentness: { state: 'snapshot', revision: 'supplied-snapshot' },
};
function panel(value: ReportedYearSummary | null) {
  return (
    <PatternStory visitor="Signed In" path="/library/history?year=2020">
      <main className="mx-auto max-w-4xl p-4">
        <ReadingPeriod
          address={{ year: 2020 }}
          returnTo="/library"
          allTime={{ kind: 'not-selected' }}
          reportedYear={value ? { kind: 'ready', value } : { kind: 'unavailable' }}
          retry={undefined}
        />
      </main>
    </PatternStory>
  );
}
export const YearOnlyUnallocated: Story = { render: () => panel(summary) };
export const EmptyYear: Story = { render: () => panel({ ...summary, ...counts(), monthUnallocated: counts() }) };
export const PreparingOrUnavailable: Story = { render: () => panel(null) };

function diaryRoute(scenario: PrivateDiaryScenario, path = '/library/history', instructions: string): Story {
  return {
    beforeEach() {
      setPrivateDiaryScenario(scenario);
    },
    render: () => <PageStory visitor="Signed In" path={path} />,
    parameters: { docs: { description: { story: instructions } } },
  };
}
const occurrencePath = `/library/progress/${diarySessionId}`;
function missingFinishes(path: string, instructions: string): Story {
  return {
    ...diaryRoute('undated', path, instructions),
    render: () => <PageStory visitor="Signed In" credentialMode="session" path={path} />,
  };
}

export const MissingFinishes = missingFinishes(
  '/library/goals?year=2026',
  'Review four missing finishes across all years. Advance past the first page, open the November paperback and save only 2026-11. Return to the goal and compare the updated count with the unchanged year-only row.',
);

export const InsightsMissingFinishes = missingFinishes(
  '/library/insights?year=2026',
  'Only the year panel is available. Open the same review from Insights, save a year without a month and return to the original report.',
);

export const UnavailableFinishDates = diaryRoute(
  'dates-unavailable',
  '/library/history?review=undated',
  'Completed entries without access to reported dates cannot be classified as missing. Try the next page or open all activity.',
);

export const FilmJournal = diaryRoute(
  'film',
  '/library/history',
  'Illustrative viewings of Brazil. Compare the two cuts recorded on the same day. Change only the studio cut’s reported finish and open the saved month. A later page has a linked version with no visible label and no reported date.',
);
export const ViewingDates: Story = {
  beforeEach: setViewingDatesStory,
  parameters: {
    docs: {
      description: {
        story:
          'Open the first Brazil and all its completed viewings. Compare its first date with the earlier Director’s cut on the next page. The first row there withholds its journal. The following two share a label but have distinct linked IDs. The last has no reported date. The other Brazil in History is an unrelated film.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path="/library/history" />,
};
export const ViewingReactions: Story = {
  beforeEach: setViewingReactionsStory,
  parameters: {
    docs: {
      description: {
        story:
          'Open the first Brazil and all its completed viewings. Select the first date and the second row after More. Compare the private reactions for this same-day repeat. Refresh to see the earlier journal corrected elsewhere on its third read. The next same-name release has no reaction. Open a session to edit and return to its row.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path="/library/history" />,
};
export const Watchlist: Story = {
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  beforeEach() {
    setPrivateDiaryScenario('film');
    setLibraryMemberStoryState('watchlist');
    return () => setLibraryEntriesStoryMode('recorded');
  },
  render: () => <PageStory visitor="Signed In" path="/library/history" />,
};

export const PastMonth = diaryRoute(
  'deep',
  '/library/history?year=2026&month=11',
  'Go to the next page to find the evening paperback on November 13. Move its reported finish to December. Open the saved period, revisit the same reading and compare the November morning reading. For a first journal, open All time and go to page three for the undated afternoon reading.',
);
export const YearInStatistics: Story = {
  ...PastMonth,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('heading', { name: m.library_diary_occurrences() });
    const activity = within(page.getByRole('navigation', { name: m.library_workspace_activity() }));
    const statistics = activity.getByRole('link', { name: m.library_activity_statistics() });
    await expect(statistics).toHaveAttribute('href', `/${getLocale()}/library/insights?year=2026`);
    statistics.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await page.findByRole('heading', { name: m.library_insights_title() })).toBeVisible();
    await expect(page.getByRole('link', { name: m.library_yearly_goal_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/goals?year=2026`,
    );
  },
};
export const BackdatedFinishes = diaryRoute(
  'backdated',
  '/library/history?year=2025&month=12&startAt=0192f3a0-6c1e-7b2a-9d4e-000000001224',
  'Open this entry and earlier ones. Compare the reported finish month of December 2025 with starts recorded in November 2026. November 2 UTC spans two pages. Next continues from noon to midnight on that same day. Previous returns to the original entry.',
);
export const BusyHistory = diaryRoute(
  'busy',
  '/library/history',
  'Open the morning reading instead of the completed paperback on the same day. Review and save a private reflection, then return to its entry in Activity history.',
);
export const ReadingTimeline: Story = {
  ...diaryRoute(
    'reading',
    '/library/history',
    'Choose an entry from November 13 UTC, review its recording and return to the same choice. The completed entry reports a November 14 finish. The session returns to the recorded start day, keeping the exact occurrence focused.',
  ),
  name: 'History · dates and varied occurrences',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = m.rwdiaryspot_back({ date: recordedDayLabel('2026-11-13', getLocale()) });
    const toggle = (await canvas.findByText(m.rwdiaryspot_choose())).closest('summary')!;
    const chooser = toggle.closest('details')!;
    await userEvent.click(toggle);
    const choices = within(chooser).getAllByRole('button');
    await expect(choices).toHaveLength(2);
    await expect(choices[0]).toHaveTextContent('文庫版 · 2024');
    await expect(choices[1]).toHaveTextContent('夜の図書館');
    await expect(choices[1]).toHaveTextContent(m.library_progress_state_active());
    await userEvent.tab();
    await expect(choices[0]).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const page = within(canvasElement.ownerDocument.body);
    const review = await page.findByRole('dialog', { name: m.library_diary_review_details() });
    await expect(review).toHaveTextContent('2026-11-14');
    await expect(review).toHaveTextContent('2026-11-13T18:30:00.000Z');
    await userEvent.click(within(review).getByRole('button', { name: back }));
    await waitFor(() => expect(choices[0]).toHaveFocus());
    await userEvent.click(choices[0]!);
    await page.findByRole('dialog', { name: m.library_diary_review_details() });
    await userEvent.keyboard('{Escape}');
    const entry = canvasElement.querySelector<HTMLElement>('#diary-occurrence-' + diarySessionId)!;
    await userEvent.click(entry);
    await userEvent.click(await canvas.findByRole('link', { name: back }));
    const returned = await canvas.findByText(m.rwdiaryspot_choose());
    await expect(returned.closest('details')).not.toHaveAttribute('open');
    const opening = canvasElement.querySelector<HTMLElement>('#diary-occurrence-' + diarySessionId)!;
    await waitFor(() => expect(opening).toHaveFocus());
    await userEvent.tab();
    const row = within(opening.closest('li')!);
    await expect(row.getByRole('button', { name: m.library_diary_review_details() })).toHaveFocus();
    await userEvent.tab();
    const toDay = row.getByRole('button', { name: back });
    await expect(toDay).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const sameDay = returned.closest('details')!;
    await expect(sameDay).toHaveAttribute('open');
    await expect(within(sameDay).getAllByRole('button')[0]).toHaveFocus();

    // The address still names the completed session. Browser Back must honor the newer choice.
    await userEvent.click(sameDay.querySelector('summary')!);
    const active = canvasElement.querySelectorAll<HTMLAnchorElement>('a[id^="diary-occurrence-"]')[1]!;
    const activeId = active.id;
    await userEvent.click(active);
    await canvas.findByRole('link', { name: back });
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(canvasElement.querySelector('#' + activeId)).toHaveFocus());
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    const recording = await page.findByRole('dialog', { name: m.library_diary_review_details() });
    await expect(recording).toHaveTextContent('2026-11-13T08:20:00.000Z');
    await userEvent.keyboard('{Escape}');
  },
};
export const NovemberJournal: Story = {
  ...diaryRoute(
    'reading',
    '/library/history?year=2026&month=11&returnTo=%2Fen%2Flibrary%2Finsights%3Fyear%3D2026',
    'Open the selected November finish on the supplied edition. Inspect its private reflection and cancel the editor before returning to the same month.',
  ),
  name: 'History · November finish and private journal',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const occurrence = await canvas.findByRole('link', {
      name: (name) => name.includes(m.library_diary_open_occurrence()),
    });
    const compare = canvas.getByText(m.rw_progress_compare_months(), { selector: 'summary' });
    const comparison = compare.closest('details')!;
    await expect(comparison).not.toHaveAttribute('open');
    compare.focus();
    await expect(compare).toHaveFocus();
    await userEvent.click(compare);
    await expect(comparison).toHaveAttribute('open');
    const table = within(comparison).getByRole('table');
    await expect(table).toBeVisible();
    await expect(table.querySelector('a[aria-current="page"]')).toHaveAttribute(
      'href',
      expect.stringContaining('month=11'),
    );
    await expect(table.scrollWidth).toBeLessThanOrEqual(table.parentElement!.clientWidth + 1);
    await userEvent.click(compare);
    await expect(comparison).not.toHaveAttribute('open');
    await expect(table).not.toBeVisible();
    await expect(occurrence).toHaveAttribute('id', 'diary-occurrence-' + diarySessionId);
    const returnPath = new URL((occurrence as HTMLAnchorElement).href).searchParams.get('history')!;
    await expect(returnPath).toContain('year=2026&month=11');
    await expect(returnPath).toContain('focus=' + diarySessionId);
    occurrence.focus();
    await userEvent.keyboard('{Enter}');
    const edit = await canvas.findByRole('button', { name: m.library_journal_edit_entry() });
    await userEvent.click(edit);
    const field = await canvas.findByRole('textbox', { name: m.library_occurrence_reflection() });
    await expect(field).toHaveFocus();
    await userEvent.click(within(field.closest('form')!).getByRole('button', { name: m.library_progress_cancel() }));
    await expect(await canvas.findByRole('button', { name: m.library_journal_edit_entry() })).toHaveFocus();
    const back = canvas.getByRole('link', { name: m.library_diary_heading() });
    await expect(back).toHaveAttribute('href', expect.stringContaining('month=11'));
    await userEvent.click(back);
    const returned = await canvas.findByRole('link', {
      name: (name) => name.includes(m.library_diary_open_occurrence()),
    });
    await expect(returned).toHaveAttribute('id', 'diary-occurrence-' + diarySessionId);
    await expect(returned).toHaveFocus();
  },
};
export const PrivateWriting: Story = {
  ...diaryRoute(
    'reading',
    occurrencePath,
    'Read the private reflection, choose Write or revise your journal, edit it, Review, then Save. The original and proposed values are compared at the captured journal revision. Cancel before dispatch discards only this draft. Change any field or choose Clear, then follow Library or use Back to open the shared Stay/Leave dialog. Stay keeps exact selections and focus; Leave discards only local drafts. An untouched editor and a settled save without later edits do not prompt. Progress revision and public publication remain independent.',
  ),
  name: 'Journal · read, edit, review and cancel',
};
export const LongMultilingualNote: Story = {
  ...diaryRoute(
    'long-note',
    occurrencePath,
    'Long Japanese, Chinese, Korean, English and Arabic paragraphs remain literal private text. Read the ending, edit it and compare both versions. Phone controls and the review save row stay usable without horizontal scrolling.',
  ),
  name: 'Journal · long multilingual writing',
};
export const FirstUse: Story = {
  ...diaryRoute(
    'first-use',
    '/library/history',
    'An empty first history window explains how occurrences and private notes relate and offers Library. It is distinct from a sparse window with a continuation.',
  ),
  name: 'History · first use',
};
export const FirstJournalEntry: Story = {
  ...diaryRoute(
    'first-use',
    occurrencePath,
    'The current occurrence exists with no private reflection. Open its editor to write the first entry; no public log is created.',
  ),
  name: 'Journal · first private entry',
};
export const CurrentSubjectUnavailable: Story = {
  ...diaryRoute(
    'subject-unavailable',
    occurrencePath,
    'The current Subject projection is unavailable while the authorized occurrence and private journal remain independently readable and editable. No title hydration request is added.',
  ),
  name: 'Journal · current Subject unavailable',
};
export const SparseContinuation: Story = {
  ...diaryRoute(
    'sparse',
    '/library/history',
    'The first native window has no visible rows and still has Next. Continue to the same-day occurrences and then the older window. Empty does not imply completion; no first-use message appears here.',
  ),
  name: 'History · sparse native continuation',
};
export const ExactFailedSaveRecovery: Story = {
  ...diaryRoute(
    'failed-save',
    occurrencePath,
    'Edit the reflection, Review and Save. The fixture saves once and loses the response. Read the current journal to see revision 4 alongside the original review at revision 3. Change the score and clear the finish date. Stay when prompted on departure. Retry sends the original request unchanged. The receipt names both unsaved fields. Open Discard unsaved changes and press Escape to keep them. Continue editing returns to the finish date. Review the two changes separately at revision 4. Confirming discard instead keeps the saved reflection.',
  ),
  name: 'Journal · lost response and exact original retry',
};
export const JournalWriteDenied: Story = {
  ...diaryRoute(
    'write-denied',
    occurrencePath,
    'Save a change after write access ends. The original journal remains readable. The local draft can still be copied or discarded.',
  ),
  name: 'Journal · editing denied on save',
};
export const AcceptedWithoutReadback: Story = {
  ...diaryRoute(
    'failed-readback',
    occurrencePath,
    'Save a correction. The command is accepted but the following read fails. Retry the original command to retrieve the current journal without applying it twice.',
  ),
  name: 'Journal · accepted change with unavailable readback',
};
export const ConflictingRevision: Story = {
  ...diaryRoute(
    'conflict',
    occurrencePath,
    'Edit, Review and Save. A constructed correction from another device conflicts. Read current values, compare the retained draft with the latest journal and explicitly review that revision before saving a new command.',
  ),
  name: 'Journal · compare after a revision conflict',
};
export const ConflictRefreshUnavailable: Story = {
  ...diaryRoute(
    'conflict-retry',
    occurrencePath,
    'Save a change, then cancel the conflicted draft. The first read fails. Read the current journal to recover the other device’s revision before starting a new correction.',
  ),
  name: 'Journal · recover a newer revision after discarding a draft',
};
export const HistoryUnavailable: Story = {
  ...diaryRoute(
    'unavailable',
    '/library/history',
    'The first history read is unavailable while the independent native summary remains readable. Retry rereads the current address and supplies the original page; it never claims an empty history.',
  ),
  name: 'History · unavailable and retry',
};

export const ReopenWithDraft: Story = {
  ...diaryRoute(
    'reopen',
    occurrencePath,
    'Start a private note, reopen the completed occurrence, and continue editing. The recorded completion clears, while the reported finish and original private selections remain independent.',
  ),
  name: 'Occurrence · reopen while writing a private reflection',
};

export const AlreadyReopened = diaryRoute(
  'already-reopened',
  occurrencePath,
  'Another device reopens this reading first. Check the active session and keep the independent private draft.',
);

export const OccurrenceRetirementReview: Story = {
  ...diaryRoute(
    'reading',
    occurrencePath,
    'An unsent retirement review shows its captured occurrence revision and deliberate confirmation. Cancel returns focus to the launcher without a mutation or any change to the independent journal draft. Reopen has its own review. After dispatch, recovery retains the original action and key, separates Retry from reading the current occurrence, and requires a fresh revision review after conflict. This story stops at unsent review; it does not supply a lifecycle response or establish native recovery acceptance.',
  ),
  name: 'Occurrence · cancel before dispatch',
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_occurrence_retire() }));
  },
};
