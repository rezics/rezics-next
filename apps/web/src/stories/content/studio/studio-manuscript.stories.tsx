import { writingControlsCopy } from '../../../studio/writing-controls-copy';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { markerCopy } from '../../../features/catalogue/cite/marker-copy';
import { projectFile } from '../../../features/catalogue/cite/project';
import { returnLiteraryReceipt } from '../../../features/catalogue/literary-return';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { workbenchCopy } from '../../../studio/workbench-copy';
import { bookReleaseCopy } from '../../../studio/book-release-copy';
import { discoverySettings } from '../../../studio/manuscript-discovery';
import { manuscriptDiscoveryCopy } from '../../../studio/manuscript-discovery-copy';
import { manuscriptNative } from '../../../studio/manuscript-actions';
import { manuscriptCopy } from '../../../studio/manuscript-editor-copy';
import { historyFindCopy } from '../../../studio/history-find-copy';
import { findCopy } from '../../../studio/manuscript-find-copy';
import { passCopy } from '../../../studio/manuscript-find-pass-copy';
import { PageStory } from '../../page';
import {
  author,
  bookPath,
  catalogueId,
  chapter,
  correctionAddress,
  lastChapterPath,
  manuscriptPreview,
  opening,
  placedChapterPath,
  prepareManuscript,
} from './studio-manuscript-fixture';

const ferryEntries = ['0192f3a0-6c1e-7b2a-9d4e-000000000031', '0192f3a0-6c1e-7b2a-9d4e-000000000032'];
const newEntry = '0192f3a0-6c1e-7b2a-9d4e-000000000033';

function prepareOpeningReferences() {
  const release = prepareManuscript('saved')();
  const original = globalThis.fetch;
  const revise = manuscriptNative.reviseDocument;
  let newerOpening = true;
  manuscriptNative.reviseDocument = async (request, signal, csrf) => {
    if (newerOpening && request.documentId === request.catalogueId) {
      newerOpening = false;
      await revise(
        {
          ...request,
          idempotencyKey: crypto.randomUUID(),
          body: { ...request.body, title: 'The Last Ferry Home', subjectIds: [ferryEntries[0]!] },
        },
        signal,
        csrf,
      );
    }
    return revise(request, signal, csrf);
  };
  let unavailable = true;
  const recorded = new Proxy(original, {
    async apply(fetch, _receiver, [input, init]: [RequestInfo | URL, RequestInit?]) {
      const url = new URL(input instanceof Request ? input.url : input, window.location.href);
      const labels = { en: opening.title };
      if (url.pathname === '/api/search/suggestions') {
        return Response.json({
          types: { 'schema:Book': { en: 'Book' } },
          subjects: ferryEntries.map((id) => ({ id, type: 'schema:Book', labels })),
        });
      }
      const id = [...ferryEntries, newEntry].find((value) => url.pathname === '/v1/subjects/' + value);
      if (url.origin === storyKernelOrigin && id) {
        if (id === newEntry && unavailable) {
          unavailable = false;
          return Response.json({}, { status: 503 });
        }
        return Response.json({ subject: { id, labels, context: PAGE_GLOBAL_CONTEXT } });
      }
      return fetch(input, init);
    },
  });
  globalThis.fetch = recorded;
  return () => {
    manuscriptNative.reviseDocument = revise;
    if (globalThis.fetch === recorded) globalThis.fetch = original;
    release();
  };
}

function prepareDiscovery() {
  const cleanup = prepareManuscript('opening-update')();
  const prior = discoverySettings.send;
  let enabled = false;
  let version = 0;
  const send: typeof prior = async (data) => {
    if (data.catalogueId !== catalogueId) return null;
    if (data.change) {
      if (
        data.change.etag !== JSON.stringify(String(version)) ||
        data.change.expectedViewer.accountId !== author.accountId
      )
        return null;
      enabled = data.change.enabled;
      version++;
    }
    return {
      catalogueId,
      revisionId: data.revisionId,
      title: opening.title,
      independent: true,
      viewer: author,
      etag: JSON.stringify(String(version)),
      enabled,
    };
  };
  discoverySettings.send = send;
  return () => {
    if (discoverySettings.send === send) discoverySettings.send = prior;
    cleanup();
  };
}

const fixtures = {
  createBook: prepareManuscript('empty'),
  penNames: prepareManuscript('empty', { penNames: 25 }),
  discovery: prepareDiscovery,
  references: prepareOpeningReferences,
  conflict: prepareManuscript('conflict'),
  firstSave: prepareManuscript('first-save-changed'),
  interrupted: prepareManuscript('interrupted'),
  many: prepareManuscript('many'),
  deep: prepareManuscript('long-search'),
  empty: prepareManuscript('empty'),
  saved: prepareManuscript('saved'),
  placed: prepareManuscript('placed'),
  returning: prepareManuscript('placed'),
  citations: prepareManuscript('pasted-citations'),
  published: prepareManuscript('published', { penNames: 2 }),
  update: prepareManuscript('opening-update'),
  firstReferences: prepareManuscript('first-references'),
  withdrawn: prepareManuscript('share-withdrawn'),
  release: prepareManuscript('release'),
  serial: prepareManuscript('serial'),
  desk: prepareManuscript('serial-desk'),
  comparison: prepareManuscript('release-audit'),
  partial: prepareManuscript('release-partial'),
  correction: prepareManuscript('correction'),
  gamebook: prepareManuscript('gamebook'),
  repeated: prepareManuscript('repeated-entry'),
  replaced: prepareManuscript('replaced'),
  endings: prepareManuscript('endings'),
  changed: prepareManuscript('changed-outline'),
};

