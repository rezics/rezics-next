import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import type { Correction, DateHistory } from '../../../library/personal-goodreads-import/reading-session';
import type { ProgressSessionCore } from '../../../library/activity/progress/progress-reads';
import { GoodreadsImportPage } from '../../../library/personal-goodreads-import/page';
import { GoodreadsPortContext, type GoodreadsPort } from '../../../library/personal-goodreads-import/port';
import { AdmittedImportSources } from '../../../library/personal-list-import/admitted-sources';
import type { VndbVisit } from '../../../library/personal-list-import/visit';
import { m } from '../../../paraglide/messages.js';
import { reviewBooks, reviewLiterary } from '../../../kernel/fixtures/collection-showcase';
import { setLibraryLabelStorySizes } from '../../../kernel/fake/library-label-assignments';
import { changedShelves, shelfCsv, revisedCsv, transferCsv, transferFixture } from './goodreads-transfer';
import { cataloguePreviews } from './catalogue';
import { PageStory, PatternStory } from '../../page';

const title = reviewBooks[0]!.labels.en!;
const existing = reviewBooks[1]!.labels.en!;
const unmatched =
  'The Wind’s Twelve Quarters and The Compass Rose — illustrated bilingual reading group edition with an afterword';
const author = reviewBooks[0]!.creator!.label;
const sample = [
  'Title,Author,Exclusive Shelf',
  `${title},${author},read`,
  `${existing},${reviewBooks[1]!.creator!.label},to-read`,
  `${unmatched},${author},to-read`,
  '',
].join('\r\n');
const edition = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const reprint = '0192f3a0-6c1e-7b2a-a314-00000000aaaa';
const previous = '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb';
const illustrated = reviewLiterary[1]!;
const paperback = title + ' · Paperback';
function prepareCatalogue() {
  return cataloguePreviews({
    [edition]: { ...reviewBooks[0]!, id: edition, type: 'bf:Instance', labels: { en: paperback } },
    [reprint]: { ...reviewBooks[0]!, id: reprint, type: 'bf:Instance', labels: { en: paperback } },
    [illustrated.id]: illustrated,
    [previous]: { ...reviewBooks[1]!, id: previous, type: 'bf:Instance' },
  });
}
const states = [
  { id: 'completed', label: 'Read' },
  { id: 'reading', label: 'Reading' },
];

const datedSample = sample
  .split('\r\n')
  .map((line, index) => (line ? line + ',' + ['Date Read', '2024/02/29', '2023/04', ''][index] : line))
  .join('\r\n');

function dateHistory(): DateHistory {
  const id = '0192f3a0-6c1e-7b2a-9d4e-00000000cccc';
  let original: Correction | undefined;
  let saved = false;
  let interrupted = false;
  return {
    async list(subjectId, visit) {
      const session: ProgressSessionCore = {
        id,
        subjectId,
        versionSubjectId: null,
        mode: 'scalar_amount',
        unit: 'page',
        meaning: 'known',
        recordingState: 'supported',
        total: null,
        amount: null,
        locator: null,
        position: null,
        completedUnitCount: 0,
        state: 'completed',
        revision: 6,
        startedAt: '2024-02-21T10:00:00Z',
        completedAt: '2024-03-01T02:12:00Z',
        subject: null,
        versionSubject: null,
      };
      return {
        viewer: visit.subject,
        requested: { subjectId, state: 'completed', cursor: null },
        locale: 'en',
        page: {
          signedIn: true,
          viewerState: 'signed_in',
          subjectId,
          state: 'completed',
          selectedSubject: null,
          next: null,
          idempotencyKey: 'fixture',
          sessions:
            subjectId === reprint ? [session] : [session, { ...session, id: '0192f3a0-6c1e-7b2a-9d4e-00000000dddd' }],
        },
      };
    },
    async journal(sessionId, visit) {
      if (interrupted) {
        interrupted = false;
        return { kind: 'unavailable' };
      }
      return {
        kind: 'ready',
        viewer: visit.subject,
        csrfToken: visit.csrfToken,
        journal: {
          sessionId,
          revision: saved ? 3 : 2,
          startDate: { year: 2024, month: 2, day: 21 },
          finishDate: saved ? original!.body.finishDate : null,
          assessment: { meaningRevision: 1, units: null },
          reflection: null,
        },
      };
    },
    async correct(command) {
      if (command.sessionId !== id || command.body.revision !== 2 || saved) return { kind: 'conflict' };
      if (!original) {
        original = command;
        return { kind: 'uncertain' };
      }
      if (command !== original) throw new Error('Expected the original correction');
      saved = true;
      interrupted = true;
      return { kind: 'acknowledged', revision: 3 };
    },
  };
}

