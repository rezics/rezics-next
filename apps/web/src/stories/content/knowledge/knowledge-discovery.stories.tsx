import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  KnowledgeDiscoveryCaller,
  KnowledgeDiscoveryPanel,
  type KnowledgeDiscoveryPanelProps,
} from '../../../knowledge/discovery-panel';
import { knowledgeDiscoveryExactHref, type KnowledgeDiscoveryDocument } from '../../../knowledge/discovery';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  knowledgeDocumentId,
  knowledgeLicence,
  knowledgeLongTitle,
  knowledgePublicationId,
  knowledgeRevisionId,
  knowledgeSourceSha256,
  knowledgeSubjectId,
  knowledgeTitle,
  knowledgeViewports,
} from './knowledge-document-fixtures';

const visitHref = () => `/${getLocale()}/subjects/${knowledgeSubjectId}/selected-public-knowledge`;
const secondDocumentId = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const secondRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000022';

function published(overrides: Partial<KnowledgeDiscoveryDocument> = {}): KnowledgeDiscoveryDocument {
  return {
    subjectId: knowledgeSubjectId,
    documentId: knowledgeDocumentId,
    publicationId: knowledgePublicationId,
    revisionId: knowledgeRevisionId,
    publishedAt: '2026-10-30T12:00:00.000Z',
    title: knowledgeTitle,
    language: 'en',
    licence: knowledgeLicence,
    sha256: knowledgeSourceSha256,
    ...overrides,
  };
}

const illustrative = 'Illustrative Knowledge discovery states for phone and desktop using constructed data.';

function DiscoveryExample(props: Omit<KnowledgeDiscoveryPanelProps, 'locale' | 'returnTo'>) {
  return (
    <main className="mx-auto min-w-0 max-w-3xl p-4">
      <KnowledgeDiscoveryPanel {...props} locale={getLocale()} returnTo={visitHref()} />
    </main>
  );
}

const meta = {
  title: 'Content/Knowledge/Discovery',
  id: 'pages-knowledge-discovery',
  component: DiscoveryExample,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: { description: { story: illustrative } },
  },
  args: {
    onPage: () => undefined,
    onAdvance: () => undefined,
    onRestart: () => undefined,
    snapshot: {
      state: 'ready' as const,
      cursor: null,
      busy: false,
      page: {
        documents: [
          published({ title: knowledgeLongTitle }),
          published({
            documentId: secondDocumentId,
            revisionId: secondRevisionId,
            publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000023',
            language: null,
          }),
        ],
        next: 'opaque+/=frontier',
      },
    },
  },
} satisfies Meta<typeof DiscoveryExample>;
export default meta;
type Story = StoryObj<typeof meta>;

async function tabTo(element: HTMLElement) {
  for (let step = 0; step < 40 && document.activeElement !== element; step += 1) await userEvent.tab();
  await expect(element).toHaveFocus();
}

export const Populated: Story = {
  name: 'Populated (illustrative)',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: m.knowledge_discovery_heading() })).toBeVisible();
    const first = canvas.getByRole('link', { name: knowledgeLongTitle });
    await expect(first).toHaveAttribute('href', knowledgeDiscoveryExactHref(getLocale(), published(), visitHref()));
    await expect(canvas.getByRole('link', { name: knowledgeTitle })).toBeVisible();
    await expect(canvas.queryByText(/author|anonymous|notebook/i)).toBeNull();
    await expect(canvas.queryByText(knowledgeLicence)).toBeNull();
    await tabTo(canvas.getByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }));
  },
};

export const SameTitle: Story = {
  name: 'Same title, two languages and simultaneous publications (illustrative)',
  args: {
    snapshot: {
      state: 'ready',
      cursor: null,
      busy: false,
      page: {
        documents: [
          published(),
          published({
            documentId: secondDocumentId,
            revisionId: secondRevisionId,
            publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000023',
          }),
          published({
            documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000031',
            revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000032',
            publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000033',
            language: 'fr',
          }),
        ],
        next: null,
      },
    },
  },
};

export const Preparing: Story = {
  name: 'Preparing (illustrative)',
  args: {
    snapshot: { state: 'preparing', cursor: 'opaque-prep', frontier: 'opaque+/=next', busy: false },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(m.knowledge_discovery_preparing());
    await tabTo(canvas.getByRole('button', { name: m.search_collection_check_stop() }));
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const Sparse: Story = {
  name: 'Sparse (illustrative)',
  args: {
    snapshot: {
      state: 'ready',
      cursor: 'opaque-sparse',
      positions: [{}, { cursor: 'opaque-sparse', page: 2 }],
      busy: false,
      page: { documents: [], next: 'opaque+/=more' },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(m.knowledge_discovery_sparse());
    await tabTo(canvas.getByRole('button', { name: m.search_collection_check_stop() }));
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const PreparedPage: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <main className="mx-auto min-w-0 max-w-3xl p-4">
      <KnowledgeDiscoveryCaller
        binding={{ subjectId: knowledgeSubjectId, locale: getLocale(), visitHref: visitHref(), sessionRevision: 1 }}
        returnTo={visitHref()}
        current={() => true}
        read={async ({ cursor }) => {
          if (cursor === null) return { state: 'ready', page: { documents: [published()], next: 'page-two' } };
          if (cursor === 'page-two') return { state: 'ready', page: { documents: [], next: 'native-sparse' } };
          if (cursor === 'native-sparse') return { state: 'preparing', next: 'native-prepared' };
          if (cursor !== 'native-prepared') return { state: 'restart', status: 409 };
          return {
            state: 'ready',
            page: {
              documents: [
                published({ title: knowledgeLongTitle, documentId: secondDocumentId, revisionId: secondRevisionId }),
              ],
              next: null,
            },
          };
        }}
      />
    </main>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const next = await canvas.findByRole('button', {
      name: (name) => name.includes(m.library_window_number({ page: 2 })),
    });
    await tabTo(next);
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: knowledgeLongTitle })).toBeVisible();
    await expect(canvasElement.querySelector('[aria-current="page"]')).toHaveTextContent('2');
    await expect(canvasElement.querySelector('[data-slot="subject-knowledge"]')).toHaveFocus();
  },
};

export const Empty: Story = {
  name: 'Empty (illustrative)',
  args: {
    snapshot: { state: 'ready', cursor: null, busy: false, page: { documents: [], next: null } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(m.knowledge_discovery_empty());
    await expect(canvas.queryByRole('navigation')).toBeNull();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const Unavailable: Story = {
  name: 'Unavailable (illustrative)',
  args: {
    snapshot: { state: 'unavailable', status: 503, cursor: 'opaque-failed', busy: false },
    onRetry: () => undefined,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.knowledge_discovery_unavailable());
    await tabTo(canvas.getByRole('button', { name: m.knowledge_discovery_retry() }));
  },
};
