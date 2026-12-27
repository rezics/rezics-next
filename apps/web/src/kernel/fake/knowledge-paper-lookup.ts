import type { FakeRoute } from '../fake-modules';
import { knowledgeSubjectId as subjectId } from '../../stories/content/knowledge/knowledge-document-fixtures';
import { correctedPaper, encoded, paragraph, publishedDocument } from './knowledge-public-document';

const headers = { 'cache-control': 'private, no-store' };
const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-000000000' + n;
const common = { subjectId, language: 'en', licence: 'CC-BY-SA-4.0' };
const documents = Array.from({ length: 20 }, (_, i) => ({
  ...common,
  documentId: id(600 + i),
  revisionId: id(700 + i),
  publicationId: id(800 + i),
  sha256: (100 + i).toString(16).padStart(64, '0'),
  publishedAt: new Date(Date.UTC(2026, 11, 18 - i)).toISOString(),
  title: i ? 'Monitoring station ' + i + ' · Summer field notes' : 'Do restored wetlands reduce summer flooding?',
}));
const next = 'older-papers';
let visit: { interrupt: boolean } | undefined;

export function preparePaperLookup(interrupt: boolean) {
  const active = { interrupt };
  visit = active;
  return () => {
    if (visit === active) visit = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/knowledge/documents/' + id(599),
    story: () => (visit ? { status: 404, code: 'not_found', headers } : undefined),
  },
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      if (!visit || new URL(request.url).searchParams.get('ids') !== subjectId) return;
      const label = { language: 'en', value: 'Wetland restoration' };
      const summary = { id: subjectId, types: ['wd:Q11862829'], label, cover: null };
      return { status: 200, previews: [{ original: subjectId, summary, artwork: [] }], headers };
    },
  },
  {
    method: 'GET',
    path: '/v1/subjects/' + subjectId + '/knowledgeDocuments',
    story: ({ request }) => {
      if (!visit) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (!cursor) return { status: 200, state: 'ready', documents, next, headers };
      if (cursor !== next) return { status: 409, code: 'search_restart_required', headers };
      const study = {
        ...common,
        ...correctedPaper,
        title: 'Do restored wetlands reduce summer flooding?',
        publishedAt: '2026-11-14T12:00:00.000Z',
      };
      return { status: 200, state: 'ready', documents: [study], next: null, headers };
    },
  },
  ...documents.map(({ sha256, ...row }, i): FakeRoute => ({
    method: 'GET',
    path: '/v1/knowledge/documents/' + row.documentId,
    story: async ({ request }) => {
      if (!visit) return;
      const revision = new URL(request.url).searchParams.get('revisionId');
      if (request.headers.has('authorization') || (revision && revision !== row.revisionId))
        return { status: 404, code: 'not_found', headers };
      if (visit.interrupt) {
        visit.interrupt = false;
        return { status: 503, code: 'unavailable', headers };
      }
      const text = i
        ? 'Station ' + i + ' used a replacement gauge from June.'
        : 'The coastal survey measured flood duration at six sites. It did not measure peak flow.';
      const document = await publishedDocument({
        ...row,
        sourceSha256: sha256,
        canonicalBytes: encoded([paragraph('scope', text)]),
      });
      return { status: 200, ...document, headers };
    },
  })),
];
