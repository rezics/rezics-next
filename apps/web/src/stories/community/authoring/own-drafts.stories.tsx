import { visitedPageName } from '../../support/visited-page-name';
import { fromMarkdown, fromPlainText, withDocumentIds, type DocumentSnapshot } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { sessionQueryKey } from '../../../reader/lifetime/index';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  ownDraftStoryBody,
  ownDraftStoryEntry as entry,
  ownDraftStoryIds,
  ownDraftStoryPage as nativePage,
} from '../../../kernel/fake/own-drafts';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import type { CurrentPost, RevisedPost } from '../../../threads/actions';
import { prepareWriting, type SavedWriting } from '../../../threads/local-writing-draft';
import { OwnDraftsPage } from '../../../threads/own-drafts/page';
import type {
  OwnDraftCommands,
  OwnDraftIdentity,
  OwnDraftLocale,
  OwnDraftLocalWritingReader,
  OwnDraftReader,
} from '../../../threads/own-drafts/model';

const { accountId, threadId, postId, boardId, revisionId, subjectId } = ownDraftStoryIds;
const mediaId = '0192f3a0-6c1e-7b2a-9d4e-000000000009';
const nextRevision = '0192f3a0-6c1e-7b2a-9d4e-000000000008';

/** Illustrative documents using the installed schema; no attachment or identity reads. */
function structuredDraft(source: string): DocumentSnapshot {
  const prose = fromMarkdown(
    [
      `## ${source} / 観測記録`,
      '日本語の本文。 The supplied document language stays separate from the interface.',
      '> A quotation remains a quotation.',
      '- First observation\n- Second observation',
      '1. Inspect both sources\n2. Choose deliberately',
      '[Supplied reference](https://example.test/field-notes)',
      `Before the spoiler. >!${source}: the hidden conclusion.!< After the spoiler.`,
      `\`\`\`typescript\nconst observation = '${'wide-token-'.repeat(24)}';\n  console.log(observation);\n\`\`\``,
    ].join('\n\n'),
    'blocks',
  );
  return {
    ...prose,
    doc: withDocumentIds({
      ...prose.doc,
      content: [
        ...prose.doc.content!,
        {
          type: 'table',
          attrs: { lang: 'ja' },
          content: [
            {
              type: 'tableRow',
              content: ['Direction / 方角', 'Observation / 観測', 'Context / 文脈', 'Status / 状態'].map((text) => ({
                type: 'tableHeader',
                content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
              })),
            },
            {
              type: 'tableRow',
              content: [
                'North / 北',
                'A complete wide table cell with an unbroken value: ' + 'observation'.repeat(12),
                'Keep the original order and all supplied text.',
                'Saved / 保存済み',
              ].map((text) => ({
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
              })),
            },
          ],
        },
        { type: 'image', attrs: { src: mediaId, alt: 'Field notes illustration without a supplied derivative' } },
        {
          type: 'media',
          attrs: { src: mediaId, kind: 'file', caption: 'Field notes attachment; no download presentation supplied' },
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Unresolved supplied mention: ' },
            { type: 'mention', attrs: { accountId } },
          ],
        },
      ],
    }),
  };
}

function examplePost(body: DocumentSnapshot, visibility: 'draft' | 'published' = 'draft') {
  return {
    id: postId,
    threadId,
    revisionId: nextRevision,
    securityRevision: 'illustrative-security-revision',
    route: 0,
    authorId: accountId,
    attribution: { id: accountId, kind: 'actor', displayName: null },
    parentId: null,
    subjectIds: [subjectId],
    boardId,
    visibility,
    sha256: 'a'.repeat(64),
    voteCitation: null,
    body,
    mediaIds: [mediaId],
    availability: 'available',
    licence: 'LicenseRef-rezics-terms',
    createdAt: '2026-10-28T09:42:00.000Z',
    revisedAt: '2026-10-28T10:42:00.000Z',
  } satisfies RevisedPost & CurrentPost;
}

type StoryArgs = {
  scenario:
    | 'ready'
    | 'empty'
    | 'empty-terminal'
    | 'preparing'
    | 'indexing'
    | 'sparse'
    | 'concealed'
    | 'denied'
    | 'conflict'
    | 'uncertain'
    | 'read-only'
    | 'erase-review'
    | 'late-erase'
    | 'long'
    | 'structured-server'
    | 'structured-recovery'
    | 'browser-unknown'
    | 'structured-save'
    | 'structured-publish';
};

