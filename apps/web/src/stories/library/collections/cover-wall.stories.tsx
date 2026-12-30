import { storyCover } from '../../../../../../scripts/storybook/media';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@rezics/ui/shadcn/button';
import { sharedRatio } from '@rezics/ui/cover';
import { CoverCard, CoverGrid, type CoverDensity } from '@rezics/ui/cover-card';
import {
  classicCatalogueBooks,
  reviewBooks,
  reviewMedia,
  reviewSummary,
} from '../../../kernel/fixtures/collection-showcase';
import { classicSummary, isClassicBookSubject } from '../../../kernel/fixtures/classic-books';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { readerStateText } from '../../../shell/reader-facts';
import { subjectHref } from '../../../subject/subject-href';
import { PatternStory } from '../../page';

const examples = [...reviewMedia.slice(0, 4), ...reviewBooks.slice(0, 6)];
const entries = [...classicCatalogueBooks, ...examples];
// Assign slots before removal so the other jackets never move to a different work.
const sampleKeys = new Map(examples.map(({ id }, index) => [id, 'jacket-' + index]));

const meta = {
  title: 'Library/Collections/Cover Wall',
  id: 'patterns-library-cover-wall',
  args: { seed: 0 },
  argTypes: {
    seed: {
      name: 'Image seed',
      description: 'Change which sample jacket each invented work uses. The same seed restores the same arrangement.',
      control: { type: 'number', min: 0, step: 1 },
      if: { global: 'media', neq: 'pinned' },
    },
  },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Use Images to compare sample jackets on the invented works. The four classics retain their own covers. Online photos request reviewed images from Picsum.',
      },
    },
  },
} satisfies Meta<{ seed: number }>;
export default meta;
type Story = StoryObj<typeof meta>;

function Wall({ density, media, seed }: { density?: CoverDensity; media: unknown; seed: number }) {
  const locale = getLocale();
  const [removed, setRemoved] = useState<string[]>([]);
  const visible = entries.filter(({ id }) => !removed.includes(id));
  const progress = new Map([
    [entries[0]!.id, 0.35],
    [entries[2]!.id, 0.9],
  ]);
  const tiles = visible.map((entry) => {
    const summary = reviewSummary(entry, locale);
    const title = summary.label.value;
    const byline =
      entry.creator && isClassicBookSubject(entry.creator.id)
        ? classicSummary(entry.creator.id, locale).label.value
        : entry.creator?.label;
    const subject = { id: entry.id, title, types: summary.types ?? [entry.type], ...(byline ? { byline } : {}) };
    const key = sampleKeys.get(entry.id);
    const sample =
      key && summary.cover && (media === 'online' || media === 'alternate')
        ? storyCover(seed ? seed + '-' + key : key, media)
        : null;
    const image = sample
      ? { cover: { ...sample.cover, aspectRatio: 5 / 7 }, src: sample.src }
      : { cover: summary.cover ?? null, src: coverSrc };
    return { subject, type: summary.type, image, secondary: byline ?? entry.year?.toString() };
  });
  const ratio = sharedRatio(tiles.map(({ subject }) => subject));
  return (
    <main className="w-full space-y-4 p-4">
      {removed.length > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-2">
          {m.library_removed()}
          <Button variant="link" size="sm" type="button" onClick={() => setRemoved((ids) => ids.slice(0, -1))}>
            {m.library_label_undo()}
          </Button>
        </div>
      )}
      <CoverGrid ratio={ratio} {...(density ? { density } : {})}>
        {tiles.map(({ subject, type, image, secondary }) => {
          const { id, title } = subject;
          const fraction = progress.get(id);
          return (
            <CoverCard
              key={id}
              href={subjectHref({ id, label: title }, locale).href}
              title={title}
              cover={{ subject, ...image }}
              secondary={secondary}
              {...(fraction === undefined
                ? { state: readerStateText(type, 'planned', locale)! }
                : {
                    progress: {
                      value: fraction,
                      label: new Intl.NumberFormat(locale, { style: 'percent' }).format(fraction),
                    },
                  })}
              menuLabel={m.library_entry_actions({ title })}
              menuEntries={[
                { type: 'item', label: m.library_remove(), onSelect: () => setRemoved((ids) => [...ids, id]) },
              ]}
            />
          );
        })}
      </CoverGrid>
    </main>
  );
}

export const Default: Story = {
  name: 'Mixed media wall',
  render: ({ seed }, { globals }) => (
    <PatternStory>
      <Wall seed={seed} media={globals.media} />
    </PatternStory>
  ),
};
export const Small: Story = {
  name: 'Small cards',
  render: ({ seed }, { globals }) => (
    <PatternStory>
      <Wall seed={seed} media={globals.media} density="small" />
    </PatternStory>
  ),
};
export const Large: Story = {
  name: 'Large cards',
  render: ({ seed }, { globals }) => (
    <PatternStory>
      <Wall seed={seed} media={globals.media} density="large" />
    </PatternStory>
  ),
};
