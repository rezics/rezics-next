import { fromPlainText, parseDocument, serializeDocument } from '@rezics/document';
import type { KnowledgeHistoryRevision } from '../../../knowledge/history';
import type { KnowledgePrivateOperations } from '../../../knowledge/private-page';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import { quotationSha256 } from '../../../knowledge/quotation-location';
import { knowledgeOtherRevisionId } from './knowledge-document-fixtures';

export type ParallelScenario = 'ParallelEdits' | 'ParallelRace' | 'ParallelLoss' | 'ParallelRetry';

export function parallelFixture(
  fixture: KnowledgePrivateOperations,
  original: KnowledgePrivateHead,
  scenario: ParallelScenario,
): KnowledgePrivateOperations {
  const first = {
    ...original,
    title: 'Saturday ferry rota',
    references: [],
    body: fromPlainText(
      'North pier: open at six.\nCall the harbour office.\nSouth pier: open at seven.\nCall the harbour office.\nReturn the keys.\nLock the gate.',
      'blocks',
    ),
  };
  const changed = structuredClone(first.body);
  changed.doc.content![1]!.content = [{ type: 'text', text: 'Radio the north supervisor.' }];
  changed.doc.content!.unshift(fromPlainText('Check the tide before opening.', 'blocks').doc.content![0]!);
  const second = { ...first, title: 'Weekend ferry rota', revisionId: knowledgeOtherRevisionId, body: changed };
  const saves: KnowledgePrivateHead[] = [first];
  let interrupted = false;
  let racing = scenario === 'ParallelRace';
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
      const session = await fixture.read(address, expected);
      const head = saves.at(-1)!;
      return session.state === 'ready' ? { ...session, head: { ...head, ...(await exact(head)) } } : session;
    },
    history: {
      read: async () => ({ state: 'denied', status: 403 }),
      compare: async (_, pair) => {
        if (scenario === 'ParallelLoss') return { state: 'not-found', status: 404 };
        if (scenario === 'ParallelRetry' && !interrupted) {
          interrupted = true;
          return { state: 'unavailable', status: 503 };
        }
        const left = saves.find((row) => row.revisionId === pair.leftRevisionId);
        const right = saves.find((row) => row.revisionId === pair.rightRevisionId);
        if (!left || !right) return { state: 'not-found', status: 404 };
        if (racing) {
          racing = false;
          saves.push({ ...second, revisionId: crypto.randomUUID(), title: 'Storm closure' });
        }
        return {
          state: 'ready',
          comparison: { documentId: first.documentId, left: await exact(left), right: await exact(right) },
        };
      },
    },
    revise: async ({ expectedHeadRevisionId, documentId, title, language, licence, references, body, subjectIds }) => {
      if (saves.length === 1) saves.push(second);
      if (expectedHeadRevisionId !== saves.at(-1)!.revisionId || documentId !== first.documentId)
        return { state: 'conflict', status: 412 };
      const revisionId = crypto.randomUUID();
      saves.push({ ...second, revisionId, title, language, licence, references, body, subjectIds });
      return { state: 'acknowledged', receipt: { documentId, revisionId } };
    },
  };
}
