import { documentText, fromPlainText, parseDocument, serializeDocument } from '@rezics/document';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';
import { storyAccountId } from './identities';
import { knowledgeCreateAccount } from './knowledge-create-entry';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(8100 + n).padStart(12, '0');
const root = '/v1/accounts/' + knowledgeCreateAccount + '/knowledge/notebooks';
const headers = { 'cache-control': 'private, no-store' };
const refused = { status: 403, code: 'forbidden', headers };
const closed = { status: 409, code: 'conflict', headers };
const notebooks = ['Port archive', 'Night watch', 'Night watch', 'Museum'].map((title, i) => ({
  title,
  notebookId: id(i),
  structureRevisionId: id(10 + i),
  subjectId: storySubjects[i === 3 ? 1 : 0]!.id,
  createdAt: '2026-09-12T08:00:00Z',
}));
function prepare(scenario: 'regular' | 'retry' | 'denied' | 'changed' | 'slow') {
  const documents = [
    'Old landing. The east gate stays closed.',
    'Winter rounds. Give the brass key to the night porter.',
    'Summer rounds. Give the brass key to the crossing supervisor.',
    'Museum store. Keep the brass key in the display cabinet.',
  ].map((line, i) => ({
    documentId: id(20 + i),
    revisionId: id(30 + i),
    title: 'Shift report',
    body: fromPlainText('Pier handover\n' + line + '\nReturn the log to the office.', 'blocks'),
  }));
  return { scenario, documents };
}
let visit: ReturnType<typeof prepare> | undefined;
export function directoryExample(scenario: Parameters<typeof prepare>[0]) {
  const active = prepare(scenario);
  visit = active;
  return () => {
    if (visit === active) visit = undefined;
  };
}

function allowed(request: Request) {
  return storyAccountId() === knowledgeCreateAccount && request.headers.has('authorization');
}

export const routes: FakeRoute[] = [
  {
    path: root,
    method: 'GET',
    story: ({ request }) => {
      if (!visit) return;
      if (!allowed(request)) return refused;
      const query = new URL(request.url).searchParams;
      const cursor = query.get('cursor');
      const subject = query.get('subjectId');
      const page = cursor === 'museum' ? notebooks.slice(3) : cursor ? [] : notebooks.slice(0, 3);
      return {
        status: 200,
        headers,
        notebooks: page.filter((book) => !subject || book.subjectId === subject),
        next: cursor === 'museum' ? null : cursor ? 'museum' : 'empty',
      };
    },
  },
  ...notebooks.flatMap(({ notebookId, structureRevisionId, subjectId, title: notebookTitle }, i): FakeRoute[] => {
    const path = root + '/' + notebookId;
    return [
      {
        path: path + '/documents:search',
        method: 'POST',
        story: async ({ request }) => {
          const active = visit;
          if (!active) return;
          if (!allowed(request)) return refused;
          const { q, cursor } = (await request.json()) as { q: string; cursor?: string };
          const ready = { status: 200, headers, notebookId, structureRevisionId };
          // The archive has many pages without a match. The following notebooks each have one.
          if (i === 0) {
            if (active.scenario === 'slow') await new Promise((resolve) => setTimeout(resolve, 570));
            const at = Number(cursor ?? 0);
            return { ...ready, items: [], examined: 64, next: at < 9 ? String(at + 1) : null };
          }
          if (i === 2) {
            if (active.scenario === 'denied') return refused;
            if (active.scenario === 'retry') {
              active.scenario = 'regular';
              return { status: 503, headers, code: 'service_unavailable' };
            }
          }
          const { documentId, revisionId, title, body } = active.documents[i]!;
          const line = documentText(body)
            .split('\n')
            .find((line) => line.toLowerCase().includes(q.toLowerCase()));
          const start = line?.toLowerCase().indexOf(q.toLowerCase()) ?? 0;
          const items = line
            ? [
                {
                  documentId,
                  revisionId,
                  title,
                  before: line.slice(Math.max(0, start - 48), start),
                  text: line.slice(start, start + q.length),
                  after: line.slice(start + q.length, start + q.length + 60),
                },
              ]
            : [];
          return { ...ready, items, examined: 1, next: null };
        },
      },
      {
        path: path + '/documents/' + id(20 + i) + '/lifecycle',
        method: 'GET',
        story: ({ request }) => {
          if (!visit) return;
          if (!allowed(request)) return refused;
          return {
            status: 200,
            headers,
            documentId: id(20 + i),
            notebookId,
            structureRevisionId,
            generation: '1',
            state: 'active',
            restoreUntil: null,
            restoreProgress: null,
          };
        },
      },
      {
        path: path + '/documents/' + id(20 + i),
        method: 'GET',
        story: async ({ request }) => {
          const active = visit;
          if (!active) return;
          if (!allowed(request)) return refused;
          const record = active.documents[i]!;
          if (i === 2 && active.scenario === 'changed') {
            active.scenario = 'regular';
            record.revisionId = id(50);
            record.body = fromPlainText('Leave the brass key at reception instead.', 'blocks');
          }
          const { body, ...document } = record;
          const bytes = new TextEncoder().encode(serializeDocument(body));
          const hash = await crypto.subtle.digest('SHA-256', bytes);
          return {
            status: 200,
            headers,
            document: {
              ...document,
              notebookId,
              publicationId: null,
              language: 'en',
              licence: 'CC-BY-SA-4.0',
              references: [],
              placement: { placementId: id(70 + i), structureRevisionId, notebookSubjectId: subjectId, notebookTitle },
              subjectIds: [subjectId],
              canonicalBytes: btoa(String.fromCharCode(...bytes)),
              sha256: Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join(''),
            },
          };
        },
      },
      {
        path: '/v1/knowledge/documents/' + id(20 + i) + '/revisions:revise',
        method: 'POST',
        story: async ({ request }) => {
          const active = visit;
          if (!active) return;
          if (!allowed(request)) return refused;
          const record = active.documents[i]!;
          const input = (await request.json()) as { expectedHeadRevisionId: string; title: string; body: unknown };
          if (input.expectedHeadRevisionId !== record.revisionId) return closed;
          record.body = parseDocument(input.body);
          record.title = input.title;
          record.revisionId = crypto.randomUUID();
          return { status: 200, headers, documentId: record.documentId, revisionId: record.revisionId };
        },
      },
    ];
  }),
];