function fixture(uncertain: boolean, matchingEditions: boolean, dates: boolean, expired: boolean): GoodreadsPort {
  const second = matchingEditions
    ? { id: reprint, label: paperback }
    : { id: illustrated.id, label: illustrated.labels.en! };
  let received: Parameters<GoodreadsPort['apply']>[0] | undefined;
  type Choice = { targetId: string; state: string };
  const choices = new Map<string, Choice>();
  let added: Choice | undefined;
  return {
    ...(dates && { history: dateHistory() }),
    status: async ({ targetId }) => ({
      kind: 'ok',
      value: { targetId, state: added?.targetId === targetId ? added.state : null },
    }),
    preview: async ({ csv }) =>
      csv !== (dates ? datedSample : sample)
        ? { kind: 'refused', status: 422 }
        : {
            kind: 'ok',
            value: {
              after: -1,
              next: null,
              total: 3,
              rows: [
                {
                  ordinal: 0,
                  title,
                  author,
                  isbn: null,
                  isbn13: null,
                  exclusiveShelf: 'read',
                  basis: 'title',
                  duplicateOf: null,
                  match: 'multiple',
                  rowToken: 'matched-title',
                  candidates: [
                    {
                      id: edition,
                      label: paperback,
                      states,
                      existingState: added?.targetId === edition ? added.state : null,
                    },
                    {
                      ...second,
                      states,
                      existingState: added?.targetId === second.id ? added.state : null,
                    },
                  ],
                },
                {
                  ordinal: 1,
                  title: existing,
                  author: reviewBooks[1]!.creator!.label,
                  isbn: null,
                  isbn13: null,
                  exclusiveShelf: 'to-read',
                  basis: 'title',
                  duplicateOf: null,
                  match: 'exact',
                  rowToken: 'existing-title',
                  candidates: [{ id: previous, label: existing, states, existingState: 'reading' }],
                },
                {
                  ordinal: 2,
                  title: unmatched,
                  author,
                  isbn: null,
                  isbn13: null,
                  exclusiveShelf: 'to-read',
                  basis: 'title',
                  duplicateOf: null,
                  match: 'unmatched',
                  rowToken: null,
                  candidates: [],
                },
              ],
            },
          },
    review: async ({ targetId, state }) => {
      const reviewToken = targetId + state;
      choices.set(reviewToken, { targetId, state });
      return { kind: 'ok', value: { ordinal: 0, targetId, state, reviewToken } };
    },
    apply: async (body) => {
      if (uncertain && !received) {
        received = body;
        return { kind: 'uncertain' };
      }
      if (received && received !== body) throw new Error('The original confirmation must be reused');
      const row = body.rows[0];
      if (body.rows.length !== 1 || !row) throw new Error('Expected only the reviewed edition');
      added = choices.get(row.reviewToken);
      if (!added) throw new Error('Missing reviewed edition');
      if (expired) return { kind: 'refused', status: 409 };
      return {
        kind: 'ok',
        value: { rows: [{ ordinal: 0, ...added, outcome: 'applied' }] },
      };
    },
  };
}

