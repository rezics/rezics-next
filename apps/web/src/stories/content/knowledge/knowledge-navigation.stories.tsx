import { pickText } from '@rezics/composition';
import { knowledgeCreateSubject } from '../../../kernel/fake/knowledge-create-entry';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { KnowledgeNavigationEntry, type KnowledgeNavigationOperations } from '../../../knowledge/navigation-page';
import {
  admitKnowledgeNavigationPage,
  type KnowledgeNavigationAddress,
  type KnowledgeNavigationResult,
} from '../../../knowledge/navigation-read';
import { knowledgeViewports } from './knowledge-document-fixtures';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const placementId = '0192f3a0-6c1e-7b2a-9d4e-000000000020';
const documentId = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const structureRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000030';
type Scenario =
  | 'linked'
  | 'owned'
  | 'outline'
  | 'sparse'
  | 'changed'
  | 'unavailable'
  | 'keyboard-retry'
  | 'filtered'
  | 'moved'
  | 'rejected';

/** Constructed signed-in examples, not native response recordings or admission evidence. */
function NavigationExample({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const router = useMemo(() => {
    const address: KnowledgeNavigationAddress =
      scenario === 'linked'
        ? { kind: 'owned', subjectId: knowledgeCreateSubject.id, view: 'documents' }
        : scenario === 'owned'
          ? { kind: 'owned' }
          : { kind: 'outline', notebookId, parentPlacementId: null };
    let continuationAttempts = 0;
    let moved = false;
    const operations: KnowledgeNavigationOperations = {
      canOpenLinkedPages: true,
      read: async (request): Promise<KnowledgeNavigationResult> => {
        if (scenario === 'changed') return { state: 'changed' };
        if (scenario === 'unavailable') return { state: 'unavailable' };
        if (request.kind === 'owned' && request.view === 'documents') {
          const documents = [
            { title: 'The letter that changes the ending', notebookTitle: 'Character studies' },
            { title: 'The letter that changes the ending', notebookTitle: 'Character studies' },
            { title: 'Notes on the first meeting at the river and the last chapter', notebookTitle: 'Scene revisions' },
          ].map((row, index) => ({
            ...row,
            notebookId,
            documentId: '0192f3a0-6c1e-7b2a-9d4e-00000000002' + (index + 1),
            placementId: '0192f3a0-6c1e-7b2a-9d4e-00000000004' + (index + 1),
            revisionId: '0192f3a0-6c1e-7b2a-9d4e-00000000005' + (index + 1),
          }));
          return admitKnowledgeNavigationPage(200, { notebooks: [], documents, next: null }, request);
        }
        if (request.kind === 'owned')
          return admitKnowledgeNavigationPage(
            200,
            {
              next: null,
              notebooks: [
                {
                  notebookId,
                  subjectId: knowledgeCreateSubject.id,
                  structureRevisionId,
                  title: 'Character studies and narrative structure',
                  createdAt: '2026-11-10T10:00:00Z',
                },
                {
                  notebookId: structureRevisionId,
                  subjectId: documentId,
                  structureRevisionId,
                  title: 'Learning notes: assumptions, definitions and proofs',
                  createdAt: '2026-11-11T10:00:00Z',
                },
              ].filter((notebook) => !request.subjectId || request.subjectId === notebook.subjectId),
            },
            request,
          );
        if (scenario === 'moved' && request.parentPlacementId) {
          await new Promise((resolve) => setTimeout(resolve, 220));
          moved = true;
        }
        if (scenario === 'rejected' && request.cursor) {
          moved = true;
          return admitKnowledgeNavigationPage(409, { code: 'stale_cursor' }, request);
        }
        if (scenario === 'keyboard-retry' && request.cursor && continuationAttempts++ === 0)
          return admitKnowledgeNavigationPage(503, undefined, request);
        return admitKnowledgeNavigationPage(
          200,
          {
            notebookId,
            parentPlacementId: request.parentPlacementId,
            structureRevisionId: moved ? '0192f3a0-6c1e-7b2a-9d4e-000000000031' : structureRevisionId,
            placements:
              scenario === 'sparse' || request.parentPlacementId || (scenario === 'filtered' && !request.cursor)
                ? []
                : [
                    {
                      placementId: request.cursor ? '0192f3a0-6c1e-7b2a-9d4e-000000000022' : placementId,
                      documentId,
                      parentPlacementId: null,
                      position: '3',
                      title: moved
                        ? 'A new outline after the river crossing'
                        : scenario === 'filtered'
                          ? 'The first visible entry'
                          : request.cursor
                            ? 'Retry admitted the same native page'
                            : 'Inspiration: how a character changes through the story',
                    },
                    {
                      placementId: request.cursor ? '0192f3a0-6c1e-7b2a-9d4e-000000000023' : structureRevisionId,
                      documentId,
                      parentPlacementId: null,
                      position: '9',
                      title:
                        'Scene notes with a long supplied title that wraps on a narrow phone while both actions remain usable',
                    },
                  ],
            next:
              !request.cursor && !moved && ['sparse', 'keyboard-retry', 'filtered', 'rejected'].includes(scenario)
                ? 'illustrative-opaque-frontier'
                : null,
          },
          request,
        );
      },
    };
    const root = createRootRoute({
      component: () => (
        <KnowledgeNavigationEntry
          embedded={scenario === 'linked'}
          address={address}
          locale={locale}
          access="available"
          binding={`illustrative-signed-in-${locale}`}
          operations={operations}
        />
      ),
    });
    const route = createRoute({ getParentRoute: () => root, path: '/knowledge' });
    return createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({ initialEntries: ['/knowledge'] }),
    });
  }, [scenario, locale]);
  return <RouterProvider router={router} />;
}

