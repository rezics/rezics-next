import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  blogThemePresets,
  type PageQuery,
  type PageResultFor,
  type PublishedSummary,
  type PublisherPage,
} from '@rezics/blog';
import type { BlogClient } from '@rezics/client/blog';
import { fromPlainText } from '@rezics/document';
import { photos } from '../../../../../fixtures/storybook/photos';
import { PatternStory } from '../../stories/page';
import { BlogAppearance } from './index';

const meta = {
  title: 'Blog/Appearance',
  id: 'patterns-blog-appearance',
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const id = (n: number) => '0197ac30-26e1-72a7-9b6d-' + String(n).padStart(12, '0');
const page: PublisherPage = {
  id: id(1),
  versionId: id(2),
  name: 'Ridgeline',
  description: 'A walking journal from the northern valleys. New field notes every other Friday.',
  language: 'en',
  visibility: 'public',
  blogEnabled: true,
  commentsEnabled: true,
  classification: { revision: 0, fields: [] },
  theme: {
    ...blogThemePresets.journal,
    name: 'Copper beech',
    home: ['intro', 'links', 'posts'],
    links: [
      { label: 'About the journal', href: '/about' },
      { label: 'Walking maps', href: '/maps' },
    ],
  },
};
const articles = [
  {
    title: 'Where the last pine grows',
    summary: 'At the edge of the forest, the trail follows a crease in the rock.',
    photo: 8,
  },
  { title: 'Crossing the watershed', summary: 'Climbing through the clouds to find the pass before dusk.', photo: 2 },
  { title: 'A morning on the lake', summary: 'Three herons at the water’s edge and a borrowed canoe.', photo: 0 },
  { title: 'The ferry home', summary: 'Fog rolls in as we wait on the pier.', photo: 5 },
];
const items: PublishedSummary[] = articles.map(({ title, summary, photo }, i) => {
  const publishedAt = new Date(Date.UTC(2026, 8, 18 - i * 14)).toISOString();
  return {
    title,
    summary,
    publishedAt,
    updatedAt: publishedAt,
    pageId: page.id,
    articleId: id(10 + i),
    revisionId: id(20 + i),
    language: page.language,
    slug: 'walk-' + i,
    authorId: id(3),
    kind: 'article',
    byline: 'Robin Lee',
    commentsEnabled: true,
    filing: { choices: [], policyRevision: 0 },
    visibility: 'public',
    coverUrl: photos[photo]!.src,
  };
});

function fixture(empty: boolean): BlogClient {
  return {
    async read<Q extends PageQuery>(query: Q) {
      const common = { page, stamp: '1' };
      if (query.op === 'entries') {
        const list: PageResultFor<'entries'> = { ...common, op: 'entries', items: empty ? [] : items, next: null };
        return list as PageResultFor<Q['op']>;
      }
      if (query.op === 'entry' && query.slug === items[0]!.slug) {
        const detail: PageResultFor<'entry'> = {
          ...common,
          op: 'entry',
          article: {
            ...items[0]!,
            body: fromPlainText(
              'By noon the valley floor was already in shade. We followed the river as far as the wooden bridge.\nBeyond the bridge we could see a single tree growing sideways above the water.',
            ),
            subjectIds: [],
            licence: 'CC BY 4.0',
          },
        };
        return detail as PageResultFor<Q['op']>;
      }
      throw new Error('Unexpected preview read');
    },
    async setFollow() {
      throw new Error('Following is inactive in the design preview');
    },
    async change() {
      throw new Error('The desk owns writes');
    },
  };
}

function Workshop({ empty = false }: { empty?: boolean }) {
  const [client] = useState(() => fixture(empty));
  const [current, setCurrent] = useState(page);
  return (
    <PatternStory>
      <main className="mx-auto w-full min-w-0 max-w-7xl space-y-6 px-4 py-5 wrap-anywhere md:px-8 md:py-8">
        <h1 className="text-2xl font-semibold tracking-tight">{current.name}</h1>
        <BlogAppearance
          page={current}
          client={client}
          onSave={async (theme) => setCurrent({ ...current, theme, versionId: crypto.randomUUID() })}
        />
      </main>
    </PatternStory>
  );
}

export const Published: Story = { render: () => <Workshop /> };
export const BeforePublishing: Story = { render: () => <Workshop empty /> };
