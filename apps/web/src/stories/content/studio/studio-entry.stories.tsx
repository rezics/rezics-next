import { writingControlsCopy } from '../../../studio/writing-controls-copy';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import {
  ownDraftStoryBody,
  ownDraftStoryEntry,
  ownDraftStoryIds,
  prepareOwnDrafts,
} from '../../../kernel/fake/own-drafts';
import { classicBooks } from '../../../kernel/fixtures/classic-books';
import { m } from '../../../paraglide/messages.js';
import { productName } from '../../../shell/product-navigation';
import { getLocale } from '../../../paraglide/runtime.js';
import type { HostedOwnerInventory } from '../../../studio/hosted-contract';
import { manuscriptCopy } from '../../../studio/manuscript-editor-copy';
import { creatorEntryCopy } from '../../../studio/creator-entry-copy';
import { workbenchCopy } from '../../../studio/workbench-copy';
import { catalogueId, opening, prepareManuscript } from './studio-manuscript-fixture';
import { PageStory } from '../../page';

const { accountId } = ownDraftStoryIds;
const draft = ownDraftStoryEntry();
const draftName = (name: string) => name.startsWith(draft.title!);
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const titles = [opening.title, classicBooks.find((book) => book.key === 'les-miserables')!.title.en!];
const books: HostedOwnerInventory = {
  scope: { kind: 'all-homes', route: 1, crossHome: 'complete' },
  viewer: { accountId, authnEpoch: 7 },
  items: titles.map((title, i): HostedOwnerInventory['items'][number] => ({
    title,
    catalogueId: i === 0 ? catalogueId : id(10 + i),
    ...(i === 0
      ? { threadId: null, documentRevisionId: id(101), visibility: 'draft' as const }
      : { threadId: id(20 + i), postRevisionId: id(30 + i), postVisibility: 'published' as const }),
    headRevisionId: i === 0 ? id(72) : id(40 + i),
    publicationId: i === 0 ? null : id(50),
    createdAt: i === 0 ? '2026-10-27T10:00:00Z' : '2026-09-12T09:00:00Z',
  })),
  nextCursor: null,
};