const longTitles: Record<OwnDraftLocale, string> = {
  en: 'A carefully saved note with context for a later return',
  de: 'Ein sorgfältig gespeicherter Entwurf mit dem vollständigen Kontext für die spätere Rückkehr',
  es: 'Un borrador guardado con cuidado y todo el contexto para retomarlo más adelante',
  fr: 'Un brouillon soigneusement conservé avec son contexte complet pour une reprise ultérieure',
  ja: 'あとで再開できるよう、必要な文脈とともに保存した下書き',
  ko: '나중에 이어 쓸 수 있도록 필요한 문맥과 함께 저장한 초안',
  'zh-Hans': '为便于之后继续编辑而保留完整上下文的草稿',
  'zh-Hant': '為了之後繼續編輯而保留完整脈絡的草稿',
};

type Move = { removed?: string; finish?: () => void };
function readerFor(scenario: StoryArgs['scenario'], locale: OwnDraftLocale, move: Move): OwnDraftReader {
  const structured = scenario.startsWith('structured-') || scenario === 'browser-unknown';
  let withdrawnId: string | undefined;
  let listed = false;
  return {
    async list(request) {
      if (scenario === 'denied') return 'denied';
      if (scenario === 'empty') return nativePage([]);
      if (scenario === 'empty-terminal')
        return request.cursor ? nativePage([]) : nativePage([entry()], 'ready', 'empty-terminal-cursor');
      if (scenario === 'indexing' && !listed) {
        listed = true;
        return nativePage([entry()], 'preparing');
      }
      if (scenario === 'preparing') return nativePage([entry()], 'preparing');
      if (scenario === 'sparse' && request.cursor) return nativePage([entry({ documentKind: 'reply', title: null })]);
      if (scenario === 'sparse') return nativePage([], 'ready', 'opaque-native-cursor');
      const reviewPost = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
      const reviewThread = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
      const drafts = [
        entry({
          ...(structured ? { mediaIds: [mediaId], language: 'ja', kind: 'review' } : {}),
          title:
            scenario === 'long'
              ? [...Array.from({ length: 4 }, () => longTitles[locale]), 'unbroken'.repeat(16)].join(' · ')
              : 'What changes when the fox learns the sound of footsteps?',
        }),
        entry({
          id: '0192f3a0-6c1e-7b2a-9d4e-000000000007',
          documentKind: 'reply',
          savedAt: '2026-10-26T18:11:00.000Z',
          title: 'Reading The Little Prince in two languages',
          actions: {
            resume: `/v1/accounts/${accountId}/drafts/0192f3a0-6c1e-7b2a-9d4e-000000000007?threadId=${threadId}`,
            edit: null,
            publish: null,
            erase: null,
          },
        }),
        entry({
          id: reviewPost,
          firstPostId: reviewPost,
          threadId: reviewThread,
          kind: 'review',
          savedAt: '2026-10-20T13:25:00.000Z',
          title: 'A desert drawn from memory',
          board: { id: boardId, title: 'Book reviews', realmId: null },
          actions: {
            resume: `/v1/accounts/${accountId}/drafts/${reviewPost}?threadId=${reviewThread}`,
            edit: null,
            publish: null,
            erase: null,
          },
        }),
      ];
      return nativePage(drafts.filter((draft) => draft.id !== withdrawnId && draft.id !== move.removed));
    },
    async resume(request) {
      if (move.finish) requestAnimationFrame(move.finish);
      if (scenario === 'concealed') {
        withdrawnId = request.id;
        return 'concealed';
      }
      const structuredSelection = structured && request.id === postId;
      const selected = entry({ id: request.id, mediaIds: structuredSelection ? [mediaId] : [] });
      return {
        revision: revisionId,
        post: {
          id: request.id,
          threadId: request.threadId,
          parentId: null,
          mediaIds: selected.mediaIds,
          body: structuredSelection
            ? structuredDraft('Server field notes')
            : fromPlainText(
                request.id === postId
                  ? ownDraftStoryBody
                  : request.threadId === threadId
                    ? 'In my edition the narrator calls it a secret. Does yours use the same word?'
                    : 'The watercolours seem spare until the pilot starts describing everything he cannot draw.',
                'blocks',
              ),
        },
      };
    },
  };
}

