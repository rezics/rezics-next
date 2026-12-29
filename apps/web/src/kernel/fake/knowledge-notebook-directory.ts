import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { FakeRoute } from '../fake-modules';
import type { KnowledgeNotebookRow, KnowledgePlacementRow } from '../../knowledge/navigation-read';
import { storyAccountId } from './identities';
import { knowledgeCreateAccount, knowledgeCreateSubject } from './knowledge-create-entry';

export const notebookDirectoryExample = {
  notebook: {
    notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000010',
    subjectId: knowledgeCreateSubject.id,
    structureRevisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000030',
    title: 'Character studies and narrative structure',
    createdAt: '2026-11-10T10:00:00Z',
  } satisfies KnowledgeNotebookRow,
  placement: {
    placementId: '0192f3a0-6c1e-7b2a-9d4e-000000000020',
    documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
    parentPlacementId: null,
    position: '3',
    title: 'Inspiration: how a character changes through the story',
  } satisfies KnowledgePlacementRow,
};

const directoryPath = `/v1/accounts/${knowledgeCreateAccount}/knowledge/notebooks`;
const { notebook, placement } = notebookDirectoryExample;
const privateHeaders = { 'cache-control': 'private, no-store' };
const firstPage = [
  'The fox and the rose',
  'Illustrations and early sketches',
  'Questions for Friday’s reading group',
  'Comparing translations',
  'Maps of the journey',
].map((title, index) => ({
  ...notebook,
  title,
  notebookId: `0192f3a0-6c1e-7b2a-9d4e-00000000004${index}`,
}));
const laterPage = [
  notebook,
  { ...notebook, notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000011', title: 'Reading journal' },
  { ...notebook, notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000012', title: 'Reading journal' },
  {
    ...notebook,
    notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000013',
    title: 'Reading journal',
    createdAt: '2026-10-18T13:21:00Z',
  },
];
let active: { failOutline: boolean; shared: boolean; paged: boolean } | undefined;

export function prepareNotebookDirectory({ shared = false, paged = false } = {}) {
  const fixture = { failOutline: !shared && !paged, shared, paged };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

function readRefusal(request: Request, page = true, directory = false) {
  if (
    storyAccountId() !== knowledgeCreateAccount ||
    request.headers.get('authorization') !== 'Bearer recorded-story-token'
  )
    return { status: 403, code: 'forbidden', headers: privateHeaders };
  const query = new URL(request.url).searchParams;
  const allowed = directory && active?.paged ? ['limit', 'cursor', 'subjectId'] : ['limit'];
  if (
    page &&
    (query.get('limit') !== '20' ||
      Array.from(query.keys()).some((name) => !allowed.includes(name) || query.getAll(name).length !== 1))
  )
    return { status: 400, code: 'invalid_request', headers: privateHeaders };
}

function findNotebook(id?: string) {
  return active?.paged
    ? [...firstPage, ...laterPage].find((row) => row.notebookId === id)
    : notebook.notebookId === id
      ? notebook
      : undefined;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/subjects/${knowledgeCreateSubject.id}`,
    story: () => {
      if (active?.shared) return { status: 200, subject: { ...knowledgeCreateSubject, context: PAGE_GLOBAL_CONTEXT } };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^${directoryPath}/([^/]+)$`),
    story: ({ request, match }) => {
      if (!active?.shared && !active?.paged) return;
      const selected = findNotebook(match?.[1]);
      if (!selected) return;
      return (
        readRefusal(request, false) ?? {
          status: 200,
          headers: privateHeaders,
          ...selected,
          unshared: !active.shared,
          metadataRevisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000031',
        }
      );
    },
  },
  {
    method: 'POST',
    path: `/v1/knowledge/notebooks/${notebook.notebookId}/documents`,
    story: async ({ request }) => {
      if (!active?.shared) return;
      const refusal = readRefusal(request, false);
      if (refusal) return refusal;
      const input = (await request.json()) as { requireUnshared?: true };
      if (!input.requireUnshared) return { status: 400, code: 'invalid_request' };
      return {
        status: 412,
        code: 'precondition_failed',
        reason: 'notebook_shared',
        effect_status: 'not_applied',
        headers: privateHeaders,
      };
    },
  },
  {
    method: 'GET',
    path: directoryPath,
    story: ({ request }) => {
      if (!active) return;
      const refusal = readRefusal(request, true, true);
      if (refusal) return refusal;
      if (!active.paged) return { status: 200, notebooks: [notebook], next: null, headers: privateHeaders };
      const query = new URL(request.url).searchParams;
      const subject = query.get('subjectId');
      const cursor = query.get('cursor');
      if (subject && subject !== notebook.subjectId)
        return { status: 200, notebooks: [], next: null, headers: privateHeaders };
      const next = subject ? 'later-subject' : 'later';
      if (cursor && cursor !== next) return { status: 409, code: 'conflict', headers: privateHeaders };
      return {
        status: 200,
        notebooks: cursor ? laterPage : firstPage,
        next: cursor ? null : next,
        headers: privateHeaders,
      };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^${directoryPath}/([^/]+)/outline$`),
    story: ({ request, match }) => {
      if (!active) return;
      const selected = findNotebook(match?.[1]);
      if (!selected) return;
      const refusal = readRefusal(request);
      if (refusal) return refusal;
      if (active.failOutline) {
        active.failOutline = false;
        return { status: 503, code: 'service_unavailable', headers: privateHeaders };
      }
      return {
        status: 200,
        notebookId: selected.notebookId,
        parentPlacementId: null,
        structureRevisionId: selected.structureRevisionId,
        placements: selected === notebook ? [placement] : [],
        next: null,
        headers: privateHeaders,
      };
    },
  },
];