function prepareStudio(
  scenario:
    | 'correction'
    | 'complete'
    | 'library'
    | 'series'
    | 'same-minute'
    | 'empty'
    | 'partial'
    | 'unavailable'
    | 'indexing'
    | 'drafts-unavailable',
) {
  return () => {
    const releaseDrafts = prepareOwnDrafts(
      scenario === 'empty' || scenario === 'same-minute' || scenario === 'indexing' ? scenario : 'inventory',
    )();
    const releaseManuscript = prepareManuscript(
      scenario === 'empty' || scenario === 'correction' ? scenario : 'returning-author',
      {
        allowNewBook: scenario !== 'empty',
        library: scenario === 'library' || scenario === 'series',
        series: scenario === 'series',
      },
    )();
    const previous = globalThis.fetch;
    let failed = false;
    const fetch: typeof globalThis.fetch = Object.assign(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const request = input instanceof Request ? input : new Request(input, init);
        const url = new URL(request.url);
        if (request.method === 'GET' && url.origin === storyKernelOrigin) {
          if (scenario === 'drafts-unavailable' && !failed && url.pathname === `/v1/accounts/${accountId}/drafts`) {
            failed = true;
            return Promise.resolve(Response.json({ code: 'unavailable' }, { status: 503 }));
          }
          const published = books.items[1]!;
          if (
            scenario !== 'empty' &&
            url.pathname === `/v1/accounts/${accountId}/hostedCatalogues/${published.catalogueId}`
          ) {
            return Promise.resolve(Response.json({ scope: books.scope, viewer: books.viewer, item: published }));
          }
          if (
            scenario !== 'empty' &&
            url.pathname === `/v1/hostedCatalogues/${published.catalogueId}` &&
            url.searchParams.get('kind') === 'publication' &&
            url.searchParams.get('revisionId') === published.publicationId
          ) {
            return Promise.resolve(
              Response.json({
                catalogueId: published.catalogueId,
                revisionId: published.publicationId,
                kind: 'publication',
                sourceRevisionId: id(39),
              }),
            );
          }
          const outline = books.items.find(
            (item) => url.pathname === `/v1/hostedCatalogues/${item.catalogueId}/outline`,
          );
          if (outline && outline.catalogueId !== catalogueId && scenario !== 'empty') {
            const revisionId = url.searchParams.get('revisionId');
            const release = revisionId === outline.publicationId;
            const withdrawn = outline.publicationId !== null && revisionId === id(49);
            const draft = revisionId === outline.headRevisionId;
            if (
              !revisionId ||
              !(withdrawn || draft || release) ||
              url.searchParams.get('kind') !== (draft ? 'structure' : 'publication')
            )
              return Promise.resolve(Response.json({}, { status: 404 }));
            const chapter = {
              kind: 'chapter',
              availability: 'available',
              occurrenceId: id(70),
              parentId: null,
              position: 0,
              title: draft
                ? 'The evening of a day of walking — the arrival of a stranger in Digne'
                : 'The evening of a day of walking',
              selectedLanguage: 'en',
              target: {
                catalogueId: outline.catalogueId,
                documentId: id(80),
                revisionId: id(draft ? 82 : 81),
                sha256: (draft ? 'b' : 'a').repeat(64),
              },
            };
            return Promise.resolve(
              Response.json({
                catalogueId: outline.catalogueId,
                revisionId,
                kind: draft ? 'structure' : 'publication',
                sourceRevisionId: draft ? null : id(withdrawn ? 38 : 39),
                items:
                  withdrawn || !outline.publicationId
                    ? []
                    : release
                      ? [chapter]
                      : [
                          chapter,
                          {
                            kind: 'chapter',
                            availability: 'unavailable',
                            occurrenceId: id(71),
                            parentId: null,
                            position: 1,
                          },
                        ],
                nextCursor: null,
              }),
            );
          }
          const book = books.items.find((item) => url.pathname === `/v1/hostedCatalogues/${item.catalogueId}/history`);
          if (book && scenario !== 'empty') {
            const structure = {
              catalogueId: book.catalogueId,
              revisionId: book.headRevisionId,
              kind: 'structure',
              sourceRevisionId: null,
              createdAt: '2026-10-29T07:00:00Z',
              isCurrentDraft: true,
              isCurrentRelease: false,
            };
            const publication = {
              catalogueId: book.catalogueId,
              revisionId: book.publicationId,
              kind: 'publication',
              sourceRevisionId: id(39),
              createdAt: '2026-10-28T09:00:00Z',
              isCurrentDraft: false,
              isCurrentRelease: true,
            };
            return Promise.resolve(
              Response.json({
                catalogueId: book.catalogueId,
                items: book.publicationId
                  ? [
                      structure,
                      publication,
                      {
                        ...publication,
                        revisionId: id(49),
                        sourceRevisionId: id(38),
                        createdAt: '2026-10-27T09:00:00Z',
                        isCurrentRelease: false,
                      },
                    ]
                  : [structure],
                nextCursor: null,
              }),
            );
          }
          if (url.pathname === `/v1/accounts/${accountId}/hostedCatalogues`) {
            if (scenario === 'unavailable' && !failed) {
              failed = true;
              return Promise.resolve(Response.json({ code: 'unavailable' }, { status: 503 }));
            }
            if (scenario === 'library' || scenario === 'series') return previous(input, init);
            // Reuse the live fixture revision after creating a book or changing its outline.
            return previous(input, init).then(async (response) => {
              if (!response.ok || scenario === 'empty') return response;
              const inventory = (await response.json()) as HostedOwnerInventory;
              return Response.json({
                ...inventory,
                scope: scenario === 'partial' ? { ...books.scope, crossHome: 'partial' } : books.scope,
                items: [...inventory.items, published],
              });
            });
          }
        }
        return previous(input, init);
      },
      { preconnect: previous.preconnect },
    );
    globalThis.fetch = fetch;
    return () => {
      if (globalThis.fetch === fetch) globalThis.fetch = previous;
      releaseManuscript();
      releaseDrafts();
    };
  };
}