function ManuscriptPage({ scenario = 'saved' }: { scenario?: keyof typeof fixtures }) {
  return (
    <PageStory
      path={
        scenario === 'many' || scenario === 'deep' || scenario === 'conflict' || scenario === 'citations'
          ? bookPath + '&chapter=drafts'
          : scenario === 'firstSave' || scenario === 'interrupted'
            ? bookPath + '&chapter=new'
            : scenario === 'empty'
              ? '/studio?books=1'
              : scenario === 'createBook' || scenario === 'penNames'
                ? '/studio?books=new'
                : scenario === 'placed'
                  ? placedChapterPath
                  : scenario === 'returning'
                    ? placedChapterPath.replace(`ownerEpoch=${author.authnEpoch}`, 'ownerEpoch=1')
                    : bookPath
      }
      {...manuscriptPreview}
      prepareFixture={fixtures[scenario]}
    />
  );
}

const meta = {
  title: 'Studio/Books/Write chapters',
  id: 'pages-studio-manuscript',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The signed-in Studio route with one synthetic author. Write a private book, place a saved chapter in its outline or change the opening’s visibility. A visit holds one book and up to 20 drafts per page. Prepare a private candidate here. Media uploads and candidate activation require a native visit.',
      },
    },
  },
  tags: ['interaction'],
  render: () => <ManuscriptPage />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const copy = () => manuscriptCopy[getLocale()];

async function manuscript(canvasElement: HTMLElement) {
  const region = await within(canvasElement).findByRole('region', { name: copy().manuscript }, { timeout: 5000 });
  return within(region);
}

type Workspace = Awaited<ReturnType<typeof manuscript>>;

// Full-page writing moves the document actions into the product header.
const documentBar = () => within(within(document.body).getByRole('group', { name: m.studio_workspace_views() }));

async function openDocumentAction(label: string, group?: string) {
  const page = within(document.body);
  const phone = page.queryByRole('button', { name: writingControlsCopy(getLocale()).menu });
  if (phone) await userEvent.click(phone);
  if (group) await click(page, group);
  if (group && !phone) await userEvent.click(await page.findByRole('menuitem', { name: label }));
  else await click(page, label);
}

async function click(workspace: Workspace, name: string) {
  const button = await workspace.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

async function startBook(canvasElement: HTMLElement) {
  const workspace = await manuscript(canvasElement);
  await click(workspace, copy().newBook);
  const form = within(await workspace.findByRole('form', { name: copy().newBook }));
  await expect(form.getByRole('textbox', { name: copy().title })).toHaveValue('');
  await expect(await form.findByRole('textbox', { name: m.studio_account_body() }, { timeout: 5000 })).toBeVisible();
  await expect(documentBar().getByRole('button', { name: copy().create })).toBeDisabled();
  return workspace;
}

async function compose(workspace: Workspace, kind: 'book' | 'chapter') {
  const book = kind === 'book';
  const draft = book ? opening : chapter;
  const title = book ? copy().title : m.studio_workspace_title();
  const body = book ? m.studio_account_body() : copy().chapterText;
  const form = within(await workspace.findByRole('form', { name: book ? copy().newBook : copy().newChapter }));
  await userEvent.type(form.getByRole('textbox', { name: title }), draft.title);
  const editor = await form.findByRole('textbox', { name: body }, { timeout: 5000 });
  await userEvent.click(editor);
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', draft.text);
  clipboardData.setData('text/html', `<p>${draft.text}</p>`);
  editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  await click(documentBar(), book ? copy().create : m.studio_workspace_save());
}

async function openChapter(canvasElement: HTMLElement) {
  const workspace = await manuscript(canvasElement);
  await click(workspace, copy().chapters);
  const drafts = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: copy().chapters }));
  await click(drafts, m.studio_book_edit_chapter({ title: chapter.title }));
  await expect(await workspace.findByRole('textbox', { name: m.studio_workspace_title() })).toHaveValue(chapter.title);
  const editor = await workspace.findByRole('textbox', { name: copy().chapterText }, { timeout: 5000 });
  await waitFor(() => expect(editor).toHaveTextContent(chapter.text));
  await expect(documentBar().getByRole('button', { name: m.studio_workspace_save() })).toBeDisabled();
  await expect(workspace.getByRole('button', { name: copy().reviewAddition })).toBeEnabled();
  return workspace;
}

async function reviewAppend(workspace: Workspace) {
  await click(workspace, copy().reviewAddition);
  const review = within(await workspace.findByRole('region', { name: copy().reviewAddition }));
  await expect(review.getByText(copy().pinHelp)).toBeVisible();
  await expect(review.getByRole('heading', { name: chapter.title })).toBeVisible();
  await expect(review.getByRole('article')).toHaveTextContent(chapter.text);
  const exact = await openResourceDetails(review.getByRole('article'), m.studio_revision_exact());
  await expect(exact.getByText(/^[a-f0-9]{64}$/)).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect(review.getByRole('button', { name: m.studio_root_append_submit() })).toBeEnabled();
  return review;
}

