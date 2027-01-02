import { EXTENSION_FORMAT, extensionDigest, type Extension } from '@rezics/definitions/extension';
import { subjectReactionKinds } from '../../../../features/pages/reaction-page-admission';
import type { FakeRoute } from '../../fake-modules';
import fixture from '../../../recorded/library-collection.json';
import { eventCollectionId, languageIndex, labels } from './catalogue';
import { contextId, mathematicsExample, problem } from './mathematics';
import { candidates } from './page';

const extension: Extension = {
  format: EXTENSION_FORMAT,
  context: contextId,
  terms: {
    [problem.property]: {
      labels: labels(problem.propertyLabel),
      description: labels(['The mathematical problem this event addressed.', '本次事件所研究的数学问题。']),
      domain: ['schema:Event'],
      targets: ['skos:Concept'],
      multivalued: true,
      relation: { group: 'association' },
    },
  },
};
const definitions = () => ({ status: 200, context: contextId, head: 1, digest: extensionDigest(extension), extension });
type Reaction = (typeof subjectReactionKinds)[number];
let visit: Map<string, Reaction> | undefined;
export const eventCurator = fixture.collection.curatorAccountId;
function collection(request: Request) {
  const fermat = mathematicsExample.timelines[1]!;
  const locale = request.headers.get('accept-language') ?? 'en';
  return {
    ...fixture.collection,
    id: eventCollectionId,
    title: fermat.title[languageIndex(locale)],
    description: null,
    memberCount: fermat.entries.length,
  };
}

const ids = new Set(candidates.map((row) => row.id));

/** Restrict name suggestions to standalone Search and the owner editing these fixtures. */
export function prepareEventPickers() {
  const active = (visit = new Map<string, Reaction>());
  return () => {
    if (visit === active) visit = undefined;
  };
}

type Query = { text: string; limit?: number; cursor?: string; filter?: { type?: { in?: string[] } } };

function matches({ text, filter, limit, cursor }: Query) {
  const needle = text.normalize('NFKC').trim().toLocaleLowerCase();
  const allowed = filter?.type?.in;
  if (filter && !Array.isArray(allowed)) return;
  const filtered = candidates.filter(
    (row) =>
      (!allowed || allowed.includes(row.type)) &&
      Object.values(row.labels).some((label) => label.normalize('NFKC').toLocaleLowerCase().includes(needle)),
  );
  const offset = cursor ? filtered.findIndex((row) => row.id === cursor) + 1 : 0;
  if (cursor && !offset) return;
  const subjects = filtered.slice(offset, offset + (limit ?? 8));
  return {
    subjects,
    as_of: '2026-12-01T00:00:00Z',
    next: offset + subjects.length < filtered.length ? (subjects.at(-1)?.id ?? null) : null,
  };
}

export const pickerRoutes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/accounts/' + eventCurator + '/knowledge/notebooks',
    story: ({ request }) => {
      if (!visit || !request.headers.has('authorization')) return;
      const query = new URL(request.url).searchParams;
      if (!ids.has(query.get('subjectId') ?? '') || query.has('cursor')) return;
      return {
        status: 200,
        notebooks: [],
        ...(query.get('view') === 'documents' && { documents: [] }),
        next: null,
        headers: { 'cache-control': 'private, no-store' },
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      if (!visit || !request.headers.has('authorization')) return;
      const params = new URL(request.url).searchParams;
      if (params.get('curatorAccountId') !== eventCurator || params.has('cursor')) return;
      return { status: 200, collections: [collection(request)], next: null };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections/' + eventCollectionId,
    story: ({ request }) => (visit ? { status: 200, collection: collection(request) } : undefined),
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/reactions$/,
    story: ({ match }) => {
      const id = match?.[1];
      if (!visit || !id || !ids.has(id)) return;
      const kind = visit.get(id);
      return { status: 200, counts: kind ? [{ kind, count: 1 }] : [], watermark: null };
    },
  },
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/subjects\/([^/]+)\/reaction$/,
    story: async ({ request, match }) => {
      const id = match?.[1];
      const reactions = visit;
      if (!reactions || !id || !ids.has(id)) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      if (method === 'GET') return { status: 200, kind: reactions.get(id) ?? null };
      if (method === 'DELETE') reactions.delete(id);
      else {
        const { kind } = (await request.json()) as { kind?: Reaction };
        if (!kind || !subjectReactionKinds.includes(kind)) return { status: 400, code: 'invalid_reaction' };
        reactions.set(id, kind);
      }
      return { status: 204 };
    },
  })),
  { method: 'GET', path: '/v1/contexts/' + contextId + '/definitions', story: definitions, fixture: definitions },
  {
    method: 'GET',
    path: '/v1/subjects:suggest',
    story: ({ request }) => {
      if (!visit) return;
      const params = new URL(request.url).searchParams;
      const text = params.get('q')?.trim();
      if (!text) return;
      const filter = params.get('filter');
      const result = matches({
        text,
        limit: Number(params.get('limit')) || 8,
        ...(filter && { filter: JSON.parse(filter) }),
      });
      if (result) return { status: 200, subjects: result.subjects, as_of: result.as_of };
    },
  },
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      if (!visit) return;
      const body = await request.clone().json();
      if (body?.representation || typeof body?.text !== 'string' || body?.descriptions !== true) return;
      const page = matches(body);
      if (page) return { status: 200, ...page };
    },
  },
];
