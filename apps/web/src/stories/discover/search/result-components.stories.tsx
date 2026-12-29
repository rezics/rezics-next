import { curatedCollectionFields } from '../../../kernel/fixtures/collection-subject';
import { bundledRelease } from '@rezics/definitions/bundled';
import {
  reviewBooks,
  reviewFacts,
  reviewSummary,
  reviewCover,
  reviewCreators,
  reviewDate,
  reviewId as fixtureId,
} from '../../../kernel/fixtures/collection-showcase';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactNode } from 'react';
import { expect, within } from 'storybook/test';
import { discoveryExample } from '../../../kernel/fake/search-discovery';
import { getLocale } from '../../../paraglide/runtime.js';
import type { PublicDiscoveryHit } from '../../../search/discovery';
import { AccountResultRow } from '../../../search/discovery-account-row';
import { DiscoveryPublicRow } from '../../../search/discovery-public-rows';
import { RealmEntryControls } from '../../../search/realm-entry/controls';
import { RealmAuthorResults } from '../../../search/realm-author-results';
import { ReleaseResultRow } from '../../../search/release-child-row';
import type { ReleaseSearchCard } from '../../../search/release-search-query';
import { ResultList, type ResultHit } from '../../../search/results';
import { ericWork, miraWork, pocketEdition, siege } from './glass-almanac';
import { lanternBooks, namesake } from './book-namesakes';

const book = reviewBooks[0]!;
const bookId = book.id;
const authorId = reviewCreators[0].id;
const collectionId = '00000000-0000-4000-8000-000000000983';
const reviewId = '00000000-0000-4000-8000-000000000984';
const realmExampleId = '00000000-0000-4000-8000-000000000985';
const privateRealmId = '00000000-0000-4000-8000-000000000987';
const releaseId = '00000000-0000-7000-8000-000000000986';
const bookTitle = book.labels.en!;
const bookCover = reviewCover(book);
const subjects: ResultHit[] = [
  {
    id: bookId,
    type: 'schema:Book',
    labels: { en: bookTitle },
    descriptions: { en: book.description },
    summary: {
      id: bookId,
      label: { value: bookTitle, language: 'en' },
      type: 'schema:Book',
      types: ['schema:Book'],
      cover: bookCover,
    },
    facts: {
      'schema:datePublished': [{ kind: 'time', year: book.year! }],
      'schema:author': [{ kind: 'item', id: authorId, labels: { en: 'Nao Mizuno' } }],
    },
    listPresentation: { imageAspect: 'portrait', keyFacts: ['schema:author'] },
    matchEvidence: {
      state: 'current',
      source: { id: bookId, revision: 1 },
      query: '0'.repeat(64),
      reasons: [
        {
          field: 'title',
          language: 'en',
          text: bookTitle,
          spans: [{ start: bookTitle.indexOf('Harbours'), end: bookTitle.length }],
        },
        {
          field: 'alias',
          language: 'en',
          text: 'Quiet Harbours',
          spans: [{ start: 6, end: 14 }],
        },
      ],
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

const collection = {
  id: collectionId,
  title: 'Cities after dark',
  description: 'Follow a harbour cartographer, a gardener and seven travellers through three cities at dusk.',
};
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
        curator: { state: 'available', id: fixtureId(701), label: 'Mira', destination: '/@mira' },
        preview: {
          state: 'available',
          members: reviewBooks.slice(0, 3).map(({ id, type, labels }, index) => ({
            id: fixtureId(801 + index),
            subject: { id, type, types: [type], label: { value: labels.en!, language: 'en' } },
          })),
          partial: false,
          truncated: true,
        },
        ...curatedCollectionFields(),
        memberCount: reviewBooks.length,
        orderEpoch: 1,
        createdAt: reviewDate,
        updatedAt: reviewDate,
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
        visibility: 'public',
        joinPolicy: 'open',
        avatar: {
          state: 'available',
          mediaId: '0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d0003',
          realmId: realmExampleId,
          format: 'webp',
          width: 320,
        },
      },
    },
  },
} satisfies PublicDiscoveryHit;