function commandsFor(scenario: StoryArgs['scenario'], move: Move): OwnDraftCommands {
  return {
    async write(input) {
      if (scenario === 'conflict')
        return {
          ok: false,
          reason: 'stale',
          currentPost: examplePost(fromPlainText('Current native head after another edit', 'blocks')),
        };
      if (scenario === 'structured-save' || scenario === 'structured-publish')
        return { ok: true, post: examplePost(input.body, input.action === 'publish' ? 'published' : 'draft') };
      return { ok: false, reason: 'unavailable' };
    },
    async erase({ postId }) {
      if (scenario === 'late-erase')
        return new Promise<{ ok: true }>((resolve) => {
          move.finish = () => {
            delete move.finish;
            move.removed = postId;
            resolve({ ok: true });
          };
        });
      return { ok: false, reason: 'unavailable' };
    },
    async readback() {
      if (scenario === 'structured-save' || scenario === 'structured-publish')
        return {
          state: 'available',
          revision: nextRevision,
          visibility: scenario === 'structured-publish' ? 'published' : 'draft',
          body: structuredDraft('Current post field notes'),
          mediaIds: [mediaId],
        };
      return 'unavailable';
    },
  };
}

function browserReaderFor(scenario: StoryArgs['scenario']): OwnDraftLocalWritingReader | undefined {
  if (scenario !== 'structured-recovery' && scenario !== 'browser-unknown') return undefined;
  const payload = prepareWriting('Independent browser field notes', structuredDraft('Browser field notes'));
  const writing: SavedWriting = {
    slot: 0,
    actor: accountId,
    scope: { kind: 'thread', boardId, subjects: [subjectId] },
    revision: 'illustrative-browser-revision',
    updated: Date.parse('2026-10-28T10:12:00.000Z'),
    bytes: new TextEncoder().encode(JSON.stringify(payload)).byteLength,
    state: scenario === 'browser-unknown' ? 'unknown' : 'unsent',
    payload,
  };
  return { load: async () => writing };
}

function OwnDraftStory(args: StoryArgs) {
  const [client] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(sessionQueryKey, { state: 'signed-in', subject: accountId, csrfToken: 'draft-story' });
    return client;
  });
  const locale = getLocale();
  const identity: OwnDraftIdentity = {
    accountId,
    authnEpoch: 7,
    callerEpoch: 'story-caller-1',
    locale,
    source: 'content',
    address: '/drafts',
  };
  const move = useMemo<Move>(() => ({}), [locale, args.scenario]);
  const reader = useMemo(() => readerFor(args.scenario, locale, move), [locale, args.scenario, move]);
  const commands = useMemo(
    () => (args.scenario === 'read-only' ? undefined : commandsFor(args.scenario, move)),
    [args.scenario, move],
  );
  const localWritingReader = useMemo(() => browserReaderFor(args.scenario), [args.scenario]);
  return (
    <main className="min-w-0 px-4 py-5 sm:px-6">
      <QueryClientProvider client={client}>
        <OwnDraftsPage
          identity={identity}
          active
          reader={reader}
          {...(commands ? { commands } : {})}
          {...(localWritingReader ? { localWritingReader } : {})}
        />
      </QueryClientProvider>
    </main>
  );
}

