import { parseDocument, serializeDocument } from '@rezics/document';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';
import { storyAccountId } from './identities';
import { isRecord } from './languages';

export const knowledgeCreateAccount = '0192f3a0-6c1e-7b2a-9d4e-000000000181';
export const knowledgeCreateSubject = storySubjects[2];
export const knowledgeCreateAdmission = [
  'knowledge_notebook.create',
  'knowledge_document.create',
  'knowledge_document.private_read',
  'knowledge_document.lifecycle',
];

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000182';
const initialStructure = '0192f3a0-6c1e-7b2a-9d4e-000000000183';
const documentId = '0192f3a0-6c1e-7b2a-9d4e-000000000184';
const placementId = '0192f3a0-6c1e-7b2a-9d4e-000000000185';
const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000186';
const createdStructure = '0192f3a0-6c1e-7b2a-9d4e-000000000187';
const notebookPath = '/v1/knowledge/notebooks';
const documentPath = `${notebookPath}/${notebookId}/documents`;
const exactHeadPath = `/v1/accounts/${knowledgeCreateAccount}/knowledge/notebooks/${notebookId}/documents/${documentId}`;

type Fixture = {
  admitted: boolean;
  calls: ('create-notebook' | 'create-document' | 'read-exact-head' | 'read-lifecycle')[];
  notebook?: { key: string; title: string };
  document?: {
    key: string;
    title: string;
    language: string | null;
    licence: string;
    canonical: string;
  };
};
let active: Fixture | undefined;

export function prepareKnowledgeCreateFixture(admitted: boolean) {
  const fixture: Fixture = { admitted, calls: [] };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

export function knowledgeCreateCalls() {
  return active?.calls;
}

const denied = { status: 403, code: 'forbidden' };
const invalid = { status: 400, code: 'invalid_request' };
const conflict = { status: 409, code: 'idempotency_conflict' };
const notFound = { status: 404, code: 'not_found' };
const privateHeaders = { 'cache-control': 'private, no-store' };

function currentWriter(request: Request) {
  return (
    storyAccountId() === knowledgeCreateAccount &&
    request.headers.get('authorization') === 'Bearer recorded-story-token'
  );
}

async function requestBody(request: Request) {
  const value: unknown = await request.json().catch(() => null);
  return isRecord(value) ? value : null;
}

function idempotencyKey(request: Request) {
  const value = request.headers.get('idempotency-key');
  return value && /^"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"$/.test(value) ? value : null;
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: notebookPath,
    story: async ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      if (!currentWriter(request)) return denied;
      fixture.calls.push('create-notebook');
      if (!fixture.admitted) return denied;

      const key = idempotencyKey(request);
      const body = await requestBody(request);
      if (active !== fixture || !currentWriter(request)) return denied;
      if (
        !key ||
        !body ||
        body.subjectId !== knowledgeCreateSubject.id ||
        typeof body.title !== 'string' ||
        !body.title.trim()
      )
        return invalid;
      if (fixture.notebook && (fixture.notebook.key !== key || fixture.notebook.title !== body.title)) return conflict;
      fixture.notebook = { key, title: body.title };
      return { status: 201, notebookId, structureRevisionId: initialStructure, headers: privateHeaders };
    },
  },
  {
    method: 'POST',
    path: documentPath,
    story: async ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      if (!currentWriter(request)) return denied;
      fixture.calls.push('create-document');
      if (!fixture.admitted) return denied;

      const key = idempotencyKey(request);
      const body = await requestBody(request);
      if (active !== fixture || !currentWriter(request)) return denied;
      if (!fixture.notebook) return notFound;
      if (
        !key ||
        key === fixture.notebook.key ||
        !body ||
        body.expectedStructureRevisionId !== initialStructure ||
        body.parentPlacementId !== null ||
        !Array.isArray(body.subjectIds) ||
        body.subjectIds.length !== 1 ||
        body.subjectIds[0] !== knowledgeCreateSubject.id ||
        typeof body.title !== 'string' ||
        !body.title.trim() ||
        !(typeof body.language === 'string' || body.language === null) ||
        typeof body.licence !== 'string' ||
        !Array.isArray(body.references) ||
        body.references.length !== 0
      )
        return invalid;

      let canonical: string;
      try {
        canonical = serializeDocument(parseDocument(body.body));
      } catch {
        return invalid;
      }
      const next = { key, title: body.title, language: body.language, licence: body.licence, canonical };
      if (fixture.document && JSON.stringify(fixture.document) !== JSON.stringify(next)) return conflict;
      fixture.document = next;
      return {
        status: 201,
        notebookId,
        documentId,
        placementId,
        revisionId,
        structureRevisionId: createdStructure,
        headers: privateHeaders,
      };
    },
  },
  {
    method: 'GET',
    path: exactHeadPath,
    story: async ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      if (!currentWriter(request)) return denied;
      fixture.calls.push('read-exact-head');
      if (!fixture.admitted) return denied;
      const { document, notebook } = fixture;
      if (!document || !notebook) return notFound;

      const bytes = new TextEncoder().encode(document.canonical);
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if (active !== fixture || !currentWriter(request)) return denied;
      return {
        status: 200,
        headers: privateHeaders,
        document: {
          documentId,
          notebookId,
          revisionId,
          publicationId: null,
          title: document.title,
          language: document.language,
          licence: document.licence,
          references: [],
          provenance: null,
          subjectIds: [knowledgeCreateSubject.id],
          canonicalBytes: btoa(binary),
          sha256: Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join(''),
          placement: {
            placementId,
            structureRevisionId: createdStructure,
            notebookSubjectId: knowledgeCreateSubject.id,
            notebookTitle: notebook.title,
          },
        },
      };
    },
  },
  {
    method: 'GET',
    path: `${exactHeadPath}/lifecycle`,
    story: ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      if (!currentWriter(request)) return denied;
      fixture.calls.push('read-lifecycle');
      if (!fixture.admitted) return denied;
      if (!fixture.document) return notFound;
      return {
        status: 200,
        headers: privateHeaders,
        documentId,
        notebookId,
        structureRevisionId: createdStructure,
        generation: '1',
        state: 'active',
        restoreUntil: null,
        restoreProgress: null,
      };
    },
  },
];