async function reviewVisibility(workspace: Workspace, action: 'publish' | 'withdraw') {
  const label = action === 'publish' ? copy().visibility : copy().reviewWithdrawal;
  if (action === 'withdraw') await openDocumentAction(label, writingControlsCopy(getLocale()).review);
  else await click(workspace, label);
  const review = within(await workspace.findByRole('region', { name: label }));
  await expect(review.getByRole('heading', { name: opening.title })).toBeVisible();
  if (action === 'publish') await expect(review.getByRole('article')).toHaveTextContent(opening.text);
  else await expect(review.getByRole('link')).toHaveAttribute('href', expect.stringContaining('view=opening'));
  await expect(review.getByText(action === 'publish' ? copy().publishHelp : copy().withdrawHelp)).toBeVisible();
  await expect(review.getByRole('button', { name: copy()[action] })).toBeEnabled();
  return review;
}

export const EmptyAuthor: Story = {
  name: 'Author with no books',
  render: () => <ManuscriptPage scenario="empty" />,
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    const books = within(canvasElement).getByRole('region', { name: m.studio_books_heading() });
    await expect(within(books).queryByRole('list')).toBeNull();
    await expect(within(books).getByText(m.studio_workspace_private_help())).toBeVisible();
    await expect(workspace.getByRole('button', { name: copy().newBook })).toBeEnabled();
    await expect(workspace.queryByRole('textbox', { name: copy().title })).toBeNull();
  },
};

export const NewBook: Story = {
  name: 'New book',
  render: () => <ManuscriptPage scenario="createBook" />,
};

export const PublicPenName: Story = {
  name: 'Read a published opening under a pen name',
  render: () => (
    <PageStory
      path={`/books/${catalogueId}/read?view=opening`}
      visitor="Signed Out"
      prepareFixture={fixtures.published}
    />
  ),
};

export const PenNames: Story = {
  name: 'Choose between two pen names called Kaoru',
  render: () => <ManuscriptPage scenario="penNames" />,
};

export const ManyChapters: Story = {
  name: 'Return from page two of drafts',
  render: () => <ManuscriptPage scenario="many" />,
};

export const AcrossDrafts: Story = {
  name: 'Find the brass lantern, then an earlier harbour wall',
  render: () => <ManuscriptPage scenario="deep" />,
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const locale = getLocale();
    const find = findCopy[locale];
    await click(workspace, find.title);
    const input = await workspace.findByRole('searchbox', { name: find.prompt });
    await userEvent.type(input, 'brass lantern{Enter}');
    const hit = await workspace.findByRole('button', { name: /brass lantern/i }, { timeout: 10000 });
    await expect(workspace.queryByRole('button', { name: passCopy[locale].start })).toBeNull();
    await userEvent.click(hit);
    await waitFor(() => expect(canvasElement.ownerDocument.getSelection()?.toString()).toBe('brass lantern'), {
      timeout: 5000,
    });
    await openDocumentAction(m.studio_workspace_versions());
    await click(page, historyFindCopy[locale].title);
    const earlier = await page.findByRole('searchbox', { name: historyFindCopy[locale].title });
    await userEvent.type(earlier, 'egret{Enter}');
    const match = await page.findByText('egret', { selector: 'mark' }, { timeout: 5000 });
    await expect(match.parentElement).toHaveTextContent('A painted egret on the old harbour wall.');
    await expect(page.getByRole('button', { name: m.studio_book_history_inspect() })).toBeVisible();
  },
};

export const PastedCitations: Story = {
  name: 'Find pasted citations after two printings trade numbers',
  render: () => <ManuscriptPage scenario="citations" />,
};

export const CorrectOnePastedCitation: Story = {
  ...PastedCitations,
  name: 'Correct one pasted citation',
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    const locale = getLocale();
    const find = findCopy[locale];
    const pass = passCopy[locale];
    const hardback = bookEditions[2]!;
    const pocket = bookEditions[3]!;
    const rows = [hardback, pocket, hardback].map(({ id, revision }, index) => ({
      id,
      revision,
      location: index === 2 ? 'p. 45' : 'p. 10',
    }));
    async function choose(name: string, passages: number[]) {
      const button = await workspace.findByRole('button', { name }, { timeout: 5000 });
      const input = button.parentElement!.querySelector<HTMLInputElement>('input[type=file]')!;
      const project = projectFile(rows, true, [{ title: 'Crossings', passages }]);
      await userEvent.upload(input, new File([project], name + '.json', { type: 'application/json' }));
    }

    await click(workspace, find.title);
    await click(workspace, markerCopy[locale].title);
    // Both projects cite hardback page 10 twice. The revised order gives the pocket edition number 1.
    await choose(m.collection_review_before(), [1, 2, 3, 1]);
    await choose(m.collection_review_after(), [2, 1, 3, 1]);
    const earlier = '[1, p. 10]';
    const revised = '[2, p. 10]';
    await click(workspace, `${find.title} · ${earlier} · ${hardback.id}`);
    const results = within(await workspace.findByRole('region', { name: find.title }));
    await expect(results.getByRole('searchbox', { name: find.prompt })).toHaveValue(earlier);
    await expect(results.getByText(hardback.id)).toBeVisible();
    await expect(results.getByText(revised)).toBeVisible();
    await expect(results.getByText(pocket.id)).toBeVisible();
    await results.findByRole('button', { name: pass.start });
    await expect(results.getAllByText(earlier, { selector: 'mark' })).toHaveLength(3);

    async function selected(context: string) {
      await waitFor(
        async () => {
          const selection = canvasElement.ownerDocument.getSelection();
          await expect(workspace.getByRole('textbox', { name: copy().chapterText })).toHaveFocus();
          await expect(selection?.toString()).toBe(earlier);
          await expect(selection?.anchorNode?.parentElement?.closest('p')).toHaveTextContent(context);
        },
        { timeout: 5000 },
      );
    }
    await click(results, pass.start);
    await selected('different first crossing');
    await click(workspace, pass.keep);
    await selected('overnight crossing');
    await userEvent.paste(revised);
    await click(documentBar(), m.studio_workspace_save());
    await click(workspace, pass.resume);
    await selected('footbridge appears twice');
    const editor = workspace.getByRole('textbox', { name: copy().chapterText });
    await expect(editor).toHaveTextContent('overnight crossing ' + revised);
    await expect(editor).toHaveTextContent('south bank [1, p. 45]');

    await click(workspace, find.title);
    await click(workspace, m.book_chapter_search_restart());
    const saved = within(await workspace.findByRole('region', { name: find.title }));
    await saved.findByRole('button', { name: pass.start });
    await expect(saved.getAllByText(earlier, { selector: 'mark' })).toHaveLength(2);
    await expect(saved.getByRole('button', { name: /different first crossing/ })).toBeVisible();
    await expect(saved.getByRole('button', { name: /footbridge appears twice/ })).toBeVisible();
  },
};

