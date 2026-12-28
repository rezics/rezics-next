import { fromPlainText, parseDocument, serializeDocument } from '@rezics/document';
import type { KnowledgeHistoryRevision, KnowledgeHistoryRow } from '../../../knowledge/history';
import type { KnowledgePrivateOperations } from '../../../knowledge/private-page';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import { quotationSha256 } from '../../../knowledge/quotation-location';
import { writeReference } from '../../../knowledge/reference-model';
import { knowledgeOtherRevisionId, knowledgeSubjectId, knowledgePublicationId } from './knowledge-document-fixtures';

export type RecoveryScenario =
  | 'ParagraphRecovery'
  | 'ChangedHead'
  | 'InterruptedRecovery'
  | 'DraftFile'
  | 'LaterDraft'
  | 'DraftRace'
  | 'MarkedWriting'
  | 'MarkedLater'
  | 'MarkedDrift'
  | 'MarkedRace';

export function paragraphFixture(
  fixture: KnowledgePrivateOperations,
  original: KnowledgePrivateHead,
  scenario: RecoveryScenario,
): KnowledgePrivateOperations {
  const first = {
    ...original,
    title: 'Ferry instructions for both piers',
    publicationId: knowledgePublicationId,
    ...writeReference(
      {
        body: fromPlainText(
          'North pier\nWait for the second bell.\nSouth pier\nWait for the second bell.\nCheck the tide table.',
          'blocks',
        ),
        references: [],
      },
      { id: 'tides', role: 'about', target: { kind: 'subject', subjectId: knowledgeSubjectId } },
      'Harbour tide table',
    ),
  };
  const revised = structuredClone(first.body);
  const blocks = revised.doc.content!;
  blocks[1]!.content = [{ type: 'text', text: 'Wait for the green flag.' }];
  blocks[3]!.content = [{ type: 'text', text: 'Wait for the first bell.' }];
  blocks.splice(2, 0, fromPlainText('Use the new ramp at high tide.').doc.content![0]!);
  const rescue = scenario === 'DraftFile' || scenario === 'LaterDraft' || scenario === 'DraftRace';
  const marked = scenario.startsWith('Marked');
  if (marked) {
    blocks[0] = {
      type: 'heading',
      attrs: { level: 2 },
      content: [
        { type: 'text', text: 'North pier · ' },
        { type: 'text', text: 'Gate 4', marks: [{ type: 'code' }] },
      ],
    };
    blocks[5]!.content = [
      { type: 'text', text: 'Signal watch.', marks: [{ type: 'bold' }] },
      { type: 'text', text: ' Check the ' },
      { type: 'text', text: 'signal', marks: [{ type: 'italic' }] },
      { type: 'text', text: ' twice. Wait for the signal. Wait for the signal.' },
    ];
    blocks.push(
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Route map', marks: [{ type: 'link', attrs: { href: 'https://example.org/route' } }] },
          { type: 'text', text: ' at the kiosk.' },
        ],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Key in drawer.', marks: [{ type: 'spoiler' }] },
          { type: 'text', text: ' Ask the keeper.' },
        ],
      },
      {
        type: 'blockquote',
        content: [
          { type: 'paragraph', attrs: { id: 'nested' }, content: [{ type: 'text', text: 'Past sailing times.' }] },
        ],
      },
    );
  }
  if (rescue || marked) {
    for (const [i, block] of blocks.entries()) blocks[i] = { ...block, attrs: { ...block.attrs, id: 'ferry-' + i } };
  }
  const second = { ...first, revisionId: knowledgeOtherRevisionId, body: parseDocument(revised) };
  const saves: KnowledgePrivateHead[] = [second, first];
  const later = structuredClone(second);
  later.revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000321';
  later.body.doc.content![1]!.content = [{ type: 'text', text: 'Wait for the blue flag.' }];
  if (marked) {
    const runs = later.body.doc.content![5]!.content!;
    if (scenario === 'MarkedDrift') runs[2]!.marks = [{ type: 'bold' }];
    else runs[3]!.text = ' twice. Wait for the signal. Wait for the horn.';
  } else later.body.doc.content![5]!.content = [{ type: 'text', text: 'Read the updated tide table.' }];
  if (scenario === 'LaterDraft' || scenario === 'MarkedLater' || scenario === 'MarkedDrift') saves.unshift(later);
  const older = 'previous page';
  let reads = 0;
  async function exact(head: KnowledgePrivateHead): Promise<KnowledgeHistoryRevision> {
    const source = serializeDocument(head.body);
    return {
      ...head,
      body: parseDocument(JSON.parse(source)),
      references: head.references ?? [],
      provenance: null,
      source,
      sha256: await quotationSha256(source),
    };
  }
  return {
    ...fixture,
    read: async (address, expected) => {
      if (++reads === 2) {
        if (scenario === 'InterruptedRecovery' || scenario === 'LaterDraft')
          return { state: 'unavailable', status: 503 };
        if (scenario === 'ChangedHead')
          saves.unshift({ ...second, revisionId: crypto.randomUUID(), title: 'Ferry instructions after the storm' });
      }
      if ((scenario === 'DraftRace' || scenario === 'MarkedRace') && reads === 3) saves.unshift(later);
      const session = await fixture.read(address, expected);
      const head = saves[0]!;
      const { body, sha256 } = await exact(head);
      return session.state === 'ready' ? { ...session, head: { ...head, body, sha256 } } : session;
    },
    history: {
      read: async (_address, cursor) => {
        const page = cursor === older ? [first] : saves.slice(0, -1);
        const revisions = await Promise.all(
          page.map(async (head): Promise<KnowledgeHistoryRow> => ({
            revisionId: head.revisionId,
            title: head.title,
            language: head.language,
            licence: head.licence,
            savedBy: head === second ? 'collaborator' : 'owner',
            sha256: (await exact(head)).sha256,
            createdAt:
              head === first
                ? '2026-11-01T10:00:00Z'
                : head === second
                  ? '2026-11-02T10:00:00Z'
                  : '2026-11-03T10:00:00Z',
          })),
        );
        return {
          state: 'ready',
          page: { documentId: first.documentId, revisions, next: cursor === older ? null : older },
        };
      },
      compare: async (_address, pair) => {
        const left = saves.find((item) => item.revisionId === pair.leftRevisionId);
        const right = saves.find((item) => item.revisionId === pair.rightRevisionId);
        if (!left || !right) return { state: 'not-found', status: 404 };
        return {
          state: 'ready',
          comparison: { documentId: first.documentId, left: await exact(left), right: await exact(right) },
        };
      },
    },
    revise: async ({ expectedHeadRevisionId, documentId, title, language, licence, references, body, subjectIds }) => {
      if (scenario === 'DraftFile') return { state: 'uncertain' };
      if (expectedHeadRevisionId !== saves[0]?.revisionId || documentId !== first.documentId)
        return { state: 'conflict', status: 412 };
      const revisionId = crypto.randomUUID();
      saves.unshift({ ...second, revisionId, title, language, licence, references, body, subjectIds });
      return { state: 'acknowledged', receipt: { documentId, revisionId } };
    },
  };
}