const meta = {
  title: 'Content/Knowledge/Navigation',
  component: NavigationExample,
  args: { scenario: 'owned' },
  argTypes: { scenario: { control: false } },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    visitor: 'Signed In',
    docs: {
      description: {
        component:
          'Illustrative signed-in inventory and outline pages. Review phone390 and desktop1280, light and dark themes, and all eight locales. Fixture titles are supplied English content. Native admission, browser and visual proof remain in the existing seeded integration lane.',
      },
    },
  },
} satisfies Meta<typeof NavigationExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LinkedPages: Story = {
  args: { scenario: 'linked' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-2xl p-4">
        <h2 className="mb-3 font-semibold">{m.rw_knowledge_writing()}</h2>
        <Story />
      </div>
    ),
  ],
};
export const Owned: Story = {
  args: { scenario: 'owned' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    await expect(
      await canvas.findByRole('heading', { name: 'Character studies and narrative structure' }),
    ).toBeVisible();
    await expect(
      canvas.getAllByRole('link', {
        name: (name) => name.startsWith(m.knowledge_navigation_open_notebook({}, options)),
      }),
    ).toHaveLength(2);
  },
};
export const FilterBySubject: Story = {
  tags: ['interaction'],
  args: { scenario: 'owned' },
  play: async ({ canvas, canvasElement }) => {
    const locale = getLocale();
    const name = m.rw_knowledge_filter({}, { locale });
    const subject = pickText(knowledgeCreateSubject.labels, locale).text;
    const picker = await canvas.findByRole('combobox', { name });
    await userEvent.type(picker, subject);
    const choices = within(await within(canvasElement.ownerDocument.body).findByRole('listbox', { name }));
    await userEvent.click(await choices.findByRole('option', { name: (label) => label.includes(subject) }));
    await expect(
      await canvas.findByRole('heading', { name: 'Character studies and narrative structure' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: /Learning notes/ })).toBeNull();
    await userEvent.clear(picker);
    await expect(await canvas.findByRole('heading', { name: /Learning notes/ })).toBeVisible();
  },
};

export const Outline: Story = {
  args: { scenario: 'outline' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    await expect(
      await canvas.findByRole('link', {
        name: (name) => name.startsWith(m.knowledge_navigation_open_document({}, options) + ': Inspiration'),
      }),
    ).toHaveAttribute('href', `/knowledge/notebooks/${notebookId}/documents/${documentId}`);
    const explore = canvas.getAllByRole('button', {
      name: (name) => name.startsWith(m.knowledge_navigation_children({}, options)),
    })[0]!;
    await userEvent.click(explore);
    await expect(await canvas.findByRole('status')).toHaveTextContent(
      m.knowledge_navigation_empty_outline({}, options),
    );
  },
};
export const EmptyWindow: Story = { args: { scenario: 'filtered' } };
export const UpdatedOutline: Story = { args: { scenario: 'moved' } };
export const RejectedContinuation: Story = { args: { scenario: 'rejected' } };
export const Sparse: Story = {
  args: { scenario: 'sparse' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    await expect(await canvas.findByText(m.knowledge_navigation_empty_outline({}, options))).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.knowledge_navigation_more({}, options) })).toBeNull();
  },
};
export const ChangedReading: Story = {
  args: { scenario: 'changed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_navigation_changed({}, options));
    await expect(canvas.getByRole('button', { name: m.knowledge_navigation_restart({}, options) })).toBeEnabled();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_navigation_unavailable({}, options));
    await expect(canvas.getByRole('button', { name: m.knowledge_navigation_retry({}, options) })).toBeEnabled();
  },
};

export const KeyboardCompletion: Story = {
  args: { scenario: 'outline' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    const children = (
      await canvas.findAllByRole('button', {
        name: (name) => name.startsWith(m.knowledge_navigation_children({}, options)),
      })
    )[0]!;
    children.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('status')).toHaveTextContent(
      m.knowledge_navigation_empty_outline({}, options),
    );
    await expect(children).toHaveAttribute('aria-expanded', 'true');
    await expect(children).toHaveFocus();
  },
};

export const KeyboardRetry: Story = {
  args: { scenario: 'keyboard-retry' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const options = { locale: getLocale() };
    const more = await canvas.findByRole('button', { name: m.knowledge_navigation_more({}, options) });
    more.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_navigation_unavailable({}, options));
    const boundary = canvas.getByRole('region', { name: m.knowledge_navigation_reading({}, options) });
    await expect(boundary).toHaveFocus();
    canvas.getByRole('button', { name: m.knowledge_navigation_retry({}, options) }).focus();
    await userEvent.keyboard(' ');
    await expect(
      await canvas.findByRole('link', {
        name: (name) => name.endsWith('Retry admitted the same native page'),
      }),
    ).toBeVisible();
    await expect(boundary).toHaveFocus();
  },
};