const parallelChapter = prepareManuscript('parallel');
export const ParallelChapter: Story = {
  name: 'Phone and laptop edits on two crossings',
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={parallelChapter} />,
};

const parallelMove = prepareManuscript('parallel-move');
export const ChangedOutlineConflict: Story = {
  name: 'Recover a chapter after a concurrent outline change',
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={parallelMove} />,
};

const descriptions = prepareManuscript('descriptions');
export const ReviewDescriptions: Story = {
  name: 'Review two descriptions of the same drawing',
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={descriptions} />,
};

export const ConflictingChapter: Story = {
  name: 'Same title, conflicting edits',
  render: () => <ManuscriptPage scenario="conflict" />,
};

export const InterruptedSave: Story = {
  name: 'Recover a lost first save receipt',
  render: () => <ManuscriptPage scenario="interrupted" />,
};

export const FirstSaveChanged: Story = {
  name: 'Chapter changed after first save',
  render: () => <ManuscriptPage scenario="firstSave" />,
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    await compose(workspace, 'chapter');
    const notice = await workspace.findByText(m.studio_document_stale());
    await expect(notice.parentElement).toHaveTextContent(chapter.title);
    await expect(notice.parentElement).toHaveTextContent(m.studio_workspace_saved());
    await expect(workspace.queryByRole('button', { name: copy().reviewAddition })).toBeNull();
    await click(workspace, m.studio_release_edit_draft());
    const editor = await workspace.findByRole('textbox', { name: copy().chapterText }, { timeout: 5000 });
    await waitFor(() => expect(editor).toHaveTextContent('The second ticket was a return.'));
    await expect(workspace.getByRole('textbox', { name: m.studio_workspace_title() })).toHaveValue(chapter.title);
    await expect(documentBar().getByRole('button', { name: m.studio_workspace_save() })).toBeDisabled();
  },
};

function placedScene(
  scenario:
    | 'scene-order'
    | 'scene-order-choice'
    | 'scene-order-stale'
    | 'scene-return'
    | 'scene-denied'
    | 'scene-stale',
) {
  const prepareFixture = prepareManuscript(scenario);
  return () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={prepareFixture} />;
}

export const SceneOrder: Story = {
  name: 'Move the dusk crossing with its tickets',
  render: placedScene('scene-order'),
};
export const SceneOrderChoice: Story = {
  name: 'A reader choice depends on scene order',
  render: placedScene('scene-order-choice'),
};
export const SceneOrderStale: Story = {
  name: 'Another writer saves before the reordered chapter',
  render: placedScene('scene-order-stale'),
};

export const EarlierScene: Story = {
  name: 'Bring the second crossing back before the new ending',
  render: placedScene('scene-return'),
};
export const EarlierSceneDenied: Story = {
  name: 'Chapter access ends during scene review',
  render: placedScene('scene-denied'),
};
export const EarlierSceneStale: Story = {
  name: 'Another save during scene review',
  render: placedScene('scene-stale'),
};

const startScene = prepareManuscript('scene');
const changedScene = prepareManuscript('scene-change');

export const CopyScene: Story = {
  name: 'Start a chapter from the second crossing',
  render: () => <PageStory {...manuscriptPreview} path={bookPath + '&chapter=new'} prepareFixture={startScene} />,
};

export const ChangedScene: Story = {
  name: 'The crossing changes while the writer reviews it',
  render: () => <PageStory {...manuscriptPreview} path={bookPath + '&chapter=new'} prepareFixture={changedScene} />,
};

export const SavedChapter: Story = {
  name: 'Saved chapter outside the outline',
  play: async ({ canvasElement }) => {
    await openChapter(canvasElement);
  },
};

