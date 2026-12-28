import { normalizeDocument } from '@rezics/document';
import { correctedPaper, paper, paragraph } from '../../../kernel/fake/knowledge-public-document';
import { referenceDefinition, type KnowledgeReference } from '../../../knowledge/reference-model';
import { knowledgeSubjectId } from './knowledge-document-fixtures';

// Independent source projections for an author review and two signed-out readings.
export function floodNote(saved: boolean) {
  const exact = (version: typeof paper, blockId: string) => ({
    kind: 'revision' as const,
    documentId: version.documentId,
    revisionId: version.revisionId,
    sha256: version.sha256,
    blockId,
  });
  const method = exact(paper, 'abstract');
  const references: KnowledgeReference[] = [
    { id: 'survey', sourceBlockId: 'scope', role: 'cites', target: method },
    { id: 'peak', sourceBlockId: 'claim', role: 'cites', target: exact(saved ? correctedPaper : paper, 'result') },
    { id: 'model', sourceBlockId: saved ? 'limitations' : 'scope', role: 'uses', target: method },
    { id: 'gauge', sourceBlockId: 'scope', role: saved ? 'explains' : 'about', target: exact(paper, 'station-7') },
    { id: 'archive', sourceBlockId: 'limitations', role: 'cites', target: saved ? null : method },
    { id: 'record', sourceBlockId: 'limitations', role: 'cites', target: null },
  ];
  // Insert ahead of the result. Its label stays identical while its marker moves from 2 to 3.
  if (saved)
    references.splice(1, 0, {
      id: 'summary',
      sourceBlockId: 'scope',
      role: 'about',
      target: { kind: 'document', documentId: paper.documentId },
    });
  else references.push({ id: 'pilot', sourceBlockId: 'limitations', role: 'cites', target: method });
  const body = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        paragraph('scope', 'The survey covers 42 stations and a single season.'),
        paragraph('claim', 'The authors report a reduction in peak flow.'),
        paragraph('limitations', 'Check the interval before drawing conclusions.'),
        ...references.map(({ id, target }) => ({
          type: 'extensionBlock',
          attrs: {
            id: 'marker-' + id,
            definition: referenceDefinition,
            version: '1',
            payload: { referenceId: id },
            fallback: target ? 'See study' : 'Unavailable reference',
          },
        })),
      ],
    },
  });
  return {
    body,
    references,
    title: 'How much did peak flow change?',
    subjectIds: [knowledgeSubjectId],
    subjectId: knowledgeSubjectId,
    language: 'en',
    licence: 'CC-BY-SA-4.0',
  };
}
