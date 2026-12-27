import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { CollectionReadMembers } from '../../../library/collections/reader/collection-reading';
import type { CollectionViewerProjection } from '../../../library/collections/reader/collection-viewer/model';
import { pickText } from '@rezics/composition';
import {
  reviewBooks,
  reviewCover,
  reviewDate,
  reviewId,
  reviewMember,
} from '../../../kernel/fixtures/collection-showcase';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { CoverSources } from '../../../shell/cover-credit';
import { CollectionHeader } from '../../../library/collections/reader/collection-header';
import { copyCollectionMemberReference } from '../../../library/collections/reader/collection-member-details';
import { m } from '../../../paraglide/messages.js';
import { readerStateText } from '../../../shell/reader-facts';
import { getLocale } from '../../../paraglide/runtime.js';
import { QUESTION } from '../../../ratings/question-ids';
import { Button } from '@rezics/ui/shadcn/button';

const collectionId = reviewId(702);
const startHere = 'Start with the map printed inside the cover.';
const occurrences = [
  { book: reviewBooks[0]!, id: 501, note: startHere },
  { book: reviewBooks[1]!, id: 504, note: 'Read the sisters’ letters in the order they were sent.' },
  { book: reviewBooks[0]!, id: 508, note: 'Return to the map and look for the vanished harbour.' },
] as const;

function readingMembers(locale: string) {
  const typeLabel = pickText(definitions.release.types['schema:Book'].labels, locale).text;
  return occurrences.map(({ book, id, note }) => {
    const member = reviewMember(book, id, locale, note);
    return { ...member, subject: { ...member.subject!, typeLabel } };
  });
}

const projection: CollectionViewerProjection = {
  state: 'current',
  question: {
    id: QUESTION,
    revision: 1,
    grain: 'item',
    scale: { min: 0, max: 20, displayStep: 1 },
    meaning: 'Your personal rating of this work',
  },
  rows: [
    {
      rowKey: reviewId(occurrences[0].id),
      subjectId: occurrences[0].book.id,
      actions: { state: 'current', allowed: [] },
      entry: {
        state: 'present',
        incarnationId: '00000000-0000-4000-8000-000000000301',
        audience: 'private' as const,
        entryState: 'in_progress',
        revision: 4,
      },
      vote: {
        state: 'present',
        questionId: QUESTION,
        questionRevision: 1,
        audience: 'private' as const,
        units: 14,
        revision: 5,
      },
    },
    {
      rowKey: reviewId(occurrences[1].id),
      subjectId: occurrences[1].book.id,
      actions: { state: 'current', allowed: [] },
      entry: { state: 'absent' },
      vote: { state: 'absent', questionId: QUESTION, questionRevision: 1 },
    },
    {
      rowKey: reviewId(occurrences[2].id),
      subjectId: occurrences[2].book.id,
      actions: { state: 'unavailable', reason: 'admission' },
      entry: { state: 'unavailable', reason: 'scope' },
      vote: { state: 'unavailable', reason: 'question' },
    },
  ],
};
function Showcase({ layout }: { layout: 'grid' | 'list' }) {
  const locale = getLocale();
  const members = readingMembers(locale);
  const cover = reviewCover(occurrences[0].book);
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4">
      <CollectionHeader
        collection={{ id: collectionId, title: 'Reading the coast twice', cover, coverSource: 'member' }}
        description="Two novels take us from a changing harbour to a railway garden and back to the water."
        curator={{ handle: 'harbour-library', displayName: 'Harbour Library' }}
        curatorHref={`/${locale}/@harbour-library`}
        memberCount={members.length}
        updatedAt={reviewDate}
        actions={null}
      />
      <CollectionReadMembers
        members={members}
        layout={layout}
        comparisonDefinitions={definitions.release.properties}
        viewerProjection={projection}
        currentHref={`/${locale}/collections/${collectionId}?layout=${layout}`}
        onCopy={copyCollectionMemberReference}
      />
      <CoverSources cover={cover} locale={locale} />
    </main>
  );
}

const meta = {
  title: 'Lists/Collections/Personal Reading State',
  id: 'collections-personal-reading-state',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A curator revisits a book with a different note. Only the first occurrence has current reader facts.',
      },
    },
  },
} satisfies Meta<typeof CollectionReadMembers>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ListLayout: Story = {
  render: () => <Showcase layout="list" />,
};

export const GridLayout: Story = {
  render: () => <Showcase layout="grid" />,
};

function RetiredReader() {
  const [retired, setRetired] = useState(false);
  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4">
      <Button type="button" variant="outline" size="sm" onClick={() => setRetired(true)}>
        Replace reader
      </Button>
      <CollectionReadMembers
        members={readingMembers(getLocale()).slice(0, 1)}
        comparisonDefinitions={definitions.release.properties}
        viewerProjection={retired ? { state: 'withheld' } : projection}
        onCopy={copyCollectionMemberReference}
      />
    </main>
  );
}

export const ReaderReplacement: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <RetiredReader />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const facts = canvas.getByRole('region', { name: m.collection_viewer_heading() });
    await expect(facts).toHaveTextContent(readerStateText('schema:Book', 'in_progress', getLocale())!);
    await userEvent.click(canvas.getByRole('button', { name: 'Replace reader' }));
    await expect(facts).not.toBeInTheDocument();
    await expect(canvas.getByText(startHere)).toBeVisible();
  },
};
