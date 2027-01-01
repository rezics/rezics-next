import { isResultShelf } from '../../features/feed/home-work-library/catalogue';
import { discoveryKey, type DiscoveryPage } from '../../search/discovery';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId, storyViewerId } from './identities';

export type BookEntrySnapshot = {
  state: string;
  audience: 'private' | 'public';
  revision: number;
  incarnationId: string;
};

function signedInReader(request: Request) {
  return request.headers.has('authorization') && storyAccountId() === storyViewerId;
}

/** Discovery binds the reader's entry to each occurrence in the submitted order. */
export function addBookShelfFacts(
  page: DiscoveryPage,
  request: Request,
  read: (id: string) => BookEntrySnapshot | undefined,
) {
  if (!signedInReader(request)) return;
  const subjects = page.hits.filter((hit) => hit.summary.kind === 'subject');
  if (!subjects.some(({ key }) => isResultShelf(key.kind))) return;
  page.viewerFacts = {
    state: 'current',
    question: null,
    rows: subjects.map((hit) => {
      const book = isResultShelf(hit.key.kind);
      const entry = book ? read(hit.key.id) : undefined;
      return {
        rowKey: discoveryKey(hit),
        subjectId: hit.key.id,
        resolvedSubjectId: hit.key.id,
        entry: entry
          ? {
              state: 'present',
              incarnationId: entry.incarnationId,
              entryState: entry.state,
              audience: entry.audience,
              revision: entry.revision,
            }
          : book
            ? { state: 'absent' }
            : { state: 'unavailable', reason: 'scope' },
        vote: { state: 'unavailable', reason: 'question' },
      };
    }),
  };
}

/** Handle only exact Books, Editions and Games owned by the active shelf fixture. */
export function bookShelfAdvice(typeFor: (id: string) => string | undefined): FakeRoute {
  return {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      const { resources } = (await request.json()) as { resources: { id: string; type: string }[] };
      if (!resources.length || !resources.every(({ id, type }) => isResultShelf(type) && typeFor(id) === type)) return;
      const viewerActions = signedInReader(request)
        ? [
            { action: 'library_entry:read', operations: ['library_entry.get'] },
            { action: 'library_entry:update', operations: ['library_entry.put'] },
          ]
        : [];
      return { status: 200, resources: resources.map((resource) => ({ ...resource, viewerActions })) };
    },
  };
}