const complete = prepareStudio('complete');
const correction = prepareStudio('correction');
const empty = prepareStudio('empty');
const partial = prepareStudio('partial');
const library = prepareStudio('library');
const series = prepareStudio('series');
const sameMinute = prepareStudio('same-minute');
const indexing = prepareStudio('indexing');
const unavailable = prepareStudio('unavailable');
const draftsUnavailable = prepareStudio('drafts-unavailable');

function StudioPage({ path = '/studio', fixture = complete }) {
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
  title: 'Studio/Home',
  id: 'pages-studio-entry',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The signed-in Studio route with constructed account drafts and Book metadata. Check the workspace menu on a phone and the rail on desktop. History uses sample metadata. The original Book supports in-memory editing. In the correction example the first publication reply is interrupted.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  name: 'Studio home',
  render: () => <StudioPage />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const resume = await canvas.findByRole('link', { name: draftName });
    await expect(resume).toHaveAttribute('href', expect.stringContaining(`/studio?postId=${draft.id}`));
    const book = await canvas.findByRole('link', { name: opening.title });
    const href = book.getAttribute('href');
    await expect(href).toContain(`catalogueId=${catalogueId}`);
    const copy = manuscriptCopy[getLocale()];
    const chapters = canvas.getByRole('link', { name: copy.chapters + ' — ' + opening.title });
    const chapter = canvas.getByRole('link', { name: copy.newChapter + ' — ' + opening.title });
    await expect(chapters).toHaveAttribute('href', href + '&chapter=drafts');
    await expect(chapter).toHaveAttribute('href', href + '&chapter=new');
    await expect(canvas.getByRole('button', { name: copy.newBook })).toBeEnabled();
    await expect(canvas.queryByRole('form', { name: m.studio_account_create() })).not.toBeInTheDocument();
  },
};

export const GameSandbox: Story = {
  name: 'Light the five lamps offline and replay the results',
  render: () => <StudioPage path="/studio?section=game" />,
};

export const ResumeDiscussion: Story = {
  name: 'Return to a private discussion after a browser restore',
  render: () => <StudioPage />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const browser = canvasElement.ownerDocument.defaultView!;
    const title = { name: m.studio_workspace_title() };
    const body = { name: m.studio_workspace_article_document() };
    await userEvent.click(await canvas.findByRole('link', { name: draftName }));
    const editor = await canvas.findByRole('textbox', body);
    await expect(editor).toHaveTextContent(ownDraftStoryBody);
    browser.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    await waitFor(() => expect(editor).not.toBeInTheDocument());
    browser.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await expect(await canvas.findByRole('textbox', title)).toHaveValue(draft.title);
    await expect(await canvas.findByRole('textbox', body)).toHaveTextContent(ownDraftStoryBody);
  },
};

export const ReleasedBook: Story = {
  name: 'Return to an existing release',
  render: () => <StudioPage fixture={correction} />,
};

