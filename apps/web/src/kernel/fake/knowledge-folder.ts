import { manualDigest } from '../../knowledge/manual-file';
import { fromPlainText, normalizeDocument, parseDocument, serializeDocument, withDocumentIds } from '@rezics/document';
import {
  admitCommandReferences,
  writeReference,
  type KnowledgeReference,
  type ReferenceDraft,
} from '../../knowledge/reference-model';
import type { KnowledgeDocumentReceipt } from '../../knowledge/private-knowledge';
import type { FakeRoute } from '../fake-modules';
import { knowledgeCreateAccount, knowledgeCreateSubject } from './knowledge-create-entry';
import { storyAccountId } from './identities';

export const folderNotebook = '0192f3a0-6c1e-7b2a-9d4e-000000000281';
const title = 'Harbour field notes';
const subjectId = knowledgeCreateSubject.id;
const headers = { 'cache-control': 'private, no-store' };
const read = '/v1/accounts/' + knowledgeCreateAccount + '/knowledge/notebooks/' + folderNotebook;
type Version = {
  receipt: KnowledgeDocumentReceipt;
  canonical: string;
  title: string;
  references: readonly KnowledgeReference[];
};
type Saved = Version & {
  earlier?: Version;
  parentPlacementId: string | null;
  key: string;
  input: string;
};
type Fixture = {
  saved: Saved[];
  structureRevisionId: string;
  scenario:
    | 'lost'
    | 'shared'
    | 'normal'
    | 'namesakes'
    | 'changes'
    | 'edited-again'
    | 'shared-after-check'
    | 'export'
    | 'formatted-export'
    | 'removed'
    | 'granted'
    | 'revised'
    | 'partial'
    | 'second-edit'
    | 'shared-return';
  reviewed?: Map<string, number>;
  exports: number;
  changed?: boolean;
  shared?: boolean;
};
// The private editor and its media selections require routed document and revision IDs.
const exampleId = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(300 + n).padStart(12, '0');
let active: Fixture | undefined;
export function prepareFolderExample(scenario: Fixture['scenario']) {
  const fixture: Fixture = { saved: [], structureRevisionId: exampleId(0), scenario, exports: 0 };
  if (scenario === 'namesakes') {
    fixture.saved = Array.from({ length: 128 }, (_, index) => ({
      title: 'Index',
      receipt: {
        notebookId: folderNotebook,
        placementId: exampleId(1000 + index),
        revisionId: exampleId(2000 + index),
        documentId: exampleId(3000 + index),
        structureRevisionId: fixture.structureRevisionId,
      },
      parentPlacementId: null,
      key: 'round-' + index,
      input: '',
      canonical: serializeDocument(fromPlainText('Earlier harbour survey ' + (index + 1), 'blocks')),
      references: [],
    }));
  }
  if (['export', 'formatted-export', 'removed', 'granted', 'revised', 'partial'].includes(scenario)) {
    const names = ['North / Quay', 'Index', 'Index', 'South: 夜', 'Index', 'Crew ledger'];
    const parents = [null, 0, 0, null, 3, null];
    const notes = [
      'The flood tide starts after noon.',
      'Lanterns go out at dawn.',
      'The pier is closed.',
      'Turn back at the bell.',
      '雪 on the rails.',
      'This page stays behind.',
    ];
    if (scenario === 'formatted-export') names[0] = 'Field log';
    fixture.saved = names.map((title, i) => {
      const body = structuredClone(fromPlainText(notes[i]!, 'blocks'));
      if (scenario === 'formatted-export' && i === 0) {
        const line = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
        const crossing = () => ({
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Crossing' }],
        });
        body.doc = withDocumentIds({
          type: 'doc',
          content: [
            crossing(),
            {
              type: 'bulletList',
              content: [
                {
                  type: 'listItem',
                  content: [
                    line('Day'),
                    {
                      type: 'taskList',
                      content: [
                        { type: 'taskItem', attrs: { checked: true }, content: [line('Read the gauge')] },
                        { type: 'taskItem', attrs: { checked: false }, content: [line('Send the reading')] },
                      ],
                    },
                  ],
                },
              ],
            },
            line('- [x] Example only'),
            crossing(),
            {
              type: 'orderedList',
              attrs: { start: 3 },
              content: ['At the ferry', 'On the pier'].map((text) => ({ type: 'listItem', content: [line(text)] })),
            },
            {
              type: 'codeBlock',
              attrs: { language: 'mermaid' },
              content: [{ type: 'text', text: 'sample()\n```\n[example](Index.md)\n- [x] sample' }],
            },
            { type: 'blockquote', content: [line('Wind from the west.')] },
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: '---', marks: [{ type: 'bold' }] },
                { type: 'text', text: ' [[Index]] <i> [plain](Index.md)' },
              ],
            },
          ],
        });
      }
      let draft: ReferenceDraft = { body, references: [] };
      if (i === 0) {
        body.doc.content!.at(-1)!.content!.push({
          type: 'text',
          text: 'Concealed coordinates',
          marks: [{ type: 'spoiler' }],
        });
        if (scenario === 'formatted-export') draft = { body: normalizeDocument(body), references: [] };
        for (const target of scenario === 'formatted-export' ? [1] : [1, 2, 4, 5])
          draft = writeReference(
            draft,
            { id: 'ref-' + target, role: 'cites', target: { kind: 'document', documentId: exampleId(10 + target) } },
            ['', 'First index', 'Second index', '', 'Southern entry', 'Ledger reference'][target]!,
          );
      }
      const parent = parents[i];
      return {
        title,
        receipt: {
          notebookId: folderNotebook,
          placementId: exampleId(30 + i),
          revisionId: exampleId(20 + i),
          structureRevisionId: fixture.structureRevisionId,
          documentId: exampleId(10 + i),
        },
        parentPlacementId: parent == null ? null : exampleId(30 + parent),
        key: 'seed-' + i,
        input: '',
        canonical: serializeDocument(draft.body),
        references: draft.references,
      };
    });
  }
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
    path: new RegExp('^' + read + '/documents/([a-f0-9-]+)/export$'),
    story: async ({ request, match }) => {
      if (!active) return;
      if (!allowed(request)) return denied;
      const row = active.saved.find((item) => item.receipt.documentId === match?.[1]);
      if (!row || new URL(request.url).searchParams.get('revisionId') !== row.receipt.revisionId)
        return { status: 404, code: 'not_found' };
      const { documentId, revisionId } = row.receipt;
      const snapshot = JSON.parse(row.canonical);
      const payload = {
        version: 'knowledge-document-export-v1',
        representation: 'authoring',
        selection: { representation: 'authoring', documentId, revisionId, sha256: manualDigest(snapshot) },
        title: row.title,
        language: null,
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [subjectId],
        snapshot,
        references: row.references,
        provenance: null,
      };
      active.exports++;
      if (active.scenario === 'partial' && active.exports === 2) return { status: 503, code: 'service_unavailable' };
      if (active.scenario === 'revised') row.receipt = { ...row.receipt, revisionId: exampleId(1000 + active.exports) };
      if (active.scenario === 'removed') active.saved = active.saved.filter((item) => item !== row);
      if (active.scenario === 'export') await new Promise((resolve) => setTimeout(resolve, 250));
      return { status: 200, headers, ...payload, sha256: manualDigest(payload) };
    },
  },
  {
    method: 'GET',
    path: read,
    story: ({ request }) => {
      if (!active) return;
      return allowed(request)
        ? {
            status: 200,
            headers,
            notebookId: folderNotebook,
            subjectId,
            title,
            metadataRevisionId: folderNotebook,
            unshared:
              active.scenario !== 'shared' &&
              !active.shared &&
              !(active.scenario === 'shared-return' && active.reviewed?.size) &&
              !(active.scenario === 'granted' && active.exports > 0),
          }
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
      // A second visit after a flat import encounters an edit, a move and a trashed page.
      if (
        ['changes', 'edited-again', 'shared-after-check'].includes(active.scenario) &&
        !active.changed &&
        active.saved.length >= 4
      ) {
        active.changed = true;
        const [first, edited, moved] = active.saved;
        edited!.earlier = { ...edited! };
        edited!.title += ' (revised)';
        edited!.canonical = serializeDocument(fromPlainText('My correction: the north pier is closed.', 'blocks'));
        edited!.references = [];
        edited!.receipt = { ...edited!.receipt, revisionId: exampleId(1001) };
        moved!.parentPlacementId = first!.receipt.placementId;
        active.structureRevisionId = exampleId(1002);
      }
      const rows = active.saved.filter(
        (row, i) => row.parentPlacementId === parentPlacementId && !(active?.changed && i === 3),
      );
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
      const references = admitCommandReferences(body, value.references);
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
      const requested = new URL(request.url).searchParams.get('revisionId');
      if (
        !match?.[2] &&
        !requested &&
        (row.earlier || active.scenario === 'second-edit' || active.scenario === 'shared-return')
      ) {
        active.reviewed ??= new Map();
        const reads = active.reviewed.get(row.receipt.documentId) ?? 0;
        if (active.scenario === 'shared-after-check' && reads === 2) active.shared = true;
        if (
          reads === 2 &&
          (active.scenario === 'edited-again' || (active.scenario === 'second-edit' && row.title === 'Index'))
        ) {
          row.receipt = { ...row.receipt, revisionId: exampleId(2010 + active.saved.indexOf(row)) };
          row.canonical = serializeDocument(fromPlainText('Another writer changed this page.', 'blocks'));
          row.references = [];
        }
        active.reviewed.set(row.receipt.documentId, reads + 1);
      }
      const version = requested && row.earlier?.receipt.revisionId === requested ? row.earlier : row;
      const { notebookId, documentId, revisionId, placementId } = version.receipt;
      if (requested && requested !== revisionId) return { status: 404, code: 'not_found' };
      const { structureRevisionId } = active;
      const trashed = active.changed && row === active.saved[3];
      if (trashed && !match?.[2]) return { status: 404, code: 'not_found' };
      if (match?.[2])
        return {
          status: 200,
          headers,
          notebookId,
          documentId,
          structureRevisionId,
          generation: '1',
          state: trashed ? 'trashed' : 'active',
          restoreUntil: trashed ? '2030-01-01T00:00:00.000Z' : null,
          restoreProgress: null,
        };
      const bytes = new TextEncoder().encode(version.canonical);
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
          title: version.title,
          publicationId: null,
          language: null,
          licence: 'LicenseRef-rezics-terms',
          references: version.references,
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