export const ReturnToChapter: Story = {
  name: 'Resume a chapter after a new sign-in',
  render: () => <ManuscriptPage scenario="returning" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const resume = await canvas.findByRole('button', { name: m.rw_studio_resume() }, { timeout: 15000 });
    await expect(canvas.queryByText(chapter.text)).toBeNull();
    resume.focus();
    await userEvent.keyboard('{Enter}');
    const workspace = await manuscript(canvasElement);
    await expect(await workspace.findByRole('textbox', { name: m.studio_workspace_title() })).toHaveValue(
      chapter.title,
    );
    const editor = await workspace.findByRole('textbox', { name: copy().chapterText }, { timeout: 5000 });
    await waitFor(() => expect(editor).toHaveTextContent(chapter.text));
    await expect(workspace.getByText(copy().pinned)).toBeVisible();
    await expect(workspace.queryByRole('button', { name: copy().reviewAddition })).toBeNull();
    await expect(workspace.queryByRole('button', { name: copy().reviewPin })).toBeNull();
    await expect(documentBar().getByRole('button', { name: m.studio_workspace_save() })).toBeDisabled();

    await userEvent.type(workspace.getByRole('textbox', { name: m.studio_workspace_title() }), ' · II');
    await click(documentBar(), m.studio_workspace_save());
    await click(workspace, copy().reviewPin);
    await click(workspace, copy().pin);
    await expect(await workspace.findByText(m.studio_workspace_organized())).toBeVisible();

    // The next link must open against the new outline, including when the phone sheet mounts after the write.
    const menu = workspace.queryByRole('button', { name: opening.title + ' · ' + m.studio_book_outline_heading() });
    if (menu) await userEvent.click(menu);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('link', { name: /The landing lamps$/ }));
    await waitFor(
      () => {
        expect(canvas.getByRole('textbox', { name: m.studio_workspace_title() })).toHaveValue('The landing lamps');
        expect(canvas.getByRole('textbox', { name: copy().chapterText })).toHaveTextContent('Crossing 2.');
      },
      { timeout: 5000 },
    );
  },
};

async function waitForChapter(canvasElement: HTMLElement, text: string) {
  const editor = await within(canvasElement).findByRole('textbox', { name: copy().chapterText }, { timeout: 10_000 });
  await waitFor(() => expect(editor).toHaveTextContent(text));
}

export const PlacedChapter: Story = {
  name: 'Write a chapter from the outline',
  render: () => <ManuscriptPage scenario="placed" />,
  play: ({ canvasElement }) => waitForChapter(canvasElement, chapter.text),
};

export const ChapterProperties: Story = {
  name: 'Return to writing and recover a missing licence',
  render: () => <ManuscriptPage scenario="placed" />,
  play: async ({ canvasElement }) => {
    await waitForChapter(canvasElement, chapter.text);
    const page = within(canvasElement.ownerDocument.body);
    const title = page.getByRole('textbox', { name: m.studio_workspace_title() }) as HTMLTextAreaElement;
    const body = page.getByRole('textbox', { name: copy().chapterText });
    const licence = { name: m.own_drafts_licence() };
    await expect(page.queryByRole('textbox', licence)).toBeNull();
    await userEvent.click(title);
    title.setSelectionRange(2, 6);
    await openDocumentAction(writingControlsCopy(getLocale()).chapter);
    await userEvent.clear(await page.findByRole('textbox', licence));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(title).toHaveFocus();
      expect([title.selectionStart, title.selectionEnd]).toEqual([2, 6]);
    });
    await click(documentBar(), m.studio_workspace_save());
    const missing = await page.findByRole('textbox', licence);
    await waitFor(() => expect(missing).toHaveFocus());
    await expect(missing).toBeInvalid();
    await expect(body).toHaveTextContent(chapter.text);
  },
};

const longManuscript = prepareManuscript('export-long');
export const LastChapter: Story = {
  name: 'Resume the last of 521 chapters',
  render: () => <PageStory {...manuscriptPreview} path={lastChapterPath} prepareFixture={longManuscript} />,
  play: ({ canvasElement }) => waitForChapter(canvasElement, 'Crossing 521.'),
};

const interruptedOutline = prepareManuscript('export-long', { interruptEarlier: true });
export const EarlierChapters: Story = {
  name: 'Resume browsing earlier chapters after an interrupted read',
  render: () => <PageStory {...manuscriptPreview} path={lastChapterPath} prepareFixture={interruptedOutline} />,
  play: async ({ canvasElement }) => {
    await waitForChapter(canvasElement, 'Crossing 521.');
    const editor = within(canvasElement).getByRole('textbox', { name: copy().chapterText });
    const body = within(canvasElement.ownerDocument.body);
    const expand =
      body.queryByRole('button', { name: m.shell_expand_navigation() }) ??
      body.queryByRole('button', { name: m.shell_open_navigation() });
    if (expand && !body.queryByRole('region', { name: m.studio_book_outline_label() })) await userEvent.click(expand);
    const region = await body.findByRole('region', { name: m.studio_book_outline_label() });
    const list = within(region);
    const current = await list.findByText('Crossing 521');
    const panel = region.querySelector<HTMLElement>('.studio-chapter-scroll')!;
    await expect(current.closest('[aria-current]')).toHaveAttribute('aria-current', 'page');
    await expect(current.getBoundingClientRect().bottom).toBeLessThanOrEqual(panel.getBoundingClientRect().bottom + 1);
    panel.scrollTop = 0;
    await userEvent.click(await list.findByRole('button', { name: writingControlsCopy(getLocale()).retry }));
    await list.findByText('Crossing 501');
    const search = list.getByRole('searchbox');
    await userEvent.type(search, 'Crossing 519');
    await waitFor(() => expect(region.querySelectorAll('[data-chapter-row]')).toHaveLength(1), { timeout: 5000 });
    await expect(list.getByText('Crossing 519')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(search).toHaveFocus();
    await list.findByText('Crossing 501');
    await expect(editor).toHaveTextContent('Crossing 521.');
  },
};

export const ChapterPreview: Story = {
  name: 'Preview unsaved changes',
  play: async ({ canvasElement }) => {
    const workspace = await openChapter(canvasElement);
    const title = workspace.getByRole('textbox', { name: m.studio_workspace_title() });
    await userEvent.type(title, ' · II');
    await click(documentBar(), m.studio_workspace_preview());
    const preview = await workspace.findByRole('region', { name: m.studio_workspace_preview_region() });
    await expect(preview).toHaveTextContent(chapter.title + ' · II');
    await expect(preview).toHaveTextContent(chapter.text);
    await expect(preview).toHaveTextContent(m.studio_workspace_preview_unsaved());
    await expect(workspace.queryByRole('button', { name: copy().reviewAddition })).toBeNull();
  },
};

export const AppendReview: Story = {
  name: 'Add a chapter to the outline',
  play: async ({ canvasElement }) => {
    await reviewAppend(await openChapter(canvasElement));
  },
};

export const ChangedOutline: Story = {
  name: 'Outline changed during review',
  render: () => <ManuscriptPage scenario="changed" />,
  play: async ({ canvasElement }) => {
    const workspace = await openChapter(canvasElement);
    const review = await reviewAppend(workspace);
    await click(review, m.studio_root_append_submit());
    await expect(await workspace.findByRole('alert')).toHaveTextContent(copy().stale);
    await expect(workspace.getByRole('textbox', { name: m.studio_workspace_title() })).toHaveValue(chapter.title);
    await expect(workspace.queryByRole('button', { name: copy().reviewAddition })).toBeNull();
    await expect(workspace.queryByText(m.studio_workspace_organized())).toBeNull();
  },
};

export const PublishOpening: Story = {
  name: 'Confirm publishing the opening',
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    await click(workspace, copy().opening);
    await reviewVisibility(workspace, 'publish');
  },
};