function GoodreadsStory({
  uncertain = false,
  catalogue = false,
  matchingEditions = false,
  expired = false,
  transfer = false,
  resume = false,
  dates = false,
  shelves = false,
}: {
  uncertain?: boolean;
  catalogue?: boolean;
  matchingEditions?: boolean;
  expired?: boolean;
  transfer?: boolean;
  resume?: boolean;
  dates?: boolean;
  shelves?: boolean;
}) {
  const [port] = useState(() =>
    transfer || shelves ? transferFixture(uncertain, shelves) : fixture(uncertain, matchingEditions, dates, expired),
  );
  const [visit] = useState<VndbVisit>(() => {
    const controller = new AbortController();
    return {
      subject: 'story-reader',
      csrfToken: 'story-csrf',
      controller,
      current: () => !controller.signal.aborted,
      retire: () => controller.abort(),
    };
  });
  if (shelves) setLibraryLabelStorySizes({ subject: 1, failOnce: 'assign' });
  if (catalogue)
    return (
      <GoodreadsPortContext.Provider value={port}>
        <PageStory
          path="/library/import-goodreads"
          visitor="Signed In"
          prepareSessionOnEntry
          prepareFixture={prepareCatalogue}
        />
        {shelves && (
          <aside className="mx-auto max-w-4xl px-4 pb-24 text-sm">
            <a
              className="underline"
              download="changed-shelves.csv"
              href={`data:text/csv,${encodeURIComponent(changedShelves)}`}
            >
              Revised CSV
            </a>
          </aside>
        )}
        {dates && (
          <aside className="mx-auto max-w-4xl px-4 pb-24 text-sm">
            <a className="underline" download="dates.csv" href={`data:text/csv,${encodeURIComponent(datedSample)}`}>
              Download sample CSV
            </a>
          </aside>
        )}
        {resume && (
          <aside className="mx-auto flex max-w-4xl flex-wrap justify-center gap-4 px-4 pb-24 text-sm">
            <a className="underline" download="original.csv" href={`data:text/csv,${encodeURIComponent(transferCsv)}`}>
              Original CSV
            </a>
            <a className="underline" download="revised.csv" href={`data:text/csv,${encodeURIComponent(revisedCsv)}`}>
              Revised CSV
            </a>
          </aside>
        )}
      </GoodreadsPortContext.Provider>
    );
  return (
    <PatternStory path="/library/import-goodreads" visitor="Signed In">
      <AdmittedImportSources current="goodreads">
        <GoodreadsPortContext.Provider value={port}>
          <GoodreadsImportPage visit={visit} />
        </GoodreadsPortContext.Provider>
      </AdmittedImportSources>
      <aside className="mx-auto max-w-4xl px-4 text-sm">
        <a className="underline" download="goodreads-sample.csv" href={`data:text/csv,${encodeURIComponent(sample)}`}>
          Download sample CSV
        </a>
      </aside>
    </PatternStory>
  );
}

const meta = {
  title: 'Library/Imports/Goodreads Import',
  component: GoodreadsStory,
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'library_portability', 'library_import_goodreads.preview'],
  },
} satisfies Meta<typeof GoodreadsStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseSource: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.rw_portability_change_source()));
    const choices = within(canvas.getByRole('navigation', { name: m.rw_portability_change_source() }));
    await expect(choices.getByRole('link', { name: 'AniList · JSON' })).toHaveAttribute(
      'href',
      expect.stringContaining('/library/import-anilist'),
    );
    await expect(choices.queryByRole('link', { name: /Goodreads|VNDB/ })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.library_goodreads_preview() })).toBeDisabled();
  },
};

async function jumpToFirstMissingChoice(canvasElement: HTMLElement, name: string) {
  const canvas = within(canvasElement);
  canvas.getByRole('button', { name: m.rwimportjump_next() }).focus();
  await userEvent.keyboard('{Enter}');
  await expect(canvas.getByRole('heading', { level: 3, name })).toHaveFocus();
}

async function upload(canvasElement: HTMLElement, csv = sample) {
  const canvas = within(canvasElement);
  await userEvent.upload(
    await canvas.findByLabelText(m.library_goodreads_file()),
    new File([csv], 'goodreads.csv', { type: 'text/csv' }),
  );
  await userEvent.click(canvas.getByRole('button', { name: m.library_goodreads_preview() }));
  await canvas.findByRole('listitem', { name: title });
}
export const CatalogueEditions: Story = {
  args: { catalogue: true },
  play: async ({ canvasElement }) => upload(canvasElement),
};

export const MatchingEditions: Story = {
  args: { catalogue: true, matchingEditions: true },
  play: async ({ canvasElement }) => {
    await upload(canvasElement);
    const canvas = within(canvasElement);
    const first = within(canvas.getByRole('listitem', { name: title }));
    const options = [edition, reprint];
    const codes = options.map((id) => shortenIdentifier(id, options));
    await expect(codes[0]).not.toBe(codes[1]);
    for (const code of codes) {
      await userEvent.click(first.getByRole('radio', { name: paperback + ' · ' + code }));
      await expectSelectValue(first.getByRole('combobox', { name: m.library_goodreads_state() }), '');
      await chooseSelectValue(first.getByRole('combobox', { name: m.library_goodreads_state() }), 'completed');
    }
    await userEvent.click(first.getByRole('button', { name: m.library_goodreads_review_choice() }));
    await expect(await first.findByRole('button', { name: m.library_goodreads_reviewed() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_anilist_continue_confirm() }));
    const selected = canvas.getByRole('link', { name: new RegExp(codes[1]!) });
    await expect(selected).toHaveAttribute('href', expect.stringContaining(reprint));
    await expect(
      canvas.getByRole('button', { name: [m.resource_id_copy(), m.content_edition_id(), codes[1]].join(' · ') }),
    ).toBeVisible();
  },
};