export const ResumeChapter: Story = {
  name: 'Resume a chapter',
  render: () => <StudioPage />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = manuscriptCopy[getLocale()];
    const row = (await canvas.findByRole('link', { name: opening.title })).closest('li')!;
    await userEvent.click(within(row).getByRole('link', { name: copy.chapters + ' — ' + opening.title }));
    const drafts = within(await canvas.findByRole('region', { name: copy.chapters }));
    const matches = await drafts.findAllByText('The crossing');
    expect(matches).toHaveLength(2);
    const previews = matches.map((title) => title.closest('button')!);
    const labels = previews.map((button) => button.innerText.replace(/\s+/g, ' ').trim());
    expect(labels[0]).not.toBe(labels[1]);
    await expect(previews[1]).toHaveAccessibleName(labels[1]);
    previews[1]!.focus();
    await userEvent.keyboard('{Enter}');
    const preview = await drafts.findByRole('region', { name: m.studio_workspace_preview_region() });
    await expect(preview).toHaveTextContent('Mara waited');
    await userEvent.click(drafts.getByRole('button', { name: m.studio_release_edit_draft() }));
    await expect(await canvas.findByRole('textbox', { name: copy.chapterText })).toHaveTextContent('Mara waited');
    await userEvent.click(canvas.getByRole('button', { name: copy.chapters }));
    await waitFor(() => {
      const selected = canvasElement.querySelector('li[aria-current="true"]');
      expect(selected).toHaveTextContent('The crossing');
      expect(selected).toContainElement(canvasElement.ownerDocument.activeElement);
    });
  },
};

export const SectionMenu: Story = {
  name: 'Open Drafts from Studio',
  render: () => <StudioPage />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument;
    const body = within(root.body);
    const page = within(await within(canvasElement).findByRole('main'));
    const studio = productName('studio', getLocale());
    const header = within(await body.findByRole('banner'));
    await expect(header.getByRole('link', { name: studio })).toHaveAttribute('href', `/${getLocale()}/studio`);
    await expect(await page.findByRole('heading', { name: m.rw_studio_overview(), level: 1 })).toBeVisible();
    const name = m.shell_open_navigation();
    const phone = root.defaultView!.matchMedia('(max-width: 767px)').matches;
    if (phone) {
      const button = await header.findByRole('button', { name });
      button.focus();
      await userEvent.keyboard('{Enter}');
      const dialog = await body.findByRole('dialog', { name: m.shell_navigation() });
      await expect(await within(dialog).findByRole('region', { name: studio })).toBeVisible();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => {
        expect(body.queryByRole('dialog', { name: m.shell_navigation() })).toBeNull();
        expect(button).toHaveFocus();
      });
      await userEvent.click(button);
    } else {
      await expect(header.queryByRole('button', { name })).toBeNull();
    }
    const nav = within(await body.findByRole('region', { name: studio }));
    await expect(nav.getByRole('link', { name: m.rw_studio_overview() })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: m.rw_insights_title() })).toBeVisible();
    await userEvent.click(nav.getByRole('link', { name: m.nav_drafts() }));
    await waitFor(() => expect(body.queryByRole('dialog', { name: m.shell_navigation() })).toBeNull());
    await expect(await page.findByRole('heading', { name: m.nav_drafts(), level: 1 })).toBeVisible();
    await expect(await page.findByRole('link', { name: draftName })).toBeVisible();
    await userEvent.click(header.getByRole('link', { name: studio }));
    await expect(await page.findByRole('heading', { name: m.rw_studio_overview(), level: 1 })).toBeVisible();
  },
};