export const ChapterRelease: Story = {
  name: 'Review a chapter release',
  render: () => <ManuscriptPage scenario="release" />,
};

export const NextChapter: Story = {
  name: 'Release 201, keep edits to 42 private',
  render: () => <ManuscriptPage scenario="serial" />,
};

export const ReleaseAudit: Story = {
  name: 'Compare a serial before correcting one placement',
  render: () => <ManuscriptPage scenario="comparison" />,
};

export const SerialDesk: Story = {
  name: 'Sort private drafts and correct one of two placements',
  render: () => <ManuscriptPage scenario="desk" />,
};

const arrangeChapters = prepareManuscript('arrange');
export const ArrangeChapters: Story = {
  name: 'Place saved chapters together in one of two parts with the same name',
  render: () => (
    <PageStory path={bookPath + '&points=publish#manuscript'} {...manuscriptPreview} prepareFixture={arrangeChapters} />
  ),
};

const draftUpdates = prepareManuscript('draft-updates');
export const DraftUpdates: Story = {
  name: 'Update two chapter versions and keep a repeated passage as written',
  render: () => (
    <PageStory path={bookPath + '&points=publish#manuscript'} {...manuscriptPreview} prepareFixture={draftUpdates} />
  ),
};

const movingOutline = prepareManuscript('release-changing');
export const NewOutlineDuringComparison: Story = {
  name: 'Keep comparing when a second writer changes the outline',
  render: () => <PageStory path={bookPath + '&points=publish'} {...manuscriptPreview} prepareFixture={movingOutline} />,
};

export const InterruptedOverview: Story = {
  name: 'Recover the manuscript list before identifying missing chapters',
  render: () => (
    <PageStory
      path={bookPath + '&points=publish#manuscript'}
      {...manuscriptPreview}
      prepareFixture={fixtures.partial}
    />
  ),
};

export const InterruptedComparison: Story = {
  name: 'Resume an interrupted comparison with a hidden placement',
  render: () => (
    <PageStory path={bookPath + '&points=publish'} {...manuscriptPreview} prepareFixture={fixtures.partial} />
  ),
};

export const GamebookRelease: Story = {
  name: 'Choose where the Gamebook starts',
  render: () => <ManuscriptPage scenario="gamebook" />,
};

export const RepeatedGamebookEntry: Story = {
  name: 'Start a gamebook in a reused chapter',
  render: () => <ManuscriptPage scenario="repeated" />,
};

export const ChapterCorrection: Story = {
  name: 'Retry a chapter correction',
  render: () => <ManuscriptPage scenario="correction" />,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const labels = bookReleaseCopy[getLocale()];
    const compare = await canvas.findByRole('button', { name: labels.compare });
    await userEvent.click(compare);
    await expect(await canvas.findByText(/Both tickets were for the midnight boat/)).toBeVisible();
    await expect(canvas.queryByText(/One ticket bore my name/)).toBeNull();
    await userEvent.click(compare);
    await userEvent.click(
      canvas.getByRole('checkbox', { name: m.studio_book_release_chapter({ title: chapter.title }) }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.studio_release_review() }));
    const omitted = await canvas.findByRole('heading', { name: labels.removed });
    await expect(omitted.parentElement).toHaveTextContent('The other bank');
    await expect(canvas.getByRole('button', { name: m.studio_release_publish_chapters() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_move_cancel_review() }));
    await userEvent.click(
      await canvas.findByRole('checkbox', { name: m.studio_book_release_chapter({ title: 'The other bank' }) }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.studio_release_review() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.studio_release_publish_chapters() }));
    const retry = await canvas.findByRole('button', { name: m.studio_workspace_retry() });
    await waitFor(() => expect(retry.closest('[role="alert"]')).toHaveFocus());
    await userEvent.click(retry);
    const published = within(canvas.getByRole('main'));
    const read = await published.findByRole('link', { name: /A ticket for two/ });
    const address = new URL(read.getAttribute('href')!, canvasElement.ownerDocument.baseURI);
    for (const [name, value] of Object.entries(correctionAddress))
      await expect(address.searchParams.get(name)).toBe(value);
    await expect(await published.findByRole('link', { name: /The other bank/ })).toBeVisible();
  },
};

