import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { useMemo } from 'react';
import {
  KnowledgeNotebookTrashPanel,
  type KnowledgeNotebookTrashOperations,
} from '../../../knowledge/notebook-trash-panel';
import { admitKnowledgeNotebookTrash } from '../../../knowledge/notebook-trash-read';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { knowledgeViewports } from './knowledge-document-fixtures';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const earlier = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const later = '0192f3a0-6c1e-7b2a-9d4e-000000000022';
const title = 'Notes on the two translations of the final chapter';

/** Illustrates a private page received as one deadline passes. No restore command is supplied. */
function NotebookTrash() {
  const locale = getLocale();
  const router = useMemo(() => {
    let retry = false;
    const operations: KnowledgeNotebookTrashOperations = {
      current: () => true,
      subscribeRetirement: () => () => {},
      async read({ q, cursor }) {
        if (q && !cursor) return admitKnowledgeNotebookTrash(200, { documents: [], next: 'older' });
        if (cursor && !retry) {
          retry = true;
          return admitKnowledgeNotebookTrash(503, null, cursor);
        }
        const now = Date.now();
        const row = (documentId: string, until: number) => ({
          documentId,
          title,
          trashedAt: new Date(until - 30 * 86_400_000).toISOString(),
          restoreUntil: new Date(until).toISOString(),
        });
        if (!cursor) {
          return admitKnowledgeNotebookTrash(200, {
            documents: [
              {
                ...row('0192f3a0-6c1e-7b2a-9d4e-000000000023', now + 14 * 86_400_000),
                title: 'Field notes on the illustrated edition and the archive of correspondence with the publisher',
              },
            ],
            next: 'older',
          });
        }
        const documents = [row(earlier, now - 1), row(later, now + 86_400_000)];
        return admitKnowledgeNotebookTrash(
          200,
          { documents: documents.filter((item) => item.title.toLowerCase().includes(q.toLowerCase())), next: null },
          cursor,
        );
      },
    };
    const root = createRootRoute({
      component: () => (
        <main className="mx-auto min-w-0 max-w-3xl px-4 py-6">
          <KnowledgeNotebookTrashPanel
            binding="sample"
            notebookId={notebookId}
            locale={locale}
            operations={operations}
          />
        </main>
      ),
    });
    const notebook = createRoute({ getParentRoute: () => root, path: '/knowledge/notebooks/$notebookId' });
    return createRouter({
      routeTree: root.addChildren([notebook]),
      history: createMemoryHistory({ initialEntries: [`/knowledge/notebooks/${notebookId}`] }),
    });
  }, [locale]);
  return <RouterProvider router={router} />;
}

const meta = {
  title: 'Content/Knowledge/Notebook Trash',
  component: NotebookTrash,
  parameters: { layout: 'fullscreen', viewport: { options: knowledgeViewports }, visitor: 'Signed In' },
} satisfies Meta<typeof NotebookTrash>;
export default meta;

export const ExactDocumentAfterRetry: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const options = { locale: getLocale() };
    await userEvent.click(await view.findByRole('button', { name: m.knowledge_notebook_trash_heading({}, options) }));
    await view.findByRole('list');
    await userEvent.type(view.getByRole('searchbox'), 'translations{Enter}');
    await waitFor(() =>
      expect(
        view.getByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 }, options)) }),
      ).toHaveFocus(),
    );
    await userEvent.keyboard('{Enter}');
    const retry = await view.findByRole('button', { name: m.knowledge_navigation_retry({}, options) });
    await expect(retry).toHaveFocus();
    await expect(retry).toHaveAccessibleDescription(m.knowledge_navigation_unavailable({}, options));
    await userEvent.keyboard('{Enter}');
    const links = await view.findAllByRole('link', { name: title });
    await expect(links).toHaveLength(2);
    await expect(links[0]).toHaveAccessibleDescription(new RegExp(m.knowledge_lifecycle_expired({}, options)));
    await expect(links[1]).not.toHaveAccessibleDescription(new RegExp(m.knowledge_lifecycle_expired({}, options)));
    await expect(links[0]).toHaveAttribute('href', `/knowledge/notebooks/${notebookId}/documents/${earlier}`);
    await expect(links[1]).toHaveAttribute('href', `/knowledge/notebooks/${notebookId}/documents/${later}`);
    await expect(links[1]).toHaveFocus();
    await expect(view.getByText(m.knowledge_lifecycle_expired({}, options))).toBeVisible();
    await expect(view.queryByRole('button', { name: m.knowledge_lifecycle_restore({}, options) })).toBeNull();
    const list = view.getByRole('list');
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);
  },
};