export const Empty: Story = { name: 'No books or drafts', render: () => <StudioPage fixture={empty} /> };
export const FirstBook: Story = {
  ...Empty,
  name: 'Start a first book',
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = manuscriptCopy[getLocale()];
    const start = await canvas.findByRole('button', { name: copy.newBook });
    await expect(canvas.getByText(m.studio_workspace_private_help())).toBeVisible();
    start.focus();
    await userEvent.keyboard('{Enter}');
    const title = await canvas.findByRole('textbox', { name: copy.title });
    await waitFor(() => expect(title).toHaveFocus());
    await expect(canvas.getByRole('button', { name: copy.create })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: copy.close }));
    await waitFor(() => expect(canvas.getByRole('button', { name: copy.newBook })).toHaveFocus());
  },
};
export const PreparingDrafts: Story = {
  render: () => <StudioPage path="/studio?section=drafts" fixture={indexing} />,
};
export const Drafts: Story = {
  name: 'Discussion drafts',
  parameters: {
    docs: {
      description: {
        story:
          'Compare three identically titled drafts saved in the same minute. Open the second one for Everyday Questions and check the question about a watercolour before reviewing publication.',
      },
    },
  },
  render: () => <StudioPage path="/studio?section=drafts" fixture={sameMinute} />,
};
export const Works: Story = { name: 'My books', render: () => <StudioPage path="/studio?books=1" /> };
export const LargeLibrary: Story = {
  name: 'Find a book beyond an empty page',
  render: () => <StudioPage path="/studio?books=1" fixture={library} />,
};
export const FindManuscript: Story = {
  name: 'Return to the older of two private books with the same title',
  render: () => <StudioPage path="/studio?books=1" fixture={series} />,
};
export const PartialWorks: Story = {
  name: 'Partial book list',
  render: () => <StudioPage path="/studio?books=1" fixture={partial} />,
};
export const PublicationHistory: Story = {
  name: 'Publication history',
  render: () => <StudioPage path="/studio?section=history" />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const book = await canvas.findByRole('link', { name: titles[1]! });
    const row = within(book.closest('li')!);
    await expect(row.queryByText(m.studio_book_history_current_release())).not.toBeInTheDocument();
    await userEvent.click(row.getByRole('button', { name: m.studio_book_history_show() }));
    await expect(await row.findByText(m.studio_book_history_current_release())).toBeVisible();
    await expect(row.getByText(m.studio_book_history_current_draft())).toBeVisible();
    const back = row.getByRole('button', { name: m.arc_history_back_to_book({ title: titles[1]! }) });
    await userEvent.click(back);
    await expect(book).toHaveFocus();
    await userEvent.click(row.getByRole('button', { name: m.studio_book_history_hide() }));
    await expect(row.queryByText(m.studio_book_history_current_release())).toBeNull();
  },
};
export const DraftsUnavailable: Story = {
  name: 'Retry loading drafts',
  render: () => <StudioPage fixture={draftsUnavailable} />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const section = within(await canvas.findByRole('region', { name: m.rw_studio_discussion_drafts() }));
    await expect(section.getByRole('alert')).toHaveTextContent(m.rw_studio_drafts_unavailable());
    const book = await canvas.findByRole('link', { name: titles[0]! });
    const retry = section.getByRole('button', { name: m.rw_studio_retry_drafts() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: draftName })).toBeVisible();
    await expect(book).toBeVisible();
    await expect(canvas.queryByText(m.rw_studio_drafts_unavailable())).not.toBeInTheDocument();
  },
};

export const NewDraft: Story = {
  ...Empty,
  name: 'New discussion draft',
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const newDraft = await canvas.findByRole('link', { name: creatorEntryCopy[getLocale()].newDiscussion });
    await expect(await canvas.findByRole('link', { name: m.studio_account_open_books() })).toBeVisible();
    await userEvent.click(newDraft);
    const composer = within(await canvas.findByRole('form', { name: m.studio_account_create() }));
    await expect(composer.getByRole('textbox', { name: m.studio_account_title() })).toBeVisible();
    await expect(composer.getByRole('textbox', { name: m.studio_account_body() })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: workbenchCopy[getLocale()].returnToDocument })).toBeNull();
    await expect(composer.queryByRole('textbox', { name: m.realm_picker_input() })).toBeNull();
    await userEvent.click(composer.getByRole('button', { name: writingControlsCopy(getLocale()).properties }));
    await expect(composer.getByRole('group', { name: m.studio_account_review_destination() })).toHaveTextContent(
      m.ctxw_global(),
    );
  },
};

export const Unavailable: Story = {
  name: 'Retry the book list',
  render: () => <StudioPage fixture={unavailable} />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const draftLink = await canvas.findByRole('link', { name: draftName });
    await userEvent.click(await canvas.findByRole('button', { name: m.studio_books_retry() }));
    await expect(await canvas.findByRole('link', { name: titles[0]! })).toHaveAttribute(
      'href',
      expect.stringContaining(`catalogueId=${books.items[0]!.catalogueId}`),
    );
    await expect(draftLink).toBeVisible();
  },
};