const withdrawalLabel = () => bookReleaseCopy[getLocale()].withdrawNamed.replace('{title}', opening.title);

export const WithdrawalReplaced: Story = {
  name: 'New release during withdrawal',
  render: () => <ManuscriptPage scenario="replaced" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await click(canvas, m.studio_withdraw_review());
    await userEvent.click(await canvas.findByRole('checkbox', { name: withdrawalLabel() }));
    await click(canvas, m.studio_withdraw_action());
    await click(canvas, m.studio_workspace_retry());
    const notice = await canvas.findByText(bookReleaseCopy[getLocale()].replaced);
    await waitFor(() => expect(notice).toHaveFocus());
    const result = within(notice.parentElement!);
    const link = result.getByRole('link', { name: copy().openBook });
    const destination = new URL(link.getAttribute('href')!, canvasElement.ownerDocument.baseURI);
    for (const [name, value] of new URL(bookPath, destination).searchParams)
      await expect(destination.searchParams.get(name)).toBe(value);
    await expect(canvas.queryByText(m.studio_withdraw_done())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.studio_workspace_retry() })).toBeNull();
  },
};

export const SameTitleDifferentEndings: Story = {
  name: 'Same title, different endings',
  render: () => <ManuscriptPage scenario="endings" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await click(canvas, workbenchCopy[getLocale()].publication);
    const labels = bookReleaseCopy[getLocale()];
    await userEvent.click(await canvas.findByRole('button', { name: labels.compareChapters }));
    await expect(await canvas.findByText(chapter.text)).toBeVisible();
    await expect(await canvas.findByText(/We boarded together/)).toBeVisible();
    const placement = (number: number) =>
      canvas.getByRole('checkbox', {
        name: m.studio_book_release_chapter({ title: number.toLocaleString(getLocale()) + '. ' + chapter.title }),
      });
    await userEvent.click(placement(2));
    await expect(placement(1)).not.toBeChecked();
    await expect(placement(2)).toBeChecked();
  },
};

export const OpeningReferences: Story = {
  name: 'Link a new book with the same title',
  parameters: {
    docs: {
      description: {
        story:
          'Link the returned entry, then save. Another editor has saved a different name and reference. Reload the draft and link the same receipt to the newer version.',
      },
    },
  },
  render: () => <ManuscriptPage scenario="references" />,
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    await click(workspace, copy().opening);
    await workspace.findByRole('textbox', { name: copy().title });
    await openDocumentAction(writingControlsCopy(getLocale()).properties);
    const properties = within(canvasElement.ownerDocument.body);
    const input = await properties.findByRole('combobox', { name: m.own_drafts_subjects() });
    await userEvent.type(input, 'Ferry');
    const options = await within(canvasElement.ownerDocument.body).findAllByRole('option');
    await expect(options).toHaveLength(2);
    await userEvent.click(options[1]!);
    const create = properties.getByText(m.studio_opening_subject_create()).closest('a')!;
    // Simulate the separate tab's acknowledgement while keeping the mounted editor in the canvas.
    create.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await userEvent.click(create);
    await expect(create.pathname).toMatch(/\/catalogue\/literary$/);
    await expect(create.search).toBe('');
    returnLiteraryReceipt(author.accountId, newEntry, create.hash);
    await expect(await properties.findByText(m.studio_opening_subject_unavailable())).toBeVisible();
    await click(properties, m.catalogue_retry_loading_result());
    await expect(await properties.findByRole('button', { name: m.studio_opening_subject_link() })).toBeVisible();
    await expect(properties.getByRole('link', { name: new RegExp(opening.title) })).toHaveAttribute(
      'href',
      expect.stringContaining(newEntry),
    );
    await expect(properties.getByRole('button', { name: m.arc_author_subject_review({ count: '1' }) })).toBeVisible();
  },
};

async function shareOpening(canvasElement: HTMLElement) {
  await click(await manuscript(canvasElement), copy().shareOpening);
  const page = within(canvasElement.ownerDocument.body);
  const dialog = within(await page.findByRole('dialog', { name: copy().shareOpening }));
  const link = await dialog.findByRole('textbox', { name: m.book_share_link() });
  await expect(dialog.getByText(opening.title)).toBeVisible();
  await expect(link).toHaveValue(`${location.origin}/${getLocale()}/books/${catalogueId}/read?view=opening`);
  return dialog;
}

export const ShareOpening: Story = {
  name: 'Share the opening during a rename',
  render: () => <ManuscriptPage scenario="update" />,
  play: async ({ canvasElement }) => {
    await shareOpening(canvasElement);
  },
};

export const DiscoverOpening: Story = {
  name: 'List the published title',
  render: () => <ManuscriptPage scenario="discovery" />,
  play: async ({ canvasElement }) => {
    const dialog = await shareOpening(canvasElement);
    const labels = manuscriptDiscoveryCopy[getLocale()];
    const catalogue = await dialog.findByRole('link', { name: (name) => name.includes(labels.catalogue) });
    await expect(new URL(catalogue.getAttribute('href')!, location.origin).searchParams.get('q')).toBe(opening.title);
    await click(dialog, labels.settings);
    await click(dialog, labels.enable);
    await expect(await dialog.findByText(labels.on)).toBeVisible();
    const access = labels.linkAccess(copy().opening, copy().reviewWithdrawal);
    await expect(dialog.getByRole('button', { name: labels.disable })).toHaveAccessibleDescription(access);
    await click(dialog, labels.disable);
    await expect(await dialog.findByText(labels.off + ' ' + labels.explain)).toBeVisible();
    await expect(dialog.getByText(access)).toBeVisible();
    await expect(dialog.getByRole('button', { name: labels.enable })).toBeVisible();
  },
};

