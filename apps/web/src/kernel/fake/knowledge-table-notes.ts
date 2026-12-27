import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { knowledgeCreateAccount, knowledgeCreateSubject } from './knowledge-create-entry';
import { encoded, paragraph } from './knowledge-public-document';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-000000000' + n;
const notebookId = id(701);
const structureRevisionId = id(702);
const notebook = {
  notebookId,
  structureRevisionId,
  subjectId: knowledgeCreateSubject.id,
  title: 'Island crossings',
  createdAt: '2026-11-01T12:00:00Z',
};
const root = '/v1/accounts/' + knowledgeCreateAccount + '/knowledge/notebooks';
const headers = { 'cache-control': 'private, no-store' };
const original = 'Crossing';
const renamed = 'Crossing by ferry · corrected';
const title = (i: number) => (i === 1 && fixture?.renamed ? renamed : original);
const documentIds = [id(710), id(711)];
let fixture: { renamed: boolean } | undefined;
export function tableNotes(renamed: boolean) {
  const active = { renamed };
  fixture = active;
  return () => {
    if (fixture === active) fixture = undefined;
  };
}
function denied(request: Request) {
  if (
    storyAccountId() !== knowledgeCreateAccount ||
    request.headers.get('authorization') !== 'Bearer recorded-story-token'
  )
    return { status: 403, code: 'forbidden', headers };
}
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: root,
    story: ({ request }) => {
      if (!fixture) return;
      return denied(request) ?? { status: 200, headers, notebooks: [notebook], next: null };
    },
  },
  {
    method: 'GET',
    path: root + '/' + notebookId + '/outline',
    story: ({ request }) => {
      if (!fixture) return;
      const query = new URL(request.url).searchParams;
      const placements = query.has('parentPlacementId')
        ? []
        : documentIds.map((documentId, i) => ({
            documentId,
            placementId: id(720 + i),
            title: title(i),
            parentPlacementId: null,
            position: String(i + 1),
          }));
      return (
        denied(request) ?? {
          status: 200,
          headers,
          notebookId,
          structureRevisionId,
          parentPlacementId: query.get('parentPlacementId'),
          placements,
          next: null,
        }
      );
    },
  },
  ...documentIds.map((documentId, i): FakeRoute => ({
    method: 'GET',
    path: root + '/' + notebookId + '/documents/' + documentId,
    story: async ({ request }) => {
      if (!fixture) return;
      const refusal = denied(request);
      if (refusal) return refusal;
      const requested = new URL(request.url).searchParams.get('revisionId');
      const corrected = i === 1 && fixture.renamed && requested !== id(731);
      const revisionId = corrected ? id(732) : id(730 + i);
      if (requested && requested !== revisionId) return { status: 404, code: 'not_found', headers };
      const canonicalBytes = encoded(
        i === 0
          ? [paragraph('diary', 'Sato recorded a direct sailing at dawn.')]
          : [
              paragraph('edition', 'Rivera, revised edition, page 19.'),
              paragraph('map', 'The harbour map shows two routes.'),
              paragraph('dates', 'The winter timetable began in March.'),
              paragraph('tide', 'Tide records are incomplete.'),
              paragraph('colour', 'The ferry was painted green.'),
              paragraph('witness', 'One witness remembered a delay.'),
              paragraph(
                'pier',
                corrected
                  ? 'The extra stop was on the return trip only.'
                  : 'Rivera added an extra stop at the lighthouse.',
              ),
            ],
      );
      const digest = await crypto.subtle.digest(
        'SHA-256',
        Uint8Array.from(atob(canonicalBytes), (c) => c.charCodeAt(0)),
      );
      return {
        status: 200,
        headers,
        document: {
          notebookId,
          documentId,
          revisionId,
          publicationId: null,
          title: corrected ? renamed : original,
          language: 'en',
          licence: 'CC-BY-SA-4.0',
          references: [],
          subjectIds: [notebook.subjectId],
          canonicalBytes,
          sha256: Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join(''),
        },
      };
    },
  })),
];
