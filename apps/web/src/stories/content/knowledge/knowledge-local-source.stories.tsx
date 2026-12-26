import { expect, screen, userEvent, waitFor } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { knowledgeLiveHref } from '../../../knowledge/public-read';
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
  {
    documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000023',
    revisionId: knowledgeOtherRevisionId,
    text: 'Mara promises her sister she will be home before winter.',
  },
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
          notebookId,
          documentId: null,
          current: () => true,
          retire: () => undefined,
          read: async ({ parentPlacementId }) => ({
            state: 'ready',
            page: {
              notebookId,
              parentPlacementId,
              next: null,
              structureRevisionId: knowledgeRevisionId,
              placements: parentPlacementId
                ? []
                : sources.map(({ documentId }, i) => ({
                    documentId,
                    parentPlacementId,
                    title,
                    position: String(i),
                    placementId: `0192f3a0-6c1e-7b2a-9d4e-00000000004${i}`,
                  })),
            },
          }),
        }}
        inspect={async ({ target, notebookId: requested }) => {
          if (
            (requested !== notebookId && (requested !== null || target.kind !== 'document')) ||
            !('documentId' in target)
          )
            return { state: 'unavailable' };
          const source = sources.find((item) => item.documentId === target.documentId);
          if (!source) return { state: 'not-found' };
          return {
            state: 'ready',
            title,
            documentId: source.documentId,
            revisionId: source.revisionId,
            sha256: 'a'.repeat(64),
            body: fromPlainText(source.text, 'blocks'),
          };
        }}
      />
    </main>
  );
}

export default { title: 'Content/Knowledge/Local Source', component: SameTitle } satisfies Meta<typeof SameTitle>;
export const RepeatedTitles: StoryObj<typeof SameTitle> = {};

export const LiveNote: StoryObj<typeof SameTitle> = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_reference_add() }));
    await userEvent.click(canvas.getByRole('combobox', { name: m.knowledge_reference_kind() }));
    await userEvent.click(await screen.findByRole('option', { name: m.knowledge_reference_live() }));
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_reference_local() }));
    const choices = await canvas.findAllByRole('button', { name: new RegExp(m.knowledge_reference_inspect()) });
    await expect(choices).toHaveLength(2);
    await userEvent.click(choices[1]!);
    await expect(await canvas.findByText(sources[1]!.text)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_reference_liveConfirm() }));
    await expect(await canvas.findByText(sources[1]!.text)).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox', { name: m.knowledge_reference_label() }), 'Mara’s promise');
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_reference_apply() }));
    await expect(canvas.queryByText(sources[1]!.text)).toBeNull();
    await expect(canvas.queryByText(title)).toBeNull();
    await expect(await canvas.findByRole('link')).toHaveAttribute(
      'href',
      knowledgeLiveHref(getLocale(), sources[1]!.documentId),
    );
  },
};