export const ShareWithdrawn: Story = {
  name: 'Opening withdrawn before copying',
  render: () => <ManuscriptPage scenario="withdrawn" />,
  play: async ({ canvasElement }) => {
    const dialog = await shareOpening(canvasElement);
    await click(dialog, m.book_share_copy());
    await expect(await dialog.findByText(copy().shareUnavailable)).toBeVisible();
    await expect(dialog.queryByRole('textbox')).toBeNull();
    await expect(dialog.queryByText(opening.title)).toBeNull();
  },
};

export const OpeningUpdate: Story = {
  name: 'Edit a released opening privately',
  parameters: {
    docs: {
      description: {
        story:
          'Open Book opening to review the edited title, date and first Subject. Check the public title before hiding the entire book. The first publication response is lost. Retry to recover the same decision.',
      },
    },
  },
  render: () => <ManuscriptPage scenario="update" />,
};

export const WithdrawRenamedRelease: Story = {
  name: 'Withdraw during a private rename',
  render: () => <ManuscriptPage scenario="update" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await click(await manuscript(canvasElement), copy().opening);
    await canvas.findByText(copy().published);
    await click(documentBar(), copy().close);
    await click(canvas, m.studio_withdraw_review());
    const review = within(await canvas.findByRole('region', { name: m.studio_withdraw_heading() }));
    await expect(canvas.getByRole('heading', { name: m.studio_withdraw_heading() })).toHaveFocus();
    await expect(review.getByRole('heading', { name: opening.title })).toBeVisible();
    await expect(review.getByText('The Last Ferry Home').parentElement).toHaveTextContent(m.studio_revision_current());
    await expect(review.getByText(chapter.title)).toBeVisible();
    await expect(review.getByText(m.arc_activate_withdraw_opening())).toBeVisible();
    const confirm = review.getByRole('button', { name: m.studio_withdraw_action() });
    await expect(confirm).toBeDisabled();
    await userEvent.click(review.getByRole('checkbox', { name: withdrawalLabel() }));
    await expect(confirm).toBeEnabled();
  },
};

export const FirstReferences: Story = {
  name: 'Review the first public references',
  parameters: {
    docs: {
      description: {
        story:
          'Compare two books called The Last Ferry. Retry the missing public name, then cancel to keep the references private or publish the saved opening.',
      },
    },
  },
  render: () => <ManuscriptPage scenario="firstReferences" />,
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    await click(workspace, copy().opening);
    await click(workspace, copy().reviewUpdate);
    const review = within(await workspace.findByRole('region', { name: copy().reviewUpdate }));
    await expect(await review.findByRole('button', { name: copy().referenceRetry })).toBeVisible();
    const links = review.getAllByRole('link', { name: new RegExp(opening.title) });
    await expect(links).toHaveLength(2);
    const ids = [...ferryEntries, newEntry];
    for (const [index, id] of ferryEntries.entries()) {
      await expect(links[index]).toHaveAccessibleName(expect.stringContaining(shortenIdentifier(id, ids)));
      await expect(links[index]).toHaveAttribute('href', expect.stringContaining(id));
    }
    await expect(review.getByText(shortenIdentifier(newEntry, ids))).toBeVisible();
  },
};

export const WithdrawOpening: Story = {
  name: 'Confirm hiding the entire book',
  render: () => <ManuscriptPage scenario="published" />,
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    await click(workspace, copy().opening);
    await expect(await workspace.findByText(copy().published)).toBeVisible();
    await reviewVisibility(workspace, 'withdraw');
  },
};

export const CreateAndPlaceChapter: Story = {
  ...EmptyAuthor,
  name: 'Create a book and place its first chapter',
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const books = await startBook(canvasElement);
    await compose(books, 'book');
    const next = await within(canvasElement).findByRole('button', { name: copy().newChapter }, { timeout: 5000 });
    await expect(books.queryByRole('form', { name: copy().newBook })).toBeNull();
    await userEvent.click(next);
    await within(canvasElement).findByRole('form', { name: copy().newChapter }, { timeout: 5000 });
    const workspace = await manuscript(canvasElement);
    await compose(workspace, 'chapter');
    await expect(await documentBar().findByText(writingControlsCopy(getLocale()).saved)).toBeVisible();
    await expect(workspace.queryByText(m.studio_workspace_organized())).toBeNull();
    await click(await reviewAppend(workspace), m.studio_root_append_submit());
    await expect(await workspace.findByText(m.studio_workspace_organized())).toBeVisible();
    await expect(workspace.getByRole('link', { name: copy().openBook })).toBeVisible();
  },
};

export const OpeningVisibilityRoundTrip: Story = {
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const workspace = await manuscript(canvasElement);
    await click(workspace, copy().opening);
    await click(await reviewVisibility(workspace, 'publish'), copy().publish);
    await expect(await workspace.findByText(copy().published)).toBeVisible();
    await expect(workspace.getByRole('textbox', { name: copy().title })).toHaveValue(opening.title);
    await click(await reviewVisibility(workspace, 'withdraw'), copy().withdraw);
    await expect(await workspace.findByRole('textbox', { name: copy().title })).toHaveValue(opening.title);
    await expect(await documentBar().findByText(copy().withdrawn)).toBeVisible();
    await expect(workspace.queryByText(copy().published)).toBeNull();
  },
};
