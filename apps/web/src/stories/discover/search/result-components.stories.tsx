import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactNode } from 'react';
import { expect, within } from 'storybook/test';
import { discoveryExample } from '../../../kernel/fake/search-discovery';
import { getLocale } from '../../../paraglide/runtime.js';
import type { PublicDiscoveryHit } from '../../../search/discovery';
import { AccountResultRow } from '../../../search/discovery-account-row';
import { DiscoveryPublicRow } from '../../../search/discovery-public-rows';
import { RealmAuthorResults } from '../../../search/realm-author-results';
import { ReleaseResultRow } from '../../../search/release-child-row';
import type { ReleaseSearchCard } from '../../../search/release-search-query';
import { ResultList, type ResultHit } from '../../../search/results';

const bookId = '00000000-0000-4000-8000-000000000981';
const authorId = '00000000-0000-4000-8000-000000000982';
const collectionId = '00000000-0000-4000-8000-000000000983';
const reviewId = '00000000-0000-4000-8000-000000000984';
const realmExampleId = '00000000-0000-4000-8000-000000000985';
const releaseId = '00000000-0000-7000-8000-000000000986';
const bookTitle = 'The Quiet Harbours Atlas';
const bookCover = {
  media: '0193c000-0000-7000-8000-000000000101',
  width: 640,
  height: 896,
  placeholder: { thumbhash: '', color: '#345864' },
  variants: [{ format: 'webp' as const, width: 320 }],
  focalPoint: null,
  credit: null,
};
const subjects: ResultHit[] = [
  {
    id: bookId,
    type: 'schema:Book',
    labels: { en: bookTitle },
    descriptions: { en: 'A night surveyor discovers that the tide has been quietly redrawing the old city.' },
    summary: {
      id: bookId,
      label: { value: bookTitle, language: 'en' },
      type: 'schema:Book',
      types: ['schema:Book'],
      cover: bookCover,
    },
    facts: { 'schema:author': [{ kind: 'item', id: authorId, labels: { en: 'Nao Mizuno' } }] },
    listPresentation: { imageAspect: 'portrait', keyFacts: ['schema:author'] },
    matchEvidence: {
      state: 'current',
      source: { id: bookId, revision: 1 },
      query: '0'.repeat(64),
      reasons: [{ field: 'title', language: 'en', text: bookTitle, spans: [{ start: 10, end: 18 }] }],
    },
  },
  {
    id: 'sample-film',
    type: 'schema:Movie',
    labels: { en: 'Night Lanterns' },
    descriptions: { en: 'A last ferry carries a single passenger across the bay.' },
    listPresentation: { imageAspect: 'landscape', keyFacts: [] },
  },
  { id: authorId, type: 'schema:Person', labels: { en: 'Nao Mizuno' } },
];
const accounts = discoveryExample.hits.flatMap(({ summary }) => (summary.kind === 'account' ? [summary.value] : []));

const collection = { id: collectionId, title: 'Cities after dark', description: 'Stories about cities after sunset.' };
const collectionHit = {
  key: { owner: 'library', kind: 'collection', route: 0, id: collectionId },
  summary: {
    kind: 'collection',
    value: {
      ...collection,
      card: {
        ...collection,
        kind: 'collection',
        destination: `/collections/${collectionId}`,
        visibility: 'public',
        revision: 1,
        sourceGeneration: '1',
        presentationKind: 'schema:Book',
        presentationKindSource: 'owner',
        cover: bookCover,
        coverSource: 'owner',
        curator: { state: 'unavailable', reason: 'native_projection' },
        preview: { state: 'empty' },
        membershipKind: 'dynamic',
        outputGeneration: '1',
      },
    },
  },
} satisfies PublicDiscoveryHit;
const reviewHit = {
  key: { owner: 'content', kind: 'review', route: 0, id: reviewId },
  summary: {
    kind: 'review',
    value: {
      id: reviewId,
      kind: 'review',
      title: 'The city between the maps',
      author: { displayName: 'Mira', handle: 'mira' },
      excerpt: 'The book makes a mystery out of changes that almost no one is watching.',
      subject: { id: bookId, title: bookTitle },
    },
  },
} satisfies PublicDiscoveryHit;
const realmHit = {
  key: { owner: 'community', kind: 'realm', route: 0, id: realmExampleId },
  summary: {
    kind: 'realm',
    value: {
      id: realmExampleId,
      address: 'harbour-readers',
      title: 'Harbour Readers',
      summary: 'A reading group for stories set by the sea.',
      presentation: {
        identity: { kind: 'realm', id: realmExampleId, name: 'Harbour Readers' },
        avatar: { state: 'none' },
      },
    },
  },
} satisfies PublicDiscoveryHit;

