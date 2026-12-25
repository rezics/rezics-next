import { useState } from 'react';
import { fromPlainText } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { KnowledgeReferenceAuthoring } from '../../../knowledge/reference-authoring';
import type { ReferenceDraft } from '../../../knowledge/reference-model';
import { getLocale } from '../../../paraglide/runtime.js';
import { knowledgeDocumentId, knowledgeRevisionId, knowledgeOtherRevisionId } from './knowledge-document-fixtures';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const sources = [
  { documentId: knowledgeDocumentId, revisionId: knowledgeRevisionId, text: 'Mara takes the last ferry after dark.' },
  { documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000023', revisionId: knowledgeOtherRevisionId, text: 'Mara promises her sister she will be home before winter.' },
];
const title = 'Notes on the crossing';

function SameTitle() {
  const [draft, setDraft] = useState<ReferenceDraft>(() => ({
    body: fromPlainText('The promise gives the crossing a deadline.', 'blocks'),
    references: [],
  }));
  return (
    <main className="mx-auto max-w-xl p-4">
      <KnowledgeReferenceAuthoring
        locale={getLocale()}
        draft={draft}
        onChange={setDraft}
        onEditingChange={() => undefined}
        disabled={false}
        localSource={{
          notebookId, documentId: null, current: () => true, retire: () => undefined,
          read: async ({ parentPlacementId }) => ({
            state: 'ready',
            page: {
              notebookId, parentPlacementId, next: null, structureRevisionId: knowledgeRevisionId,
              placements: parentPlacementId ? [] : sources.map(({ documentId }, i) => ({
                documentId, parentPlacementId, title, position: String(i),
                placementId: `0192f3a0-6c1e-7b2a-9d4e-00000000004${i}`,
              })),
            },
          }),
        }}
        inspect={async ({ target, notebookId: requested }) => {
          if (requested !== notebookId || !('documentId' in target)) return { state: 'unavailable' };
          const source = sources.find((item) => item.documentId === target.documentId);
          if (!source) return { state: 'not-found' };
          return {
            state: 'ready', title, documentId: source.documentId, revisionId: source.revisionId,
            sha256: 'a'.repeat(64), body: fromPlainText(source.text, 'blocks'),
          };
        }}
      />
    </main>
  );
}

export default { title: 'Content/Knowledge/Local Source', component: SameTitle } satisfies Meta<typeof SameTitle>;
export const RepeatedTitles: StoryObj<typeof SameTitle> = {};
