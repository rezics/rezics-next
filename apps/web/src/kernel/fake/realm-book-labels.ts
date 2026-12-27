import type { RealmBookLabelChange, RealmBookLabelPage } from '@rezics/client';
import classics from '../../../../../fixtures/literature/classics.json';
import { book, bookId, bookShort, bookSparse } from '../fixtures/book-showcase';
import { classicBooks, classicSummary } from '../fixtures/classic-books';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { interfaceRealmHome, interfaceRealmId } from './realm-home-interface';

const bookRealm = bookId(939);
let serial = 1040;
const realm = {
  id: bookRealm,
  title: 'Night Ferry Readers',
  address: 'night-ferry',
  visibility: 'protected',
  head: bookId(940),
} as const;
const path = '/v1/realms/' + bookRealm + '/bookLabels';
const sharedBook = classicBooks[0]!.id;
const works = [book, bookSparse, bookShort, { id: sharedBook, label: classicSummary(sharedBook).label.value }];
const concepts = [
  'Ferry crossings',
  'Ferry crossings',
  'Tide tables',
  'Navigation',
  'Quays',
  'Chart rooms',
  'High water',
  'Tidal islands',
  'Logbooks',
  'Shorelines',
  'Lighthouses',
  'Sea walls',
  'Harbour pilots',
  'Night watches',
].map((label, index) => ({ id: bookId(950 + index), label }));
const decisions = new Map<string, { endorsed: boolean; decisionId: string }>();
const receipts = new Map<string, { decisionId: string; change: RealmBookLabelChange }>();
export const labelVisit = {
  reads: [] as string[],
  writes: [] as string[],
  hidden: '',
  loseReceipt: false,
};

export function prepareRealmBookLabels() {
  serial = 1040;
  labelVisit.reads.length = 0;
  labelVisit.writes.length = 0;
  labelVisit.hidden = '';
  labelVisit.loseReceipt = false;
  receipts.clear();
  decisions.clear();
  concepts
    .slice(0, 13)
    .forEach(({ id }, index) =>
      decisions.set(book.id + '/schema:keywords/' + id, { endorsed: true, decisionId: bookId(970 + index) }),
    );
  decisions.set(bookShort.id + '/schema:genre/' + concepts[13]!.id, { endorsed: true, decisionId: bookId(1001) });
  decisions.set(sharedBook + '/schema:keywords/' + concepts[13]!.id, { endorsed: true, decisionId: bookId(1002) });
  return () => decisions.clear();
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/bookLabels`,
    story: ({ request }) => {
      if (!request.headers.has('authorization') || !fakeAdmitted.includes('realm.book_labels')) return { status: 403 };
      labelVisit.reads.push(request.url);
      const query = new URL(request.url).searchParams;
      const topic = query.get('property') === 'schema:keywords';
      const concept = topic ? classics.concepts.familyRelationships : classics.concepts.literaryFiction;
      const subject = (id: string) => ({ id, label: classicSummary(id).label.value });
      // Both works share the club's label, even though their catalogue classifications differ.
      const paired = classicBooks
        .slice(0, 2)
        .map(({ id }, index) => ({ id, decisionId: bookId((topic ? 1150 : 1140) + index) }));
      const work = paired.find(({ id }) => id === query.get('bookId'));
      if (query.has('bookId') && !work) return { status: 404 };
      if ((!work || query.has('conceptId')) && query.get('conceptId') !== concept.id) return { status: 404 };
      if (query.has('conceptId') && labelVisit.hidden === concept.id) return { status: 404 };
      const { realmId: id, title, address, headRevisionId: head } = interfaceRealmHome(false).realm;
      const page: RealmBookLabelPage = {
        realm: { id, title, address, head, visibility: 'public' },
        property: topic ? 'schema:keywords' : 'schema:genre',
        canManage: false,
        direction: work ? 'concepts' : 'books',
        anchor: subject(work?.id ?? concept.id),
        items:
          labelVisit.hidden === concept.id
            ? []
            : work
              ? [{ target: subject(concept.id), decisionId: work.decisionId, endorsed: true }]
              : paired.map(({ id, decisionId }) => ({ target: subject(id), decisionId, endorsed: true })),
        next: null,
      };
      return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: '/v1/realms/' + bookRealm,
    story: () =>
      fakeAdmitted.includes('realm.book_labels')
        ? {
            status: 200,
            realm: { ...realm, realmId: bookRealm, headRevisionId: realm.head, state: 'active', contextId: null },
          }
        : undefined,
  },
  {
    method: 'GET',
    path: '/v1/realmAddresses/night-ferry',
    story: () => (fakeAdmitted.includes('realm.book_labels') ? { status: 200, realmId: bookRealm } : undefined),
  },
  {
    method: 'GET',
    path,
    story: ({ request }) => {
      if (!request.headers.has('authorization') || !fakeAdmitted.includes('realm.book_labels')) return { status: 403 };
      labelVisit.reads.push(request.url);
      const query = new URL(request.url).searchParams;
      const property = query.get('property') === 'schema:genre' ? 'schema:genre' : 'schema:keywords';
      const concept = concepts.find((item) => item.id === query.get('conceptId'));
      const work = works.find((item) => item.id === query.get('bookId'));
      const anchor = work ?? concept;
      if (
        !anchor ||
        concept?.id === labelVisit.hidden ||
        (query.has('conceptId') && !concept) ||
        (query.has('bookId') && !work)
      )
        return { status: 404 };
      const selected = !work ? works : concept ? [concept] : concepts;
      const rows = selected.flatMap((target) => {
        if (target.id === labelVisit.hidden) return [];
        const head = decisions.get((work ?? target).id + '/' + property + '/' + (concept ?? target).id);
        return head?.endorsed || (work && concept)
          ? [{ target, endorsed: head?.endorsed ?? false, decisionId: head?.decisionId ?? null }]
          : [];
      });
      const start = query.has('cursor') ? 12 : 0;
      const page: RealmBookLabelPage = {
        realm,
        property,
        canManage: true,
        direction: work ? 'concepts' : 'books',
        anchor,
        items: rows.slice(start, start + 12),
        next: rows.length > start + 12 ? 'more-concepts' : null,
      };
      return { status: 200, ...page };
    },
  },
  {
    method: 'POST',
    path,
    story: async ({ request }) => {
      if (!request.headers.has('authorization') || !fakeAdmitted.includes('realm.decide_book_label'))
        return { status: 403 };
      const change = (await request.json()) as RealmBookLabelChange;
      const intent = request.headers.get('idempotency-key');
      if (!intent || change.conceptId === labelVisit.hidden) return { status: 403 };
      labelVisit.writes.push(intent);
      const receipt = receipts.get(intent);
      if (receipt)
        return JSON.stringify(change) === JSON.stringify(receipt.change)
          ? { status: 200, decisionId: receipt.decisionId }
          : { status: 422 };
      const key = change.bookId + '/' + change.property + '/' + change.conceptId;
      if (
        (decisions.get(key)?.decisionId ?? null) !== change.expectedDecisionId ||
        !works.some((work) => work.id === change.bookId) ||
        !concepts.some((concept) => concept.id === change.conceptId) ||
        change.expectedRealmHead !== realm.head
      )
        return { status: 409 };
      const decisionId = bookId(serial++);
      decisions.set(key, { decisionId, endorsed: change.action === 'endorse' });
      receipts.set(intent, { decisionId, change });
      if (labelVisit.loseReceipt) {
        labelVisit.loseReceipt = false;
        return { status: 503 };
      }
      return { status: 200, decisionId };
    },
  },
];
