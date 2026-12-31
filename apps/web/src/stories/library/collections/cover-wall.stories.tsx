import { archiveCover } from '../../../../../../fixtures/storybook/photos';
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
// Assign the ten different jackets before any removal, so restoring a card never changes its neighbours.
const jackets = new Map(examples.map(({ id }, index) => [id, archiveCover(index)]));

const meta = {
  title: 'Library/Collections/Cover Wall',
  id: 'patterns-library-cover-wall',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The four classics keep their own covers. The other cards use sample photographs from Picsum.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Wall({ density }: { density?: CoverDensity }) {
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
    const image = { cover: summary.cover ? (jackets.get(entry.id) ?? summary.cover) : null, src: coverSrc };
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
  render: () => (
    <PatternStory>
      <Wall />
    </PatternStory>
  ),
};
export const Small: Story = {
  name: 'Small cards',
  render: () => (
    <PatternStory>
      <Wall density="small" />
    </PatternStory>
  ),
};
export const Large: Story = {
  name: 'Large cards',
  render: () => (
    <PatternStory>
      <Wall density="large" />
    </PatternStory>
  ),
};
