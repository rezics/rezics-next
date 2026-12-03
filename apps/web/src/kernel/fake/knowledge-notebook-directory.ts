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
let active: { failOutline: boolean } | undefined;

export function prepareNotebookDirectory() {
  const fixture = { failOutline: true };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

function readRefusal(request: Request) {
  if (
    storyAccountId() !== knowledgeCreateAccount ||
    request.headers.get('authorization') !== 'Bearer recorded-story-token'
  )
    return { status: 403, code: 'forbidden', headers: privateHeaders };
  const query = new URL(request.url).searchParams;
  if (query.size !== 1 || query.get('limit') !== '20')
    return { status: 400, code: 'invalid_request', headers: privateHeaders };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: directoryPath,
    story: ({ request }) => {
      if (!active) return;
      return readRefusal(request) ?? { status: 200, notebooks: [notebook], next: null, headers: privateHeaders };
    },
  },
  {
    method: 'GET',
    path: `${directoryPath}/${notebook.notebookId}/outline`,
    story: ({ request }) => {
      if (!active) return;
      const refusal = readRefusal(request);
      if (refusal) return refusal;
      if (active.failOutline) {
        active.failOutline = false;
        return { status: 503, code: 'service_unavailable', headers: privateHeaders };
      }
      return {
        status: 200,
        notebookId: notebook.notebookId,
        parentPlacementId: null,
        structureRevisionId: notebook.structureRevisionId,
        placements: [placement],
        next: null,
        headers: privateHeaders,
      };
    },
  },
];
