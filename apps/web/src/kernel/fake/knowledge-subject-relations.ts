import type { KnowledgeDiscoveryDocument } from '../../knowledge/discovery';
import type { FakeRoute } from '../fake-modules';
import recordedSubject from '../recorded/subject.json';
import { encoded, paragraph, publishedDocument } from './knowledge-public-document';

const headers = { 'cache-control': 'private, no-store' };
export const guestAnalysis = {
  subjectId: recordedSubject.subject.id,
  documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000931',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000932',
  publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000933',
  title: 'Why one rose matters more than a garden',
  language: 'en',
  licence: 'CC-BY-SA-4.0',
  publishedAt: '2026-11-14T12:00:00.000Z',
  sha256: 'e'.repeat(64),
} satisfies KnowledgeDiscoveryDocument;
let visit: symbol | undefined;

export function prepareGuestSubjectDiscovery() {
  const active = Symbol();
  visit = active;
  return () => {
    if (visit === active) visit = undefined;
  };
}

function firstPage(request: Request, documents: KnowledgeDiscoveryDocument[]) {
  const query = new URL(request.url).searchParams;
  if (query.size !== 1 || query.get('limit') !== '20') return;
  return { status: 200, state: 'ready', documents, next: null, headers };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/subjects/${recordedSubject.subject.id}/knowledgeDocuments`,
    story: ({ request }) => {
      if (visit && (request.headers.has('authorization') || request.headers.has('cookie'))) return;
      return firstPage(request, visit ? [guestAnalysis] : []);
    },
  },
  {
    method: 'GET',
    path: `/v1/knowledge/documents/${guestAnalysis.documentId}`,
    story: async ({ request }) => {
      if (!visit || request.headers.has('authorization') || request.headers.has('cookie')) return;
      const revision = new URL(request.url).searchParams.get('revisionId');
      if (revision && revision !== guestAnalysis.revisionId) return { status: 404, code: 'not_found', headers };
      const { sha256, ...selection } = guestAnalysis;
      const response = await publishedDocument({
        ...selection,
        subjectIds: [selection.subjectId],
        sourceSha256: sha256,
        canonicalBytes: encoded([
          paragraph(
            'garden',
            'The prince sees a garden of roses. None of them has needed him to fetch water or shelter it at night.',
          ),
        ]),
      });
      return { status: 200, ...response, headers };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/knowledgeDocuments$/,
    fixture: ({ request, match, fixtures }) => {
      if (fixtures.subjects.some((subject) => subject.id === match?.[1])) return firstPage(request, []);
    },
  },
];
