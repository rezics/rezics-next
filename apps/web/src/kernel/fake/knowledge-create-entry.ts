import { admitReferenceManifest, type KnowledgeReference, type ReferenceDraft } from '../../knowledge/reference-model';
import { fromPlainText, parseDocument, serializeDocument } from '@rezics/document';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';
import { storyAccountId } from './identities';
import { isRecord } from './languages';

export const knowledgeCreateAccount = '0192f3a0-6c1e-7b2a-9d4e-000000000181';
export const knowledgeCreateSubject = storySubjects[0];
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
  research?: boolean;
  admitted: boolean;
  loseFirstResponse: boolean;
  shareBeforeSave: boolean;
  revision?: {
    mode: RevisionMode;
    head: string;
    receipt?: { key: string; intent: string };
  };
  subjectId: string;
  calls: ('create-notebook' | 'create-document' | 'read-exact-head' | 'read-lifecycle')[];
  notebook?: { key: string; title: string };
  document?: {
    key: string;
    title: string;
    language: string | null;
    licence: string;
    canonical: string;
    requireUnshared: boolean;
    references: readonly KnowledgeReference[];
  };
};
let active: Fixture | undefined;

export function prepareKnowledgeCreateFixture(
  admitted: boolean,
  subjectId: string = knowledgeCreateSubject.id,
  loseFirstResponse = false,
  shareBeforeSave = false,
  revise?: RevisionMode,
) {
  const fixture: Fixture = { admitted, subjectId, calls: [], loseFirstResponse, shareBeforeSave };
  if (revise) fixture.revision = { mode: revise, head: revisionId };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

type RevisionMode = 'write' | 'grant' | 'shared' | 'lost' | 'changed' | 'revised';
export const savedMemoPath = `/knowledge/notebooks/${notebookId}/documents/${documentId}`;
export function prepareSavedMemoPage(
  mode: RevisionMode,
  initial?: ReferenceDraft & { title: string },
  research = false,
) {
  const visit: Fixture = {
    research,
    admitted: true,
    subjectId: knowledgeCreateSubject.id,
    loseFirstResponse: false,
    shareBeforeSave: false,
    calls: [],
    notebook: { key: 'monday', title: 'Reading journal' },
    document: {
      key: 'monday-note',
      title: initial?.title ?? 'Monday observations',
      language: 'en',
      licence: 'MIT',
      references: initial?.references ?? [],
      canonical: serializeDocument(
        initial?.body ??
          fromPlainText(
            'The pilot draws a box instead of a sheep.',
            'blocks',
            () => '0192f3a0-6c1e-7b2a-9d4e-000000000188',
          ),
      ),
      requireUnshared: true,
    },
    revision: { mode, head: revisionId },
  };
  active = visit;
  return () => {
    if (active === visit) active = undefined;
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

const owned = `/v1/accounts/${knowledgeCreateAccount}/knowledge/notebooks`;
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: owned,
    story: ({ request }) => {
      if (!active?.research || !active.notebook) return;
      if (!currentWriter(request)) return denied;
      return {
        status: 200,
        headers: privateHeaders,
        next: null,
        notebooks: [
          {
            notebookId,
            structureRevisionId: createdStructure,
            subjectId: active.subjectId,
            title: active.notebook.title,
            createdAt: '2026-11-01T12:00:00Z',
          },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: owned + '/' + notebookId + '/outline',
    story: ({ request }) => {
      if (!active?.research || !active.document) return;
      if (!currentWriter(request)) return denied;
      const query = new URL(request.url).searchParams;
      const parentPlacementId = query.get('parentPlacementId');
      const next = query.get('cursor') === 'last';
      const placements = parentPlacementId
        ? []
        : next
          ? [{ documentId, placementId, title: active.document.title, parentPlacementId, position: '21' }]
          : Array.from({ length: 20 }, (_, i) => ({
              documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000' + (400 + i),
              placementId: '0192f3a0-6c1e-7b2a-9d4e-000000000' + (500 + i),
              parentPlacementId,
              position: String(i + 1),
              title: 'Station survey ' + (i + 1),
            }));
      return {
        status: 200,
        headers: privateHeaders,
        notebookId,
        structureRevisionId: createdStructure,
        parentPlacementId,
        placements,
        next: next || parentPlacementId ? null : 'last',
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/accounts/${knowledgeCreateAccount}/knowledge/notebooks/${notebookId}`,
    story: ({ request }) => {
      if (!active?.notebook) return;
      if (!currentWriter(request) || !active.admitted) return denied;
      return {
        status: 200,
        headers: privateHeaders,
        notebookId,
        subjectId: active.subjectId,
        metadataRevisionId: initialStructure,
        title: active.notebook.title,
        unshared: active.revision?.mode !== 'shared',
      };
    },
  },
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
      if (!key || !body || body.subjectId !== fixture.subjectId || typeof body.title !== 'string' || !body.title.trim())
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
        body.subjectIds[0] !== fixture.subjectId ||
        typeof body.title !== 'string' ||
        !body.title.trim() ||
        !(typeof body.language === 'string' || body.language === null) ||
        typeof body.licence !== 'string' ||
        !Array.isArray(body.references)
      )
        return invalid;

      // A concurrent grant can arrive after a successful owner metadata read.
      if (fixture.shareBeforeSave) {
        if (body.requireUnshared !== true) return invalid;
        return {
          status: 412,
          code: 'precondition_failed',
          reason: 'notebook_shared',
          effect_status: 'not_applied',
          headers: privateHeaders,
        };
      }
      let canonical: string;
      let references: readonly KnowledgeReference[] | null;
      try {
        const snapshot = parseDocument(body.body);
        references = admitReferenceManifest(snapshot, body.references);
        if (!references) return invalid;
        canonical = serializeDocument(snapshot);
      } catch {
        return invalid;
      }
      const next = {
        key,
        title: body.title,
        language: body.language,
        licence: body.licence,
        canonical,
        references,
        requireUnshared: body.requireUnshared === true,
      };
      if (fixture.document && JSON.stringify(fixture.document) !== JSON.stringify(next)) return conflict;
      fixture.document = next;
      if (fixture.loseFirstResponse) {
        fixture.loseFirstResponse = false;
        return { status: 503, code: 'service_unavailable', headers: privateHeaders };
      }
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
    method: 'POST',
    path: `/v1/knowledge/documents/${documentId}/revisions:revise`,
    story: async ({ request }) => {
      const visit = active;
      if (!visit?.revision || !visit.document) return;
      const key = idempotencyKey(request);
      const body = await requestBody(request);
      if (visit !== active || !currentWriter(request)) return denied;
      const revision = visit.revision;
      const guard = body?.unsharedDestination;
      if (
        !key ||
        !body ||
        typeof body.title !== 'string' ||
        !isRecord(guard) ||
        guard.notebookId !== notebookId ||
        guard.placementId !== placementId ||
        guard.structureRevisionId !== createdStructure ||
        guard.metadataRevisionId !== initialStructure
      )
        return invalid;
      const intent = JSON.stringify(body);
      const receipt = () => ({ status: 200, headers: privateHeaders, documentId, revisionId: revision.head });
      if (revision.receipt?.key === key) return revision.receipt.intent === intent ? receipt() : conflict;
      if (revision.mode === 'grant') revision.mode = 'shared';
      if (revision.mode === 'shared')
        return {
          status: 412,
          code: 'precondition_failed',
          reason: 'notebook_shared',
          effect_status: 'not_applied',
          headers: privateHeaders,
        };
      if (revision.mode === 'changed') {
        revision.mode = 'write';
        revision.head = crypto.randomUUID();
        visit.document.title = 'Monday observations, corrected';
      }
      if (body.expectedHeadRevisionId !== revision.head)
        return { status: 412, code: 'precondition_failed', effect_status: 'not_applied', headers: privateHeaders };
      const snapshot = parseDocument(body.body);
      const references = admitReferenceManifest(snapshot, body.references);
      if (!references) return invalid;
      visit.document = { ...visit.document, title: body.title, canonical: serializeDocument(snapshot), references };
      revision.head = crypto.randomUUID();
      revision.receipt = { key, intent };
      if (revision.mode === 'lost') {
        revision.mode = 'shared';
        return { status: 503, code: 'service_unavailable', headers: privateHeaders };
      }
      return receipt();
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
      if (
        fixture.revision?.mode === 'revised' &&
        fixture.calls.filter((call) => call === 'read-exact-head').length === 2
      ) {
        fixture.revision.head = crypto.randomUUID();
        fixture.revision.mode = 'write';
      }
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
          revisionId: fixture.revision?.head ?? revisionId,
          publicationId: null,
          title: document.title,
          language: document.language,
          licence: document.licence,
          references: document.references,
          provenance: null,
          subjectIds: [fixture.subjectId],
          canonicalBytes: btoa(binary),
          sha256: Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join(''),
          placement: {
            placementId,
            structureRevisionId: createdStructure,
            notebookSubjectId: fixture.subjectId,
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