const meta = {
  title: 'Community/Authoring/Own Drafts',
  id: 'threads-own-drafts',
  component: OwnDraftStory,
  args: { scenario: 'ready' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Private draft inspection with a synthetic signed-in account. Saves, publication and subsequent reads are simulated independently.',
      },
    },
  },
} satisfies Meta<typeof OwnDraftStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};
export const FindAndResume: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const field = () => view.findByRole('searchbox', { name: m.rwdraftfind_label() });
    const search = await field();
    const address = window.location.href;
    await userEvent.type(search, 'Everyday');
    await expect(view.getAllByRole('listitem')).toHaveLength(2);
    await userEvent.keyboard('  FOX');
    const row = view.getByRole('listitem');
    await expect(row).toHaveTextContent('What changes when the fox learns the sound of footsteps?');
    await userEvent.keyboard('{Enter}');
    await expect(within(row).getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus();
    await expect(view.queryByRole('article')).not.toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('article')).toHaveTextContent(ownDraftStoryBody);
    await userEvent.click(view.getByRole('button', { name: m.own_drafts_return() }));
    const restored = await field();
    await expect(restored).toHaveValue('Everyday  FOX');
    await waitFor(() => expect(view.getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus());
    await userEvent.clear(restored);
    await userEvent.type(restored, 'translation say why');
    await expect(view.getByText(m.rwdraftfind_no_match({ total: 3 }))).toBeVisible();
    await expect(view.queryByText(m.own_drafts_empty())).not.toBeInTheDocument();
    await expect(view.queryByRole('listitem')).not.toBeInTheDocument();
    await userEvent.click(view.getByRole('button', { name: m.rwdraftfind_clear() }));
    await expect(restored).toHaveFocus();
    await expect(view.getAllByRole('listitem')).toHaveLength(3);
    await userEvent.keyboard('reviews');
    await expect(view.getByRole('listitem')).toHaveTextContent('A desert drawn from memory');
    await userEvent.keyboard('{Escape}');
    await expect(restored).toHaveValue('');
    await expect(window.location.href).toBe(address);
  },
};
export const InitialEmpty: Story = { args: { scenario: 'empty' } };
export const EmptyTerminalReturn: Story = {
  args: { scenario: 'empty-terminal' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const search = { name: m.rwdraftfind_label() };
    await userEvent.type(await view.findByRole('searchbox', search), 'fox');
    await userEvent.click(await view.findByRole('button', { name: visitedPageName('next') }));
    await expect(view.findByText(m.own_drafts_empty_page())).resolves.toBeVisible();
    await expect(view.queryByRole('searchbox', search)).not.toBeInTheDocument();
    await expect(view.findByRole('button', { name: visitedPageName('previous') })).resolves.toBeVisible();
    await userEvent.click(view.getByRole('button', { name: visitedPageName('previous') }));
    await expect(await view.findByRole('searchbox', search)).toHaveValue('');
  },
};
export const PreparingWithRows: Story = { args: { scenario: 'preparing' } };
export const IndexingDrafts: Story = { args: { scenario: 'indexing' } };
export const SparseContinuation: Story = { args: { scenario: 'sparse' } };
export const SelectedUnavailable: Story = {
  args: { scenario: 'concealed' },
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const search = { name: m.rwdraftfind_label() };
    await userEvent.type(await view.findByRole('searchbox', search), 'fox{Enter}');
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText(m.own_drafts_selection_unavailable())).toBeVisible();
    await expect(view.queryByRole('article')).not.toBeInTheDocument();
    await expect(await view.findByRole('searchbox', search)).toHaveValue('fox');
    await expect(view.getByText(m.rwdraftfind_no_match({ total: 2 }))).toBeVisible();
    await expect(view.queryByRole('listitem')).toBeNull();
    await expect(view.queryByText(/sound of footsteps/)).not.toBeInTheDocument();
    await expect(view.getByRole('heading', { name: m.own_drafts_title() })).toHaveFocus();
    await expect(view.queryByText(m.own_drafts_unavailable())).not.toBeInTheDocument();
  },
};
export const Denied: Story = { args: { scenario: 'denied' } };
export const ReadOnlyWithoutCsrf: Story = {
  args: { scenario: 'read-only' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click((await view.findAllByRole('button', { name: m.own_drafts_inspect() }))[0]!);
    await expect(view.findByRole('article')).resolves.toBeVisible();
    await expect(view.queryByRole('button', { name: m.own_drafts_use_server() })).not.toBeInTheDocument();
  },
};
export const LongTitle: Story = { args: { scenario: 'long' } };

const selectDraft: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const view = within(canvasElement);
  const inspect = await view.findAllByRole('button', { name: m.own_drafts_inspect() });
  inspect[0]!.focus();
  await userEvent.keyboard('{Enter}');
  const body = await view.findByRole('article');
  await expect(body).toHaveTextContent(ownDraftStoryBody);
  await expect(view.getByRole('heading', { level: 1 })).toHaveFocus();
};

export const Selected: Story = { play: selectDraft };
const inspectSubjectByKeyboard: NonNullable<Story['play']> = async (context) => {
  await selectDraft(context);
  const view = within(context.canvasElement);
  const summary = view.getByText(m.own_drafts_edit_context());
  summary.focus();
  await userEvent.keyboard('{Enter}');
  const link = await view.findByRole('link', {
    name: (name) => name.includes(m.own_drafts_inspect_subject()),
  });
  await expect(link).toHaveAttribute('href', subjectHref({ id: subjectId, label: '' }, getLocale()).href);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noreferrer');
  link.focus();
  await userEvent.keyboard('{Enter}');
  await expect(view.getByRole('article')).toHaveTextContent(ownDraftStoryBody);
  await expect(view.getByRole('heading', { level: 1 })).toBeVisible();
};

