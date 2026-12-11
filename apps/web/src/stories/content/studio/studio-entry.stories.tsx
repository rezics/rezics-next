import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { ownDraftStoryEntry, ownDraftStoryIds, ownDraftStoryPage } from '../../../kernel/fake/own-drafts';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { HostedOwnerInventory } from '../../../studio/hosted-contract';
import { workbenchCopy } from '../../../studio/workbench-copy';
import { PageStory } from '../../page';

const { accountId } = ownDraftStoryIds;
const draft = ownDraftStoryEntry({ title: 'How we mapped the winter shoreline' });
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const books: HostedOwnerInventory = {
  scope: { kind: 'all-homes', route: 1, crossHome: 'partial' },
  viewer: { accountId, authnEpoch: 7 },
  items: ['The lighthouse keeper’s notebook', 'Salt marshes and the returning tide'].map(
    (title, i): HostedOwnerInventory['items'][number] => ({
      title,
      catalogueId: id(10 + i),
      threadId: id(20 + i),
      postRevisionId: id(30 + i),
      headRevisionId: id(40 + i),
      postVisibility: i === 0 ? 'draft' : 'published',
      publicationId: i === 0 ? null : id(50),
      createdAt: i === 0 ? '2026-10-27T10:00:00Z' : '2026-09-12T09:00:00Z',
    }),
  ),
  nextCursor: null,
};

function prepareStudio(scenario: 'empty' | 'partial' | 'unavailable' | 'drafts-unavailable') {
  return () => {
    const previous = globalThis.fetch;
    let failed = false;
    const fetch: typeof globalThis.fetch = Object.assign(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const request = input instanceof Request ? input : new Request(input, init);
        const url = new URL(request.url);
        if (request.method === 'GET' && url.origin === storyKernelOrigin) {
          if (url.pathname === `/v1/accounts/${accountId}/drafts`) {
            if (scenario === 'drafts-unavailable')
              return Promise.resolve(Response.json({ code: 'unavailable' }, { status: 503 }));
            return Promise.resolve(Response.json(ownDraftStoryPage(scenario === 'empty' ? [] : [draft])));
          }
          const book = books.items.find((item) => url.pathname === `/v1/hostedCatalogues/${item.catalogueId}/history`);
          if (book && scenario !== 'empty') {
            const structure = {
              catalogueId: book.catalogueId,
              revisionId: book.headRevisionId,
              kind: 'structure',
              sourceRevisionId: null,
              createdAt: '2026-10-28T07:00:00Z',
              isCurrentDraft: true,
              isCurrentRelease: false,
            };
            const publication = {
              catalogueId: book.catalogueId,
              revisionId: book.publicationId,
              kind: 'publication',
              sourceRevisionId: book.headRevisionId,
              createdAt: '2026-10-28T09:00:00Z',
              isCurrentDraft: false,
              isCurrentRelease: true,
            };
            return Promise.resolve(
              Response.json({
                catalogueId: book.catalogueId,
                items: book.publicationId ? [publication, structure] : [structure],
                nextCursor: null,
              }),
            );
          }
          if (url.pathname === `/v1/accounts/${accountId}/hostedCatalogues`) {
            if (scenario === 'unavailable' && !failed) {
              failed = true;
              return Promise.resolve(Response.json({ code: 'unavailable' }, { status: 503 }));
            }
            return Promise.resolve(
              Response.json(
                scenario === 'empty'
                  ? { ...books, scope: { ...books.scope, crossHome: 'complete' }, items: [] }
                  : books,
              ),
            );
          }
        }
        return previous(input, init);
      },
      { preconnect: previous.preconnect },
    );
    globalThis.fetch = fetch;
    return () => {
      if (globalThis.fetch === fetch) globalThis.fetch = previous;
    };
  };
}

const empty = prepareStudio('empty');
const partial = prepareStudio('partial');
const unavailable = prepareStudio('unavailable');
const draftsUnavailable = prepareStudio('drafts-unavailable');

function StudioPage({ path = '/studio', fixture = partial }) {
  return (
    <PageStory
      path={path}
      visitor="Signed In"
      accountId={accountId}
      credentialMode="session"
      prepareFixture={fixture}
    />
  );
}

const meta = {
  title: 'Content/Studio/Studio Entry',
  id: 'pages-studio-entry',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The signed-in Studio route with constructed account drafts and Book metadata. Check the workspace menu on a phone and the rail on desktop. History uses sample metadata. Opening an exact version, saving and publishing require an admitted native visit.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => <StudioPage />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const resume = await canvas.findByRole('link', { name: /How we mapped the winter shoreline/ });
    await expect(resume).toHaveAttribute('href', expect.stringContaining(`/studio?postId=${draft.id}`));
    await expect(await canvas.findByText(m.studio_books_partial())).toBeVisible();
    await expect(canvasElement.querySelector('header a[href$="/insights/studio"]')).toBeVisible();
    await expect(canvas.getByText(m.rw_studio_no_release())).toBeVisible();
    await expect(canvas.getByText(m.rw_studio_release_record())).toBeVisible();
    await expect(canvas.queryByRole('form', { name: m.studio_account_create() })).not.toBeInTheDocument();
  },
};

export const Empty: Story = { render: () => <StudioPage fixture={empty} /> };
export const Drafts: Story = { render: () => <StudioPage path="/studio?section=drafts" /> };
export const Works: Story = { render: () => <StudioPage path="/studio?books=1" /> };
export const PublicationHistory: Story = {
  render: () => <StudioPage path="/studio?section=history" />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const book = await canvas.findByRole('link', { name: 'Salt marshes and the returning tide' });
    const row = within(book.closest('li')!);
    await expect(row.queryByText(m.studio_book_history_current_release())).not.toBeInTheDocument();
    await userEvent.click(row.getByRole('button', { name: m.studio_book_history_show() }));
    await expect(await row.findByText(m.studio_book_history_current_release())).toBeVisible();
    await expect(row.getByText(m.studio_book_history_current_draft())).toBeVisible();
  },
};
export const DraftsUnavailable: Story = { render: () => <StudioPage fixture={draftsUnavailable} /> };

export const NewDraft: Story = {
  ...Empty,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const newDraft = await canvas.findByRole('link', { name: workbenchCopy[getLocale()].newDraft });
    await expect(await canvas.findByRole('link', { name: m.studio_account_open_books() })).toBeVisible();
    await userEvent.click(newDraft);
    const composer = within(await canvas.findByRole('form', { name: m.studio_account_create() }));
    await expect(composer.getByRole('textbox', { name: m.studio_account_body() })).toBeVisible();
  },
};

export const Unavailable: Story = {
  render: () => <StudioPage fixture={unavailable} />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const draftLink = await canvas.findByRole('link', { name: /How we mapped the winter shoreline/ });
    await userEvent.click(await canvas.findByRole('button', { name: m.studio_books_retry() }));
    await expect(await canvas.findByText(m.studio_books_partial())).toBeVisible();
    await expect(draftLink).toBeVisible();
  },
};
