import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SeriesItem, SeriesProposal } from '@rezics/client/series-review';
import { useState } from 'react';
import { expect, waitFor } from 'storybook/test';
import { Value } from 'typebox/value';
import accounts from '../../../kernel/recorded/accounts.json';
import { planCopy } from '../../../library/reading-plan';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { Review as Reviewed, ReviewPort, Selection, Suggestion } from '../../../library/series-review/contract';
import { SeriesReviewer } from '../../../library/series-review/view';
import { PageStory, PatternStory } from '../../page';

export default {
  title: 'Lists/Collections/Series review',
  id: 'pages-lists-series-review',
  parameters: { layout: 'padded' },
} satisfies Meta;

const id = (n: number) => '0193b000-0000-7000-8000-' + String(n).padStart(12, '0');
const release = 'sha256:' + 'a'.repeat(64);
const series = { subjectId: id(1), revision: 12, release };

function row(
  n: number,
  work: number,
  position: string,
  title: string,
  owned: boolean | null,
  language?: string,
): Suggestion {
  const item: SeriesItem = {
    work: {
      kind: 'fact',
      subjectId: id(work),
      property: 'wdt:P179',
      statementId: id(100 + work),
      revision: 3,
      release,
    },
    position,
    ...(n !== work && {
      edition: {
        kind: 'fact' as const,
        subjectId: id(n),
        property: 'schema:exampleOfWork' as const,
        statementId: id(100 + n),
        revision: 1,
        release,
      },
    }),
  };
  return {
    item,
    orderNote: null,
    title,
    volume: Number(position) || null,
    languages: language ? [language] : null,
    moreLanguages: false,
    library: {
      coverage: owned === null ? 'unknown' : owned ? 'recorded' : 'unrecorded',
      owned,
      reading: n === 10 ? 'finished' : owned === null ? 'unknown' : 'unread',
      planned: false,
      entryRevision: null,
    },
    rights: 'unknown',
    proof: String(n).padStart(64, '0'),
  };
}

const rows = [
  row(10, 10, '2', 'The Last Ferry', true, 'en'),
  row(21, 20, '4', 'The Blue Hour', true, 'en'),
  row(22, 20, '4', 'The Blue Hour', false, 'en'),
  row(23, 20, '4', 'L’heure bleue', null, 'fr'),
  row(30, 30, '~', 'A Field Guide to the Lantern Islands', null),
];
rows[0]!.orderNote = {
  kind: 'suspected_gap',
  previous: rows[0]!.item,
  current: { position: '4', work: rows[1]!.item.work },
};
const proposal: SeriesProposal = { format: 'rezics.series-review/1', series, items: rows.map((item) => item.item) };
const review: Reviewed = {
  series,
  rows,
  title: 'Letters from the Estuary',
  queue: { collectionId: id(90), revision: 8 },
  unavailable: 0,
};
function fixture(mode: string): ReviewPort {
  let revision = 8;
  const saved = new Map<string, { selection: Selection; revision: number }>();
  return {
    current: () => true,
    async check(file) {
      const exact = file.items.flatMap((item) => rows.filter((row) => Value.Equal(row.item, item)));
      return {
        ...review,
        queue: { collectionId: id(90), revision },
        rows: exact,
        unavailable: file.items.length - exact.length,
      };
    },
    async add(selection) {
      const { idempotencyKey, queue } = selection;
      const replay = saved.get(idempotencyKey);
      if (replay) {
        if (!Value.Equal(selection, replay.selection)) return { kind: 'changed' };
        return { kind: 'saved', queue: { collectionId: id(90), revision: replay.revision } };
      }
      if (queue.revision !== revision) return { kind: 'changed' };
      saved.set(idempotencyKey, { selection: structuredClone(selection), revision: ++revision });
      if (mode === 'lost' && saved.size === 1) return { kind: 'unknown' };
      return { kind: 'saved', queue: { collectionId: id(90), revision } };
    },
  };
}

function Fixture({ mode = 'review' }: { mode?: string }) {
  const [port] = useState(() => fixture(mode));
  return (
    <PatternStory path="/collections?view=series" visitor="Signed In" accountId={accounts.accounts[0]!.id}>
      <main>
        <SeriesReviewer port={port} initial={{ proposal, review }} />
      </main>
    </PatternStory>
  );
}

export const Review: StoryObj = { render: () => <Fixture /> };
export const Interrupted: StoryObj = { render: () => <Fixture mode="lost" /> };
export const Open: StoryObj = {
  parameters: { layout: 'fullscreen' },
  render: () => <PageStory path="/collections?view=series" visitor="Signed In" credentialMode="session" />,
};

export const RecoverReceipt: StoryObj = {
  ...Interrupted,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    const choices = await canvas.findAllByRole('checkbox');
    await userEvent.click(choices[2]!);
    await userEvent.click(choices[1]!);
    await userEvent.click(canvas.getByRole('button', { name: (name) => name.startsWith(m.library_member_move_up()) }));
    await userEvent.click(canvas.getByRole('button', { name: m.series_review_add({ count: 2 }) }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_collection_add_retry_action() }));
    await userEvent.click(await canvas.findByRole('button', { name: planCopy[getLocale()].reviewRest }));
    await waitFor(() => expect(canvas.getAllByRole('checkbox')).toHaveLength(1));
    const remaining = canvas.getByRole('checkbox');
    await expect(remaining).not.toBeChecked();
    await expect(remaining).toHaveAccessibleName(/000022/);
  },
};