export const SelectedSubjectKeyboard: Story = {
  play: inspectSubjectByKeyboard,
};

export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click((await view.findAllByRole('button', { name: m.own_drafts_inspect() }))[0]!);
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_use_server() }));
    await userEvent.click(await view.findByRole('button', { name: m.thread_edit_save() }));
    await userEvent.click(await view.findByRole('button', { name: m.thread_edit_review_current() }));
    await expect(view.getByRole('alertdialog')).toHaveTextContent('Current native head after another edit');
  },
};
export const UncertainCommand: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click((await view.findAllByRole('button', { name: m.own_drafts_inspect() }))[0]!);
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_use_server() }));
    await userEvent.click(await view.findByRole('button', { name: m.thread_edit_save() }));
    const retry = await view.findByRole('button', { name: m.thread_recovery_retry_original() });
    await expect(view.getByText(m.own_drafts_editor_uncertain())).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.thread_recovery_working() }));
    const editor = view.getByRole('textbox', { name: m.own_drafts_body_heading() });
    await userEvent.type(editor, ' Extra question.');
    await waitFor(() => expect(view.getByText(m.own_drafts_editor_later())).toBeVisible());
    await userEvent.click(retry);
    await waitFor(() => expect(retry).toBeEnabled());
    await expect(editor).toHaveTextContent('Extra question.');
    await expect(view.getByText(m.own_drafts_editor_later())).toBeVisible();
  },
};
export const EraseReview: Story = {
  args: { scenario: 'erase-review' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click((await view.findAllByRole('button', { name: m.own_drafts_inspect() }))[0]!);
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_erase() }));
    await expect(view.getByRole('alertdialog')).toHaveTextContent(m.own_drafts_erase_review());
  },
};

export const LaterInspection: Story = {
  args: { scenario: 'late-erase' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const rows = () => view.findAllByRole('button', { name: m.own_drafts_inspect() });
    await userEvent.click((await rows())[0]!);
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_erase() }));
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_erase_confirm() }));
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_return() }));
    await userEvent.click((await rows())[2]!);
    await expect(await view.findByText(m.own_drafts_ack_erase())).toBeVisible();
    await expect(view.getByRole('heading', { level: 1 })).toHaveTextContent('A desert drawn from memory');
    await expect(view.getByRole('link', { name: m.trash_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings#trash`,
    );
    await expect(await view.findByText(/watercolours seem spare/)).toBeVisible();
  },
};

const returnFromUnknownErase: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const view = within(canvasElement);
  await userEvent.click((await view.findAllByRole('button', { name: m.own_drafts_inspect() }))[0]!);
  await userEvent.click(await view.findByRole('button', { name: m.own_drafts_erase() }));
  await userEvent.click(await view.findByRole('button', { name: m.own_drafts_erase_confirm() }));
  await view.findByRole('button', { name: m.own_drafts_retry_erase() });
  await userEvent.click(await view.findByRole('button', { name: m.own_drafts_return() }));
  await expect(view.getByRole('button', { name: m.own_drafts_retry_erase() })).toBeVisible();
};
export const EraseRecovery: Story = { play: returnFromUnknownErase };

const inspectStructured: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const main = within(canvasElement).getByRole('main');
  const view = within(main);
  await userEvent.click((await view.findAllByRole('button', { name: m.own_drafts_inspect() }))[0]!);
  const server = within(await view.findByRole('article', { name: m.own_drafts_server_source() }));
  const heading = server.getByRole('heading', { name: 'Server field notes / 観測記録' });
  await expect(heading).toHaveAttribute('id');
  await expect(server.getByRole('table')).toBeVisible();
  await expect(server.getByText('First observation')).toBeVisible();
  await expect(server.getByText('A quotation remains a quotation.')).toBeVisible();
  await expect(server.getByRole('link', { name: 'Supplied reference' })).toHaveAttribute(
    'href',
    'https://example.test/field-notes',
  );
  await expect(
    server.getByRole('img', { name: 'Field notes illustration without a supplied derivative' }),
  ).toHaveTextContent(m.content_edition_image_unavailable());
  await expect(server.getByRole('button', { name: m.wide_document_code_inspect() })).toBeVisible();
  await expect(view.getByRole('heading', { level: 1 })).toHaveFocus();
};