const privateRealmHit = {
  key: { owner: 'community', kind: 'realm', route: 0, id: privateRealmId },
  summary: {
    kind: 'realm',
    value: {
      id: privateRealmId,
      address: 'harbour-translations',
      title: 'Harbour Translators',
      presentation: {
        identity: { kind: 'realm', id: privateRealmId, name: 'Harbour Translators' },
        visibility: 'protected',
        joinPolicy: 'approval_required',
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
  name: 'Book, film and person hits',
  render: () => (
    <ResultList
      analysis
      hits={subjects}
      hitTypes={{ 'schema:Book': { en: 'Book' }, 'schema:Movie': { en: 'Film' }, 'schema:Person': { en: 'Person' } }}
      locale={getLocale()}
      yearProperties={['schema:datePublished']}
    />
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const book = canvas.getAllByRole('listitem')[0]!;
    const result = within(book).getByRole('link', { name: bookTitle });
    const credit = within(book).getByRole('link', { name: 'Nao Mizuno' });
    const explanation = book.querySelector('summary')!;
    await expect(result.querySelector('mark')).toHaveTextContent('Harbours');
    // A role query cannot catch a stretched link covering the disclosure or missing the synopsis.
    function targetAt(element: Element) {
      const { left, top, width, height } = element.getBoundingClientRect();
      return element.ownerDocument.elementFromPoint(left + width / 2, top + height / 2)?.closest('a, summary');
    }
    await expect(targetAt(book.querySelector('[data-content-item-slot="preview"]')!)).toBe(result);
    await expect(targetAt(credit)).toBe(credit);
    await expect(targetAt(explanation)).toBe(explanation);
  },
};

export const GlassAlmanac: Story = {
  name: 'Compare the length of works and editions',
  render: () => {
    const count = (amount: number) => ({ kind: 'quantity' as const, amount: String(amount), unit: '1' });
    const locale = getLocale();
    return (
      <ResultList
        hits={[
          ...[miraWork, siege, ericWork, pocketEdition].map((entry) => ({
            id: entry.id,
            type: entry.type,
            labels: entry.labels,
            summary: reviewSummary(entry, locale),
            facts: reviewFacts(entry),
          })),
          {
            ...namesake(14, 'Glass Almanac Field Notes'),
            facts: { 'schema:wordCount': [count(23000)], 'rezics:chapterCount': [count(0)] },
          },
        ]}
        librarySignedIn={false}
        hitTypes={{
          'schema:Book': bundledRelease.types['schema:Book']!.labels,
          'bf:Instance': bundledRelease.types['bf:Instance']!.labels,
        }}
        factDefinitions={bundledRelease.properties}
        locale={getLocale()}
        yearProperties={['schema:datePublished']}
      />
    );
  },
};

export const Namesakes: Story = {
  name: 'Choose a book by author, publication date or reference',
  render: () => (
    <ResultList
      hits={[
        ...lanternBooks,
        namesake(3, 'The Night Boat', undefined, 1931),
        namesake(4, 'The Night Boat', undefined, 2025),
        namesake(5, 'The Crossing'),
        namesake(6, 'The Crossing'),
      ]}
      librarySignedIn={false}
      scopeType="schema:Book"
      hitTypes={{ 'schema:Book': bundledRelease.types['schema:Book']!.labels }}
      factDefinitions={bundledRelease.properties}
      locale={getLocale()}
      yearProperties={['schema:datePublished']}
    />
  ),
};

export const SharedCredits: Story = {
  name: 'Find authors and genres shared by books',
  render: () => (
    <ResultList
      analysis
      hits={reviewBooks.map((work) => ({
        id: work.id,
        type: work.type,
        labels: work.labels,
        summary: reviewSummary(work, getLocale()),
        facts: reviewFacts(work),
        listPresentation: { imageAspect: 'portrait', keyFacts: ['schema:author', 'schema:genre'] },
      }))}
      hitTypes={{ 'schema:Book': bundledRelease.types['schema:Book']?.labels ?? {} }}
      factDefinitions={bundledRelease.properties}
      locale={getLocale()}
      yearProperties={['schema:datePublished']}
    />
  ),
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
  name: 'Public Realm and private introduction',
  render: () => (
    <>
      {[realmHit, privateRealmHit].map((hit) => {
        const { id, address } = hit.summary.value;
        return (
          <DiscoveryPublicRow
            key={id}
            hit={hit}
            kind="Realm"
            locale={getLocale()}
            actions={
              <RealmEntryControls
                id={id}
                locale={getLocale()}
                returnTo={`/${getLocale()}/search?q=harbour`}
                signedOut
                row={{
                  id,
                  destination: { kind: 'realm', realmId: id, address },
                  ...(id === privateRealmId
                    ? ({ entry: 'preview', admission: 'unavailable', follow: { state: 'unavailable' } } as const)
                    : ({ entry: 'allowed', admission: 'sign-in', follow: { state: 'sign-in' } } as const)),
                }}
              />
            }
          />
        );
      })}
    </>
  ),
};

const release: ReleaseSearchCard = {
  id: releaseId,
  type: 'bf:Instance',
  kind: 'bf:Instance',
  base: {
    id: releaseId,
    kind: 'bf:Instance',
    kindLabel: { value: 'Edition', language: 'en' },
    title: null,
    image: null,
    url: { id: releaseId, label: null },
  },
  matchEvidence: { state: 'unavailable' },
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
