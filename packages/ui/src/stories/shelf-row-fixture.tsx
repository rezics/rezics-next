import { useState } from 'react';
import { storyCover } from '../../../../scripts/storybook/media.ts';
import { metaText } from '../components/meta-line.tsx';
import { RelativeTime } from '../components/relative-time.tsx';
import { ShelfListRow } from '../components/shelf-list.tsx';
import type { CoverRatio } from '../components/cover.tsx';

type ShelfFixture = {
  id: string;
  title: string;
  type: string;
  language: string;
  ratio: CoverRatio;
  illustrated?: boolean;
  metadata: string[];
  status: string;
  progress: number | null;
  total: number;
  unit: string;
};

export const shelfEntries: ShelfFixture[] = [
  {
    id: 'book',
    illustrated: true,
    title: 'A long journey through the city of stars and the people who changed its history',
    type: 'schema:Book',
    language: 'en',
    ratio: '2:3',
    metadata: ['Iris Park', 'Book'],
    status: 'Reading',
    progress: 3,
    total: 12,
    unit: 'Ch',
  },
  {
    id: 'game',
    illustrated: true,
    title: '星を越えて — 彼方の記憶をたどる旅',
    type: 'schema:VideoGame',
    language: 'ja',
    ratio: '16:9',
    metadata: ['Haru Works', 'Video game'],
    status: 'Playing',
    progress: 2,
    total: 8,
    unit: 'Stage',
  },
  {
    id: 'unknown',
    title: 'The Architecture of the Night',
    type: 'schema:Book',
    language: 'en',
    ratio: '2:3',
    metadata: ['Nadia Quinn', 'Book'],
    status: 'On hold',
    progress: null,
    total: 0,
    unit: '',
  },
];

const now = new Date('2026-10-27T12:00:00Z');

export function shelfCover(entry: ShelfFixture) {
  return {
    subject: { id: entry.id, title: entry.title, types: [entry.type] },
    ratio: entry.ratio,
    ...(entry.illustrated ? storyCover(entry.id) : { cover: null, src: () => '' }),
  };
}

export function ShelfRowFixture({ entry, selectable = true }: { entry: ShelfFixture; selectable?: boolean }) {
  const [selected, setSelected] = useState(false);
  const [progress, setProgress] = useState(entry.progress);
  const [status, setStatus] = useState('current');

  return (
    <ShelfListRow
      href={`#${entry.id}`}
      cover={shelfCover(entry)}
      title={entry.title}
      titleLang={entry.language}
      meta={metaText(entry.metadata)}
      status={status === 'completed' ? 'Completed' : entry.status}
      statusMenuEntries={[
        {
          type: 'radio',
          label: 'Status',
          value: status,
          options: [
            { value: 'current', label: entry.status },
            { value: 'completed', label: 'Completed' },
          ],
          onValueChange: setStatus,
        },
      ]}
      progress={
        progress === null
          ? { value: null, label: 'Progress unknown' }
          : { value: progress / entry.total, label: `${entry.unit} ${progress}/${entry.total}` }
      }
      stepper={
        progress === null
          ? undefined
          : {
              onStep: (delta) => setProgress((current) => Math.max(0, Math.min(entry.total, (current ?? 0) + delta))),
              decreaseLabel: 'Decrease progress',
              increaseLabel: 'Increase progress',
            }
      }
      date={<RelativeTime value="2026-10-26T12:00:00Z" now={now} locale="en" />}
      menuEntries={
        entry.progress === null
          ? undefined
          : [{ type: 'item', label: 'Reset progress', onSelect: () => setProgress(0) }]
      }
      labels={{ select: `Select ${entry.id}`, menu: 'More actions' }}
      selectable={selectable}
      selected={selected}
      onSelectedChange={setSelected}
    />
  );
}
