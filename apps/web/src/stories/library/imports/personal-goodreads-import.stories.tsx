import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { GoodreadsImportPage } from '../../../library/personal-goodreads-import/page';
import { GoodreadsPortContext, type GoodreadsPort } from '../../../library/personal-goodreads-import/port';
import { AdmittedImportSources } from '../../../library/personal-list-import/admitted-sources';
import type { VndbVisit } from '../../../library/personal-list-import/visit';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

const title = 'The Left Hand of Darkness';
const existing = 'The Dispossessed';
const unmatched =
  'The Wind’s Twelve Quarters and The Compass Rose — illustrated bilingual reading group edition with an afterword';
const author = 'Ursula K. Le Guin';
const sample = [
  'Title,Author,Exclusive Shelf',
  `${title},${author},read`,
  `${existing},${author},to-read`,
  `${unmatched},${author},to-read`,
  '',
].join('\r\n');
const edition = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const previous = '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb';
const states = [
  { id: 'completed', label: 'Read' },
  { id: 'reading', label: 'Reading' },
];

function fixture(uncertain: boolean): GoodreadsPort {
  let received: Parameters<GoodreadsPort['apply']>[0] | undefined;
  let added: string | null = null;
  return {
    preview: async ({ csv }) =>
      csv !== sample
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
                  isbn13: '9780441478125',
                  exclusiveShelf: 'read',
                  match: 'exact',
                  rowToken: 'matched-title',
                  candidates: [
                    {
                      id: edition,
                      label: title + ' · Ace paperback',
                      states,
                      existingState: added,
                    },
                  ],
                },
                {
                  ordinal: 1,
                  title: existing,
                  author,
                  isbn: null,
                  isbn13: null,
                  exclusiveShelf: 'to-read',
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
                  match: 'unmatched',
                  rowToken: null,
                  candidates: [],
                },
              ],
            },
          },
    review: async ({ targetId, state }) => ({ kind: 'ok', value: { ordinal: 0, targetId, state, reviewToken: state } }),
    apply: async (body) => {
      if (uncertain && !received) {
        received = body;
        return { kind: 'uncertain' };
      }
      if (received && received !== body) throw new Error('The original confirmation must be reused');
      const row = body.rows[0];
      if (body.rows.length !== 1 || !row) throw new Error('Expected only the reviewed edition');
      added = row.reviewToken;
      return {
        kind: 'ok',
        value: { rows: [{ ordinal: 0, targetId: edition, state: added, outcome: 'applied' }] },
      };
    },
  };
}

function GoodreadsStory({ uncertain = false }: { uncertain?: boolean }) {
  const [port] = useState(() => fixture(uncertain));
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
  parameters: { layout: 'fullscreen', admitted: ['library_portability'] },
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

async function review(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.upload(
    await canvas.findByLabelText(m.library_goodreads_file()),
    new File([sample], 'goodreads.csv', { type: 'text/csv' }),
  );
  await userEvent.click(canvas.getByRole('button', { name: m.library_goodreads_preview() }));
  const first = within(await canvas.findByRole('listitem', { name: title }));
  await expect(canvas.queryByText(m.rw_portability_change_source())).toBeNull();
  const retained = within(canvas.getByRole('listitem', { name: existing }));
  await userEvent.selectOptions(retained.getByRole('combobox'), previous);
  await expect(retained.queryByRole('button', { name: m.library_goodreads_review_choice() })).toBeNull();
  await userEvent.click(retained.getByRole('button', { name: m.library_goodreads_keep_existing() }));
  await expect(canvas.getByRole('button', { name: m.library_anilist_continue_confirm() })).toBeDisabled();
  await userEvent.selectOptions(first.getByRole('combobox'), edition);
  await userEvent.selectOptions(first.getByRole('combobox', { name: m.library_goodreads_state() }), 'completed');
  await jumpToFirstMissingChoice(canvasElement, title);
  await expect(first.getByRole('combobox', { name: m.library_goodreads_state() })).toHaveValue('completed');
  await userEvent.click(first.getByRole('button', { name: m.library_goodreads_review_choice() }));
  await expect(await first.findByRole('button', { name: m.library_goodreads_reviewed() })).toBeDisabled();
  await expect(canvas.getByText(m.rw_portability_reviewed({ count: 1 }))).toBeVisible();
}

export const PreviewAndConfirm: Story = {
  play: async ({ canvasElement }) => {
    await review(canvasElement);
    await jumpToFirstMissingChoice(canvasElement, unmatched);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

export const RetryOriginal: Story = {
  args: { uncertain: true },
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
    await expect(canvas.getByRole('link', { name: m.library_anilist_return_library() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/library$/),
    );
  },
};