function ResultComponents({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-3xl p-4 sm:p-8">{children}</div>;
}

const meta = {
  title: 'Discover/Search/Result Components',
  component: ResultComponents,
  args: { children: null },
  decorators: [
    (Story) => (
      <ResultComponents>
        <Story />
      </ResultComponents>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    docs: {
      description: {
        component: 'The result renderers take synthetic summaries directly, without submitting a search.',
      },
    },
  },
} satisfies Meta<typeof ResultComponents>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Subjects: Story = {
  render: () => (
    <ResultList
      hits={subjects}
      hitTypes={{ 'schema:Book': { en: 'Book' }, 'schema:Movie': { en: 'Film' }, 'schema:Person': { en: 'Person' } }}
      locale={getLocale()}
      yearProperties={[]}
    />
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const book = canvas.getAllByRole('listitem')[0]!;
    await expect(within(book).getByRole('link', { name: bookTitle })).toBeVisible();
    await expect(within(book).getByRole('link', { name: 'Nao Mizuno' })).toBeVisible();
    await expect(book.querySelector('mark')).toHaveTextContent('Harbours');
    await expect(book.querySelector('[data-slot="cover"]')).toHaveAttribute('data-ratio', '5:7');
  },
};
export const Accounts: Story = {
  render: () => (
    <>
      {accounts.map((account) => (
        <AccountResultRow key={account.id} account={account} kind="Account" locale={getLocale()} />
      ))}
    </>
  ),
};
export const Collection: Story = {
  render: () => <DiscoveryPublicRow hit={collectionHit} kind="Collection" locale={getLocale()} />,
};
export const Review: Story = {
  render: () => <DiscoveryPublicRow hit={reviewHit} kind="Review" locale={getLocale()} />,
};
export const Space: Story = {
  render: () => <DiscoveryPublicRow hit={realmHit} kind="Realm" locale={getLocale()} />,
};

const release: ReleaseSearchCard = {
  id: releaseId,
  type: 'bf:Instance',
  kind: 'bf:Instance',
  base: { kindLabel: { value: 'Edition', language: 'en' } },
  labels: { en: 'The Quiet Harbours Atlas, illustrated edition' },
  summary: {
    id: releaseId,
    type: 'bf:Instance',
    types: ['bf:Instance'],
    creativeWork: true,
    label: null,
    cover: null,
  },
  facts: { 'schema:datePublished': [{ kind: 'time', year: 2026, month: 3 }] },
};
export const Release: Story = {
  render: () => (
    <ul>
      <ReleaseResultRow card={release} locale={getLocale()} />
    </ul>
  ),
};
export const RealmAuthor: Story = {
  render: () => (
    <RealmAuthorResults
      locale={getLocale()}
      fields={{ realm: 'harbour-readers', author: 'mira', kind: 'review' }}
      result={{
        state: 'ready',
        realmId: realmExampleId,
        realmTitle: 'Harbour Readers',
        handle: 'mira',
        entries: [
          {
            id: reviewId,
            title: reviewHit.summary.value.title,
            href: '#review',
            excerpt: reviewHit.summary.value.excerpt,
            at: '2026-03-10T00:00:00Z',
          },
        ],
        next: null,
      }}
    />
  ),
};
