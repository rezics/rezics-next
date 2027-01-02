import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FeedItem, FeedPage } from '../src/features/pages/home-feed-read';
import { admittedFeedWorkId } from '../src/features/feed/home-work-library/contract';
import { discoveryCollectionCard } from '../src/kernel/fake/discovery-collection-card';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';
import { recordedBookState } from '../src/kernel/fake/library-entry-states';
import { readerStateText } from '../src/shell/reader-facts';
import { m } from '../src/paraglide/messages.js';
import { setLocale } from '../src/paraglide/runtime.js';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/' });
const restoreDomGlobals = installLayoutGlobals(window, { HTMLButtonElement: window.HTMLButtonElement });
mock.module('@tanstack/react-start', () => import('../.storybook/react-start'));
mock.module('@tanstack/react-start/server', () => import('../.storybook/react-start'));
mock.module('cloudflare:workers', () => ({ env: {} }));
const { createRoot } = await import('react-dom/client');
const { HomeFeedConsumer } = await import('../src/features/feed/home-feed');

const readerId = 'reader-1';
const realmId = '00000000-0000-7000-8000-000000000002';
const collectionId = '00000000-0000-7000-8000-0000000000c1';
const memberId = '00000000-0000-7000-8000-0000000000b1';
const standardQuestion = {
  id: '00000000-0000-7000-8000-000000000001',
  revision: 1,
  grain: 'work',
  scale: { min: 0, max: 20, displayStep: 1 },
  meaning: 'Overall',
};

/** The seeded persona's Home page: a discovery Collection with installed facts and an admitted work. */
function seededPage(): FeedPage {
  const work = homeFeedStoryPage('en', true, 'mixed').feedItems.find((item) => admittedFeedWorkId(item));
  if (!work) throw new Error('The Home story fixture must supply an admitted work row');
  const collection: FeedItem = {
    id: `discovery:commerce:${collectionId}`,
    source: 'discovery',
    occurredAt: null,
    key: { owner: 'commerce', kind: 'collection', route: 0, id: collectionId },
    summary: {
      id: collectionId,
      title: 'Seeded shelf',
      description: 'A seeded selection.',
      card: {
        ...discoveryCollectionCard({ id: collectionId, title: 'Seeded shelf', description: 'A seeded selection.' }),
        curator: { state: 'available', id: readerId, label: 'Ada', destination: '/@ada' },
        preview: {
          state: 'available',
          members: [
            {
              id: memberId,
              subject: {
                id: work.destination.id,
                type: 'schema:Book',
                types: ['schema:Book'],
                label: { value: 'Seeded work', language: 'en' },
              },
            },
          ],
          partial: false,
          truncated: false,
        },
      },
    },
    destination: { kind: 'collection', id: collectionId, title: 'Seeded shelf' },
  };
  return {
    feedItems: [collection, work],
    next: null,
    asOf: '2026-11-04T00:00:00Z',
    sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
  };
}

function withPersonalFacts(page: FeedPage): FeedPage {
  const work = page.feedItems.find((item) => admittedFeedWorkId(item));
  if (!work) throw new Error('The seeded page must contain its admitted work row');
  return {
    ...page,
    viewerPersonalActions: {
      state: 'current',
      question: standardQuestion,
      rows: [
        {
          rowKey: work.id,
          subjectId: work.destination.id,
          entry: {
            state: 'present',
            incarnationId: null,
            audience: 'private' as const,
            entryState: recordedBookState('active')!,
            revision: 4,
          },
          vote: {
            state: 'present',
            questionId: standardQuestion.id,
            questionRevision: 1,
            audience: 'private' as const,
            units: 14,
            revision: 2,
          },
          actions: {
            state: 'current',
            allowed: [{ action: 'library_entry:update', operations: ['library_entry.put'] }],
          },
        },
      ],
    },
  };
}

const host = window.document.createElement('div');
window.document.body.append(host);
let root: ReturnType<typeof createRoot>;
let client: QueryClient;

async function paint(element: ReactNode) {
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
  });
}

function journey(key: string, page: FeedPage, reader: string | null) {
  return (
    <HomeFeedConsumer
      key={key}
      initial={{ state: 'ready', page }}
      locale="en"
      signedIn={reader !== null}
      origin="https://site.test"
      reader={reader}
      credentialEpoch={reader ? `${reader}:csrf` : null}
      read={async () => ({ state: 'ready', page })}
      readKinds={async () => ({ status: 'unavailable' })}
      readRealm={async () => ({
        status: 'ready',
        realm: { realmId, headRevisionId: realmId, title: 'Room', address: 'reading-room' },
      })}
      readQuestions={async () => ({ status: 'unavailable', code: 'unavailable' })}
      readQuestion={async () => ({
        status: 'ready',
        question: {
          id: standardQuestion.id,
          revision: 1,
          label: 'Overall',
          grain: 'work',
          scale: standardQuestion.scale,
        },
      })}
    />
  );
}

beforeEach(() => {
  setLocale('en', { reload: false });
  client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: readerId, csrfToken: 'csrf' });
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
});
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  restoreDomGlobals();
});

test('seeded Home persona journey: public Collection facts show to everyone, private facts and advice follow the signed-in reader and retire at sign-out', async () => {
  const page = seededPage();
  // Anonymous reader: installed Collection facts only; no personal facts and no private reaction permission.
  await paint(journey('anonymous', page, null));
  const curator = () => host.querySelector('a[href="/en/@ada"]')?.textContent;
  expect(curator()).toContain('Ada');
  expect(host.querySelector(`a[href*="${memberId}"]`)).not.toBeNull();
  expect(host.textContent).not.toContain('7 / 10');

  await paint(journey('signed-in', withPersonalFacts(page), readerId));
  const score = m.subject_ratings_yours({ score: '7 / 10' }, { locale: 'en' });
  expect(host.textContent).toContain(score);
  expect(host.querySelector('a[href*="slot=collections"]')?.textContent).toBe(
    readerStateText('schema:Book', recordedBookState('active')!, 'en'),
  );

  await paint(journey('signed-in', withPersonalFacts(page), null));
  expect(host.textContent).not.toContain(score);
  expect(curator()).toContain('Ada');
});
