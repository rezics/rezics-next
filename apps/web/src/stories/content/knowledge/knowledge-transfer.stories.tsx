import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo } from 'react';
import { fromPlainText } from '@rezics/document';
import { KnowledgeRestorePanel } from '../../../knowledge/restore-panel';
import type { KnowledgeRestoreOperations } from '../../../knowledge/restore-visit';
import { KnowledgeTransferEntry } from '../../../knowledge/transfer-panel';
import type { KnowledgeTransferOperations } from '../../../knowledge/transfer-visit';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { knowledgeReadyDocument, knowledgeViewports } from './knowledge-document-fixtures';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const notebook = {
  notebookId: id(10),
  subjectId: id(4),
  title: 'Character studies · Reading and source notes',
  structureRevisionId: id(20),
  createdAt: '2026-11-10T00:00:00Z',
};
const receipt = {
  notebookId: id(10),
  documentId: id(11),
  revisionId: id(12),
  placementId: id(13),
  structureRevisionId: id(14),
};
type Scenario = 'PublicExport' | 'OwnExport' | 'CopyReview' | 'Copied' | 'StructureChanged' | 'Unavailable';
function TransferExample({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const operations = useMemo<KnowledgeTransferOperations>(() => {
    let revision = id(20);
    return {
      current: () => true,
      subscribeRetirement: () => () => {},
      export: async () =>
        scenario === 'Unavailable'
          ? { state: 'unavailable' }
          : { state: 'ready', bytes: 'Illustrative native-envelope placeholder; this story does not download a file.' },
      prepare: async () =>
        scenario === 'Unavailable'
          ? { state: 'unavailable' }
          : {
              state: 'ready',
              viewer: id(99),
              csrfToken: 'illustrative',
              credential: 'illustrative-original-credential',
            },
      navigate: async (request) => ({
        state: 'ready',
        page:
          request.kind === 'owned'
            ? {
                kind: 'owned',
                notebooks:
                  scenario === 'OwnExport'
                    ? [
                        {
                          ...notebook,
                          notebookId: id(30),
                          structureRevisionId: id(31),
                          createdAt: '2025-08-12T00:00:00Z',
                        },
                        notebook,
                      ]
                    : [notebook],
                next: null,
              }
            : {
                kind: 'outline',
                notebookId: request.notebookId,
                structureRevisionId: request.notebookId === id(30) ? id(31) : revision,
                parentPlacementId: request.parentPlacementId,
                placements: [],
                next: null,
              },
      }),
      copy: async (intent) => {
        if (scenario === 'StructureChanged' && intent.expectedStructureRevisionId !== id(21)) {
          revision = id(21);
          return { state: 'conflict' };
        }
        return { state: 'acknowledged', receipt: { ...receipt, notebookId: intent.notebookId } };
      },
      readback: async (acknowledged) => ({
        state: 'ready',
        head: {
          ...knowledgeReadyDocument,
          accountId: id(99),
          notebookId: acknowledged.notebookId,
          documentId: id(11),
          revisionId: id(12),
          publicationId: null,
          subjectIds: [id(4)],
        },
        provenance: {
          representation: 'public',
          documentId: id(1),
          revisionId: id(2),
          publicationId: id(3),
          sha256: knowledgeReadyDocument.sha256,
          sourceSha256: knowledgeReadyDocument.sourceSha256,
        },
      }),
    };
  }, [scenario]);
  const source =
    scenario === 'OwnExport'
      ? {
          representation: 'authoring' as const,
          accountId: id(99),
          notebookId: id(10),
          documentId: id(1),
          revisionId: id(2),
        }
      : { representation: 'public' as const, documentId: id(1), revisionId: id(2) };
  return (
    <main className="mx-auto min-w-0 max-w-3xl px-4 py-8 text-foreground sm:px-8">
      <KnowledgeTransferEntry
        key={`${scenario}:${locale}`}
        source={source}
        title="How a character changes across a scene: exact selected source"
        locale={locale}
        operations={operations}
        canCopy={scenario !== 'PublicExport'}
        saver={() => ({ save() {}, dispose() {} })}
      />
    </main>
  );
}
const meta = {
  title: 'Content/Knowledge/Transfer',
  component: TransferExample,
  args: { scenario: 'PublicExport' },
  argTypes: { scenario: { control: false } },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Illustrative transfer states, not native recordings. Review phone390 and desktop1280 in both themes and all eight locales. Export saver is illustrative; no file is written.',
      },
    },
  },
} satisfies Meta<typeof TransferExample>;
export default meta;
type Story = StoryObj<typeof meta>;
async function review(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_transfer_copy() }));
  await userEvent.click(await canvas.findByRole('button', { name: notebook.title }));
  await canvas.findByRole('button', { name: m.knowledge_transfer_confirm() });
  return canvas;
}
export const PublicExport: Story = {
  args: { scenario: 'PublicExport' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_transfer_export() }));
    await expect(await canvas.findByRole('button', { name: m.knowledge_transfer_save_again() })).toBeVisible();
  },
};
export const OwnExport: Story = {
  args: { scenario: 'OwnExport' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_transfer_export() }));
    await canvas.findByRole('button', { name: m.knowledge_transfer_save_again() });
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_transfer_copy() }));
    const created = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(notebook.createdAt),
    );
    await userEvent.click(
      await canvas.findByRole('button', { name: (name) => name.includes(notebook.title) && name.includes(created) }),
    );
    await canvas.findByRole('button', { name: m.knowledge_transfer_confirm() });
    await userEvent.click(canvas.getByText(m.knowledge_workspace_notebook_details()));
    await expect(canvas.getByText(shortenIdentifier(notebook.notebookId))).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_transfer_cancel() }));
    await expect(await canvas.findByRole('button', { name: m.knowledge_transfer_save_again() })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.knowledge_transfer_confirm() })).toBeNull();
  },
};
export const CopyReview: Story = {
  args: { scenario: 'CopyReview' },
  play: async ({ canvasElement }) => {
    const canvas = await review(canvasElement);
    const button = canvas.getByRole('button', { name: m.knowledge_transfer_confirm() });
    button.focus();
    await expect(button).toHaveFocus();
  },
};
export const Copied: Story = {
  args: { scenario: 'Copied' },
  play: async ({ canvasElement }) => {
    const canvas = await review(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_transfer_confirm() }));
    await expect(await canvas.findByRole('link', { name: m.knowledge_transfer_open() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/documents/${id(11)}`),
    );
  },
};
export const ChooseDestination: Story = {
  args: { scenario: 'StructureChanged' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose the private notebook. The first confirmation races an outline change. Check the updated destination and confirm to create just one copy.',
      },
    },
  },
};
export const StructureChanged: Story = {
  args: { scenario: 'StructureChanged' },
  play: async ({ canvasElement }) => {
    const canvas = await review(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_transfer_confirm() }));
    await expect(await canvas.findByText(m.knowledge_transfer_revised())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.knowledge_transfer_open() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.knowledge_transfer_confirm() })).toBeVisible();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'Unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_transfer_export() }));
    await expect(await canvas.findByText(m.knowledge_unavailable())).toBeVisible();
  },
};

const restoreTitle = 'Notes from the ferry crossing';

function RestoreExample() {
  const operations = useMemo<KnowledgeRestoreOperations>(() => {
    let attempts = 0;
    return {
      current: () => true,
      subscribeRetirement: () => () => {},
      preview: async () => ({
        state: 'ready',
        preview: {
          kind: 'document',
          title: restoreTitle,
          language: 'en',
          licence: 'CC-BY-SA-4.0',
          snapshot: fromPlainText('The last ferry leaves at dusk.', 'blocks'),
          structureRevisionId: notebook.structureRevisionId,
          sha256: 'a'.repeat(64),
          referenceCount: 0,
        },
      }),
      prepare: async () => ({ state: 'ready', viewer: id(99), csrfToken: 'illustrative', credential: 'illustrative' }),
      restore: async () =>
        ++attempts === 1
          ? { state: 'uncertain' }
          : { state: 'acknowledged', receipt: { kind: 'document', value: receipt } },
    };
  }, []);
  return (
    <main className="mx-auto min-w-0 max-w-3xl px-4 py-8 text-foreground sm:px-8">
      <h1 className="mb-4 text-xl font-semibold">{notebook.title}</h1>
      <KnowledgeRestorePanel
        address={{ kind: 'document', notebookId: notebook.notebookId }}
        locale={getLocale()}
        operations={operations}
        canRestore
        canResume={false}
      />
    </main>
  );
}

export const RestoreAfterInterruption: Story = {
  render: () => <RestoreExample />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByText(m.knowledge_restore_document()));
    const file = new File(['{}'], 'export.json', { type: 'application/json' });
    await userEvent.upload(canvas.getByLabelText(m.knowledge_restore_choose_document()), file);
    await expect(await canvas.findByText(restoreTitle)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_restore_confirm_document() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_restore_uncertain());
    await expect(canvas.getByText(restoreTitle)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_restore_retry() }));
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.knowledge_restore_done());
    await expect(canvas.getByText(restoreTitle)).toBeVisible();
  },
};