async function review(canvasElement: HTMLElement) {
  await upload(canvasElement);
  const canvas = within(canvasElement);
  const first = within(canvas.getByRole('listitem', { name: title }));
  await expect(canvas.queryByText(m.rw_portability_change_source())).toBeNull();
  const retained = within(canvas.getByRole('listitem', { name: existing }));
  await userEvent.click(retained.getByRole('radio'));
  await expect(retained.queryByRole('button', { name: m.library_goodreads_review_choice() })).toBeNull();
  await userEvent.click(retained.getByRole('button', { name: m.library_goodreads_keep_existing() }));
  await expect(canvas.getByRole('button', { name: m.library_anilist_continue_confirm() })).toBeDisabled();
  await userEvent.click(first.getByRole('radio', { name: paperback }));
  await chooseSelectValue(first.getByRole('combobox', { name: m.library_goodreads_state() }), 'completed');
  await jumpToFirstMissingChoice(canvasElement, title);
  await expectSelectValue(first.getByRole('combobox', { name: m.library_goodreads_state() }), 'completed');
  await userEvent.click(first.getByRole('button', { name: m.library_goodreads_review_choice() }));
  await expect(await first.findByRole('button', { name: m.library_goodreads_reviewed() })).toBeDisabled();
  await expect(canvas.getByText(m.rw_portability_reviewed({ count: 1 }))).toBeVisible();
}

export const PreviewAndConfirm: Story = {
  args: { catalogue: true },
  play: async ({ canvasElement }) => {
    await review(canvasElement);
    await jumpToFirstMissingChoice(canvasElement, unmatched);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

export const ExpiredConfirmation: Story = {
  args: { catalogue: true, expired: true },
  play: async ({ canvasElement }) => {
    await review(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_anilist_continue_confirm() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_goodreads_apply() }));
    await expect(await canvas.findByText(m.library_goodreads_recheck())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_anilist_continue_confirm() })).toBeDisabled();
    await expect(canvas.queryByRole('button', { name: m.library_goodreads_refresh() })).toBeNull();
    await expect(canvas.queryByText(m.rw_portability_results({ applied: 1, total: 1 }))).toBeNull();
  },
};

export const RetryOriginal: Story = {
  args: { uncertain: true, catalogue: true },
  play: async ({ canvasElement }) => {
    await review(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_anilist_continue_confirm() }));
    await expect(canvas.getByRole('heading', { name: m.library_import_confirm() })).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.library_goodreads_apply() }));
    await expect(await canvas.findByText(m.library_goodreads_apply_uncertain())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_goodreads_discard() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_anilist_retry_command() }));
    await expect(await canvas.findByText(m.rw_portability_results({ applied: 1, total: 1 }))).toBeVisible();
    await expect(await canvas.findByText('Read', { selector: 'bdi' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.library_anilist_return_library() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/library$/),
    );
  },
};

export const AcrossPages: Story = {
  args: { catalogue: true, transfer: true },
  play: async ({ canvasElement }) => upload(canvasElement, transferCsv),
};

export const InterruptedTransfer: Story = {
  args: { catalogue: true, transfer: true, uncertain: true },
  play: async ({ canvasElement }) => upload(canvasElement, transferCsv),
};

export const ResumeTransfer: Story = {
  args: { catalogue: true, transfer: true, resume: true },
  play: async ({ canvasElement }) => upload(canvasElement, transferCsv),
};

export const ReadingDate: Story = {
  args: { catalogue: true, matchingEditions: true, dates: true },
  parameters: {
    admitted: [
      'personal_library',
      'library_portability',
      'library_import_goodreads.preview',
      'reading_progress',
      'progress_session.list',
      'progress_session.read',
      'progress_session_journal.read',
      'progress_session_journal.update',
    ],
  },
  play: async ({ canvasElement }) => upload(canvasElement, datedSample),
};

export const CustomShelves: Story = {
  args: { catalogue: true, shelves: true },
  parameters: {
    admitted: [
      'personal_library',
      'library_portability',
      'library_import_goodreads.preview',
      'library_label.list',
      'library_label.assignment_list',
      'library_label.assign',
    ],
  },
  play: async ({ canvasElement }) => upload(canvasElement, shelfCsv),
};

export const WithoutLabelPermission: Story = {
  args: { catalogue: true, shelves: true },
  play: async ({ canvasElement }) => upload(canvasElement, shelfCsv),
};
