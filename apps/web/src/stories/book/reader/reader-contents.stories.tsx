import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { HostedBookReader } from '../../../books/reader/hosted-book-reader';
import { ReadingLayoutContext } from '../../../books/reader/reading-layout';
import { PatternStory } from '../../page';
import { openReaderPanel } from '../../support/reader-panel';
import { contentsExample, type ContentsExample } from './reader-contents-source';

function ContentsReader({ example, start, paged }: { example: ContentsExample; start: number[]; paged?: boolean }) {
  const [book] = useState(() => contentsExample(example, start));
  return (
    <PatternStory path={`/books/${book.address.publication.id}/read`}>
      <ReadingLayoutContext value={{ mode: paged ? 'paged' : 'scroll' }}>
        <HostedBookReader
          address={book.address}
          source={book.source}
          readingIdentity={book}
          credentialMode="anonymous"
        />
      </ReadingLayoutContext>
    </PatternStory>
  );
}

const meta = {
  title: 'Book/Reader/Contents',
  id: 'book-reader-contents',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Open the chapter drawer in a generated novel. Search for 白石橋 across the book or 雪夜來信 to find chapter 8,000. The nested edition has four parts, six volumes per part, 32 chapters per volume and 12 sections per chapter.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await openReaderPanel(canvasElement, 'chapter-outline');
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const TenThousand: Story = {
  name: '10,000 chapters',
  render: () => <ContentsReader example="flat" start={[1]} />,
};

export const DeepLink: Story = {
  name: 'Open at chapter 8,000',
  render: () => <ContentsReader example="flat" start={[8000]} />,
};

export const Nested: Story = {
  name: 'Parts, volumes, chapters and sections',
  render: () => <ContentsReader example="nested" start={[2, 2, 2, 3]} />,
};

export const Mixed: Story = {
  name: 'Readable volume, repeated titles and a missing chapter',
  render: () => <ContentsReader example="mixed" start={[5]} />,
};

export const Phone: Story = {
  globals: { viewport: { value: 'phone390', isRotated: false } },
  render: () => <ContentsReader example="nested" start={[2, 2, 2, 3]} />,
};

export const Paged: Story = {
  name: 'Page turns',
  render: () => <ContentsReader example="flat" start={[8000]} paged />,
};
