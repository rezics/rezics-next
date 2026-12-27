import { parseDocument, serializeDocument } from '@rezics/document';
import { admitReferenceManifest, type KnowledgeReference } from '../../knowledge/reference-model';
import type { KnowledgeDocumentReceipt } from '../../knowledge/private-knowledge';
import type { FakeRoute } from '../fake-modules';
import { knowledgeCreateAccount, knowledgeCreateSubject } from './knowledge-create-entry';
import { storyAccountId } from './identities';

export const folderNotebook = '0192f3a0-6c1e-7b2a-9d4e-000000000281';
const title = 'Harbour field notes';
const subjectId = knowledgeCreateSubject.id;
const headers = { 'cache-control': 'private, no-store' };
const read = '/v1/accounts/' + knowledgeCreateAccount + '/knowledge/notebooks/' + folderNotebook;
type Saved = {
  receipt: KnowledgeDocumentReceipt;
  parentPlacementId: string | null;
  key: string;
  input: string;
  canonical: string;
  title: string;
  references: readonly KnowledgeReference[];
};
type Fixture = {
  saved: Saved[];
  structureRevisionId: string;
  scenario: 'lost' | 'shared' | 'normal';
};
// The private editor and its media selections require routed document and revision IDs.
const exampleId = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(300 + n).padStart(12, '0');
let active: Fixture | undefined;
export function prepareFolderExample(scenario: Fixture['scenario']) {
  const fixture = { saved: [], structureRevisionId: exampleId(0), scenario };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

const invalid = { status: 400, code: 'invalid_request' };
const denied = { status: 403, code: 'forbidden' };
function allowed(request: Request) {
  return (
    storyAccountId() === knowledgeCreateAccount &&
    request.headers.get('authorization') === 'Bearer recorded-story-token'
  );
}
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: read,
    story: ({ request }) => {
      if (!active) return;
      return allowed(request)
        ? { status: 200, headers, notebookId: folderNotebook, subjectId, title, metadataRevisionId: folderNotebook }
        : denied;
    },
  },
  {
    method: 'GET',
    path: read + '/outline',
    story: ({ request }) => {
      if (!active) return;
      if (!allowed(request)) return denied;
      const query = new URL(request.url).searchParams;
      const parentPlacementId = query.get('parentPlacementId');
      const offset = Number(query.get('cursor'));
      const rows = active.saved.filter((row) => row.parentPlacementId === parentPlacementId);
      return {
        status: 200,
        headers,
        notebookId: folderNotebook,
        structureRevisionId: active.structureRevisionId,
        parentPlacementId,
        placements: rows.slice(offset, offset + 20).map(({ receipt, title }, i) => ({
          title,
          parentPlacementId,
          documentId: receipt.documentId,
          placementId: receipt.placementId,
          position: String(offset + i + 1),
        })),
        next: rows.length > offset + 20 ? String(offset + 20) : null,
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/knowledge/notebooks/' + folderNotebook + '/documents',
    story: async ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      if (!allowed(request)) return denied;
      const key = request.headers.get('idempotency-key');
      const input = await request.text();
      if (!key || active !== fixture) return invalid;
      const replay = fixture.saved.find((row) => row.key === key);
      if (replay) return replay.input === input ? { status: 201, headers, ...replay.receipt } : invalid;
      const value = JSON.parse(input);
      if (
        value.requireUnshared !== true ||
        value.subjectIds[0] !== subjectId ||
        (value.parentPlacementId !== null &&
          !fixture.saved.some((row) => row.receipt.placementId === value.parentPlacementId))
      )
        return invalid;
      if (fixture.scenario === 'shared' || value.expectedStructureRevisionId !== fixture.structureRevisionId)
        return {
          status: 412,
          headers,
          code: 'precondition_failed',
          effect_status: 'not_applied',
          reason: 'notebook_shared',
        };
      const body = parseDocument(value.body);
      const references = admitReferenceManifest(body, value.references);
      if (
        !references ||
        !references.every(
          ({ target }) =>
            target?.kind === 'document' && fixture.saved.some((row) => row.receipt.documentId === target.documentId),
        )
      )
        return invalid;
      const base = 4 * fixture.saved.length;
      fixture.structureRevisionId = exampleId(base + 1);
      const receipt = {
        notebookId: folderNotebook,
        documentId: exampleId(base + 2),
        revisionId: exampleId(base + 3),
        structureRevisionId: fixture.structureRevisionId,
        placementId: exampleId(base + 4),
      };
      fixture.saved.push({
        receipt,
        title: value.title,
        key,
        input,
        parentPlacementId: value.parentPlacementId,
        canonical: serializeDocument(body),
        references,
      });
      if (fixture.scenario === 'lost' && fixture.saved.length === 2)
        return { status: 503, headers, code: 'service_unavailable' };
      return { status: 201, headers, ...receipt };
    },
  },
  {
    method: 'GET',
    path: new RegExp('^' + read + '/documents/([a-f0-9-]+)(/lifecycle)?$'),
    story: async ({ request, match }) => {
      if (!active) return;
      if (!allowed(request)) return denied;
      const row = active.saved.find((item) => item.receipt.documentId === match?.[1]);
      if (!row) return { status: 404, code: 'not_found' };
      const { notebookId, documentId, revisionId, placementId } = row.receipt;
      const { structureRevisionId } = active;
      if (match?.[2])
        return {
          status: 200,
          headers,
          notebookId,
          documentId,
          structureRevisionId,
          generation: '1',
          state: 'active',
          restoreUntil: null,
          restoreProgress: null,
        };
      const bytes = new TextEncoder().encode(row.canonical);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return {
        status: 200,
        headers,
        document: {
          documentId,
          notebookId,
          revisionId,
          title: row.title,
          publicationId: null,
          language: null,
          licence: 'LicenseRef-rezics-terms',
          references: row.references,
          provenance: null,
          subjectIds: [subjectId],
          canonicalBytes: btoa(binary),
          sha256: [...digest].map((b) => b.toString(16).padStart(2, '0')).join(''),
          placement: { placementId, structureRevisionId, notebookSubjectId: subjectId, notebookTitle: title },
        },
      };
    },
  },
];