export const StructuredServer: Story = {
  args: { scenario: 'structured-server' },
  play: inspectStructured,
};
const compareStructured: NonNullable<Story['play']> = async (context) => {
  await inspectStructured(context);
  const view = within(context.canvasElement);
  const browser = within(await view.findByRole('region', { name: m.own_drafts_browser_source() }));
  await expect(view.getByRole('heading', { name: m.own_drafts_choose_body() })).toBeVisible();
  const heading = browser.getByRole('heading', { name: 'Browser field notes / 観測記録' });
  await expect(heading).toHaveAttribute('id');
  await expect(heading.id).not.toBe(view.getByRole('heading', { name: 'Server field notes / 観測記録' }).id);
  await expect(browser.getByRole('table')).toBeVisible();
  await expect(browser.getByText(m.thread_draft_attachments())).toBeVisible();
  await expect(view.queryByRole('textbox')).not.toBeInTheDocument();
};
export const StructuredComparison: Story = {
  args: { scenario: 'structured-recovery' },
  play: compareStructured,
};
export const StructuredRecovery: Story = {
  args: { scenario: 'structured-recovery' },
  play: async (context) => {
    await compareStructured(context);
    const view = within(context.canvasElement);
    const browser = within(view.getByRole('region', { name: m.own_drafts_browser_source() }));
    const reveal = browser.getByRole('button', { name: m.thread_reveal_spoiler() });
    reveal.focus();
    await userEvent.keyboard('{Enter}');
    await expect(browser.getByText('Browser field notes: the hidden conclusion.')).toBeVisible();
    await expect(view.getByRole('article').querySelector('[aria-expanded="false"]')).not.toBeNull();
    await userEvent.click(browser.getByRole('button', { name: m.own_drafts_use_browser() }));
    await expect(view.queryByRole('heading', { name: 'Server field notes / 観測記録' })).not.toBeInTheDocument();
    await expect(context.canvasElement.querySelector('[role="textbox"].ProseMirror')).toHaveTextContent(
      'Browser field notes / 観測記録',
    );
  },
};
export const BrowserUnknown: Story = {
  args: { scenario: 'browser-unknown' },
  play: async (context) => {
    await inspectStructured(context);
    const view = within(context.canvasElement);
    await expect(view.getByText(m.thread_draft_unknown())).toBeVisible();
    await expect(view.getByRole('button', { name: m.own_drafts_use_browser() })).toBeDisabled();
    await expect(view.getByRole('heading', { name: 'Browser field notes / 観測記録' })).toBeVisible();
  },
};

const readStructured: NonNullable<Story['play']> = async (context) => {
  await inspectStructured(context);
  const view = within(context.canvasElement);
  await userEvent.click(view.getByRole('button', { name: m.own_drafts_use_server() }));
  await userEvent.click(
    await view.findByRole('button', {
      name: context.args.scenario === 'structured-publish' ? m.own_drafts_publish() : m.thread_edit_save(),
    }),
  );
  await expect(view.queryByRole('heading', { name: 'Current post field notes / 観測記録' })).not.toBeInTheDocument();
  const readback = within(await view.findByRole('article', { name: m.own_drafts_readback_heading() }));
  await expect(view.queryByRole('button', { name: m.own_drafts_readback() })).toBeNull();
  await expect(view.queryByRole('button', { name: m.own_drafts_return() })).toBeNull();
  await expect(readback.queryByText('Current post field notes / 観測記録')).toBeNull();
  await userEvent.click(readback.getByText(m.own_drafts_show_current()));
  await expect(await readback.findByRole('heading', { name: 'Current post field notes / 観測記録' })).toBeVisible();
  await expect(readback.getByRole('table')).toBeVisible();
  await expect(readback.getByRole('button', { name: m.thread_reveal_spoiler() })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(view.getByText(m.own_drafts_submitted_context())).toBeVisible();
  if (context.args.scenario === 'structured-publish') {
    await expect(view.getByRole('link', { name: m.board_feed_open_thread() })).toHaveAttribute(
      'href',
      `/${getLocale()}/threads/${threadId}?post=${postId}#post-${postId}`,
    );
  } else {
    await expect(view.queryByRole('link', { name: m.board_feed_open_thread() })).toBeNull();
  }
};

export const StructuredSaveReadback: Story = {
  args: { scenario: 'structured-save' },
  play: readStructured,
};
export const StructuredPublishedReadback: Story = {
  args: { scenario: 'structured-publish' },
  play: readStructured,
};
