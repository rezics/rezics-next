import { visitedPageName } from '../../support/visited-page-name';
import { writingControlsCopy } from '../../../studio/writing-controls-copy';
import { chooseSelectOptionByName } from '../../support/select-option';
import { draftChoices } from './draft-choices';
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { editionDocumentDigest } from '../../../content-editions/edition-model';
import { StudioWorkspace } from '../../../studio';
import type {
  ArticleReviewSnapshot,
  DraftSave,
  NativeDraftCreate,
  PublicationRecord,
  PublicationReview,
  StudioInput,
  StudioPort,
  StudioResult,
  StudioSelection,
} from '../../../studio/contract';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { workbenchCopy } from '../../../studio/workbench-copy';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

type Scenario =
  | 'populated'
  | 'empty'
  | 'creation-review'
  | 'acknowledged-publication'
  | 'unavailable-retry'
  | 'uncertain-intent';
type Prepared = Readonly<{ input: StudioInput; port: StudioPort }>;
const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const secondPostId = '0192f3a0-6c1e-7b2a-9d4e-000000000022';
const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000023';
const firstRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000024';
const publishedRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000025';
const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000026';
const boardId = '0192f3a0-6c1e-7b2a-9d4e-000000000027';
const licence = 'LicenseRef-rezics-terms';
const sampleBody = fromPlainText(
  'A private opening draft with its destination, licence and saved body held together for exact review.',
  'blocks',
  () => 'first-private-paragraph',
) as DocumentSnapshot;
const ok = <T,>(value: T): StudioResult<T> => ({ ok: true, value });
const failed = (kind: 'unavailable' | 'uncertain'): StudioResult<never> => ({
  ok: false,
  error: {
    kind,
    message:
      kind === 'uncertain'
        ? 'The result is not known yet. Retry the same operation.'
        : 'This page is unavailable. Try again.',
  },
});

async function makeSelection(
  input: Readonly<{
    postId?: string;
    revisionId?: string;
    title?: string;
    body?: DocumentSnapshot;
    visibility?: 'draft' | 'published';
    permissions?: StudioSelection['permissions'];
    native?: StudioSelection['native'];
  }> = {},
): Promise<StudioSelection> {
  const body = input.body ?? sampleBody;
  return {
    revision: {
      exact: {
        postId: input.postId ?? postId,
        revisionId: input.revisionId ?? firstRevisionId,
        sha256: await editionDocumentDigest(body),
      },
      title: input.title ?? 'A private opening',
      body,
      mediaIds: [],
      savedAt: '2026-11-12T02:00:00.000Z',
    },
    visibility: input.visibility ?? 'draft',
    native: input.native ?? { threadId, boardId, licence, subjectIds: [] },
    permissions: input.permissions ?? { edit: true, publish: true },
  };
}

async function prepare(scenario: Scenario): Promise<Prepared> {
  const locale = getLocale();
  let current: StudioSelection | null = scenario === 'acknowledged-publication' ? await makeSelection() : null;
  let documents =
    scenario === 'populated' || scenario === 'acknowledged-publication'
      ? [
          {
            postId,
            title: 'A private opening',
            revisionId: firstRevisionId,
            updatedAt: '2026-11-12T02:00:00.000Z',
            state: 'draft' as const,
          },
          {
            postId: secondPostId,
            title: 'A second private note',
            revisionId: firstRevisionId,
            updatedAt: '2026-11-11T02:00:00.000Z',
            state: 'draft' as const,
          },
        ]
      : [];
  let createCalls = 0;
  let pageCalls = 0;
  const port: StudioPort = {
    draftDeviceAccount: () => accountId,
    isCurrent: () => true,
    async documents({ cursor }) {
      if (scenario === 'unavailable-retry') {
        if (cursor === null) return ok({ items: [], nextCursor: 'opaque/+drafts?next' });
        if (cursor !== 'opaque/+drafts?next' || ++pageCalls === 1) return failed('unavailable');
      }
      return ok({ items: documents, nextCursor: null });
    },
    async open({ postId: selectedId }) {
      const title = documents.find((row) => row.postId === selectedId)?.title;
      current = await makeSelection({
        postId: selectedId,
        ...(title === undefined ? {} : { title }),
      });
      return ok(current);
    },
    async createDraft() {
      return failed('unavailable');
    },
    async createNativeDraft(command: NativeDraftCreate & { idempotencyKey: string }) {
      createCalls++;
      if (scenario === 'uncertain-intent' && createCalls === 1) return failed('uncertain');
      current = await makeSelection({
        title: command.title,
        body: command.body,
        native: {
          threadId,
          boardId: command.placeId === PAGE_GLOBAL_CONTEXT ? boardId : command.placeId,
          licence: command.licence,
          subjectIds: command.subjectIds,
        },
      });
      documents = [
        {
          postId: current.revision.exact.postId,
          title: current.revision.title,
          revisionId: current.revision.exact.revisionId,
          updatedAt: current.revision.savedAt,
          state: 'draft' as const,
        },
        ...documents,
      ].slice(0, 20);
      return ok(current);
    },
    async saveDraft(command: DraftSave) {
      current = await makeSelection({
        postId: command.postId,
        revisionId: publishedRevisionId,
        title: command.title,
        body: command.body,
        native: command.native
          ? {
              threadId,
              boardId: command.native.boardId,
              licence: command.native.licence,
              subjectIds: command.native.subjectIds,
            }
          : current?.native,
      });
      return ok(current);
    },
    async versions() {
      return ok({
        items: current
          ? [{ exact: current.revision.exact, title: current.revision.title, savedAt: current.revision.savedAt }]
          : [],
        nextCursor: null,
      });
    },
    async revision() {
      return current ? ok(current.revision) : failed('unavailable');
    },
    async reviewPublication({ target }) {
      if (!current || target.kind !== 'article') return failed('unavailable');
      const articleSnapshot: ArticleReviewSnapshot = {
        boardId: current.native!.boardId,
        licence: current.native!.licence,
        subjectIds: [...current.native!.subjectIds],
        mediaIds: [...current.revision.mediaIds],
        body: structuredClone(current.revision.body),
      };
      const review: PublicationReview = {
        reviewId: '',
        authority: 'local',
        target: structuredClone(target),
        expectedPublicationRevision: null,
        expiresAt: '9999-12-31T23:59:59.999Z',
        bookOutline: null,
        entries: [{ occurrenceId: null, title: current.revision.title, document: current.revision.exact }],
        notices: [],
        articleSnapshot,
      };
      return ok(review);
    },
    async publish({ review }) {
      if (!review.articleSnapshot || review.target.kind !== 'article') return failed('unavailable');
      current = await makeSelection({
        revisionId: publishedRevisionId,
        title: review.entries[0]!.title,
        body: review.articleSnapshot.body,
        visibility: 'published',
        permissions: { edit: false, publish: false },
        native: {
          threadId,
          boardId: review.articleSnapshot.boardId,
          licence: review.articleSnapshot.licence,
          subjectIds: review.articleSnapshot.subjectIds,
        },
      });
      const record: PublicationRecord = {
        publicationId: `post:${current.revision.exact.postId}`,
        revision: publishedRevisionId,
        publishedAt: null,
        state: 'published',
        entries: [{ occurrenceId: null, title: current.revision.title, document: current.revision.exact }],
        readbackSelection: current,
      };
      return ok(record);
    },
    async publications() {
      return ok({ items: [], nextCursor: null });
    },
  };
  const input: StudioInput = {
    visitKey: `studio-native-drafts-${scenario}`,
    projectId: accountId,
    title: m.own_drafts_title({}, { locale }),
    profile: { kind: 'articles', seriesTitle: null },
    documents: {
      items: documents,
      nextCursor: scenario === 'unavailable-retry' ? 'opaque/+drafts?next' : null,
    },
    ...(current ? { initialSelection: current } : {}),
    publications: { items: [], nextCursor: null },
    canCreateDraft: true,
    nativeDrafts: true,
    canPublish: true,
  };
  return { input, port };
}

function NativeDraftIllustration({ scenario }: { scenario: Scenario }) {
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  useEffect(() => {
    let current = true;
    void prepare(scenario).then((value) => {
      if (current) setPrepared(value);
    });
    return () => {
      current = false;
    };
  }, [scenario]);
  return prepared ? (
    <StudioWorkspace
      draftChoices={draftChoices}
      {...prepared}
      articlePresentation={(review) =>
        review.articleSnapshot?.boardId === boardId ? { destinationLabel: m.ctxw_global() } : {}
      }
    />
  ) : (
    <p role="status">Preparing the supplied account draft illustration…</p>
  );
}

const inShell: Decorator<{ scenario: Scenario }> = (Story) => (
  <PatternStory path="/studio" visitor="Signed In">
    <AppShell>
      <Story />
    </AppShell>
  </PatternStory>
);

const meta = {
  title: 'Studio/Drafts and articles/Saved drafts',
  id: 'studio-native-drafts',
  component: NativeDraftIllustration,
  args: { scenario: 'populated' },
  argTypes: { scenario: { control: false } },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative, supplied Studio outcomes only; no native recordings are available in this worktree. Review every state with Storybook’s en, zh-Hant, zh-Hans, ja, ko, de, fr and es locale globals, light and dark themes, and phone390/desktop1280 viewports. The keyboard stories check draft selection through Shell and skipping to the draft actions. Native authorization, browser geometry and end-to-end acceptance remain verifier work.',
      },
    },
  },
} satisfies Meta<typeof NativeDraftIllustration>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openDraftNavigation(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body);
  const trigger = page.queryByRole('button', { name: m.shell_open_navigation() });
  if (trigger && trigger.getAttribute('aria-expanded') !== 'true') await userEvent.click(trigger);
}

export const Populated: Story = { args: { scenario: 'populated' } };
export const Empty: Story = { args: { scenario: 'empty' } };

async function previewWorkingDraft(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: workbenchCopy[getLocale()].newDraft }));
  const form = within(await canvas.findByRole('form', { name: m.studio_account_create() }));
  await userEvent.click(form.getByRole('button', { name: writingControlsCopy(getLocale()).properties }));
  await userEvent.click(form.getByRole('button', { name: m.realm_picker_choose() }));
  const picker = within(canvasElement.ownerDocument.body);
  await userEvent.click(
    await picker.findByRole('button', {
      name: (name) => name.endsWith([m.library_window_number({ page: 2 }), m.realm_picker_browse()].join(' · ')),
    }),
  );
  await chooseSelectOptionByName(await picker.findByRole('combobox', { name: m.realm_picker_browse() }), /^Fiction\b/);
  await userEvent.click(picker.getByRole('button', { name: m.home_realm_select() }));
  await userEvent.click(form.getByRole('button', { name: writingControlsCopy(getLocale()).properties }));
  await userEvent.type(form.getByRole('textbox', { name: m.studio_account_title() }), 'Before the first save');
  const editor = form.getByRole('textbox', { name: m.studio_account_body() });
  const clipboardData = new DataTransfer();
  clipboardData.setData(
    'text/html',
    '<h2>Wide content and sources</h2><p>A <strong>working</strong> opening with a <a href="https://example.org/source">source</a>.</p><table><tbody><tr><th><p>Chapter</p></th><th><p>Reading notes</p></th></tr><tr><td><p>Opening</p></td><td><p>A wide working table before the first save.</p></td></tr></tbody></table><pre><code>const workingDraft = { saved: false, reviewed: true };</code></pre>',
  );
  editor.focus();
  editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  await waitFor(() => expect(form.getByRole('button', { name: m.studio_workspace_preview() })).toBeEnabled());
  await userEvent.click(form.getByRole('button', { name: m.studio_workspace_preview() }));
  await expect(form.getByText(m.studio_workspace_preview_unsaved())).toBeVisible();
  return { form, editor };
}

export const RichWorkingPreview: Story = {
  args: { scenario: 'creation-review' },
  decorators: [inShell],
  play: async ({ canvasElement }) => {
    const { form } = await previewWorkingDraft(canvasElement);
    await expect(form.getByRole('heading', { name: 'Wide content and sources' })).toBeVisible();
    await expect(form.getByRole('button', { name: m.wide_document_table_inspect() })).toBeVisible();
    await expect(form.getByRole('button', { name: m.wide_document_code_inspect() })).toBeVisible();
  },
};

export const WorkingReferences: Story = {
  args: { scenario: 'creation-review' },
  decorators: [inShell],
  play: async ({ canvasElement }) => {
    const { form } = await previewWorkingDraft(canvasElement);
    await userEvent.click(form.getByRole('button', { name: m.post_references_title() }));
    const dialog = within(await within(document.body).findByRole('dialog', { name: m.post_references_title() }));
    await userEvent.click(
      dialog.getByRole('button', { name: m.post_references_entry({ number: 1, label: 'source' }) }),
    );
    await expect(dialog.getByRole('textbox', { name: m.post_references_destination() })).toHaveValue(
      'https://example.org/source',
    );
  },
};

export const ReturnFromWideInspection: Story = {
  args: { scenario: 'creation-review' },
  decorators: [inShell],
  play: async ({ canvasElement }) => {
    const { form, editor } = await previewWorkingDraft(canvasElement);
    await userEvent.click(form.getByRole('button', { name: m.wide_document_code_inspect() }));
    const inspector = await within(document.body).findByRole('dialog', { name: m.wide_document_code_title() });
    const dialog = within(inspector);
    await expect(inspector.querySelector('pre')?.textContent).toContain('const workingDraft');
    await userEvent.click(dialog.getByRole('button', { name: m.wide_document_inspector_close() }));
    await userEvent.click(form.getByRole('button', { name: m.studio_workspace_write() }));
    await expect(form.getByRole('textbox', { name: m.studio_account_body() })).toBe(editor);
    await expect(form.getByRole('button', { name: m.editor_undo() })).toBeEnabled();
  },
};

export const CreationAndReview: Story = {
  args: { scenario: 'creation-review' },
  decorators: [inShell],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    await userEvent.click(canvas.getByRole('button', { name: workbenchCopy[locale].newDraft }));
    await userEvent.click(await canvas.findByRole('textbox', { name: m.studio_account_title({}, { locale }) }));
    await userEvent.paste('Why does the fox ask the prince to come back at the same time?');
    await userEvent.click(await canvas.findByRole('textbox', { name: m.studio_account_body({}, { locale }) }));
    await userEvent.paste('In my copy, the fox calls it a rite. What does your translation say?');
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: m.studio_account_create({}, { locale }) })).toBeEnabled(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.studio_account_create({}, { locale }) }));
    await canvas.findByRole('textbox', { name: m.studio_workspace_article_document() });
    await userEvent.click(canvas.getByRole('button', { name: workbenchCopy[getLocale()].publication }));
    await userEvent.click(canvas.getByRole('button', { name: m.studio_release_review() }));
    await canvas.findByRole('checkbox');
    const review = within(canvas.getByRole('region', { name: m.studio_release_review_label() }));
    await expect(review.getByText(m.ctxw_global())).toBeVisible();
    await expect(
      review.getByRole('heading', { name: 'Why does the fox ask the prince to come back at the same time?' }),
    ).toBeVisible();
  },
};

export const AcknowledgedPublication: Story = {
  args: { scenario: 'acknowledged-publication' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.studio_release_region() }));
    await expect(canvas.queryByRole('checkbox', { name: m.studio_account_confirm() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.studio_release_review() }));
    const confirmation = await canvas.findByRole('checkbox');
    await userEvent.click(confirmation);
    await userEvent.click(canvas.getByRole('button', { name: m.studio_release_publish_article() }));
    const acknowledged = within(await canvas.findByRole('region', { name: m.studio_article_acknowledged() }));
    const article = within(acknowledged.getByRole('article', { name: 'A private opening' }));
    await expect(article.getByRole('status')).toHaveTextContent(m.studio_account_published());
  },
};

export const UnavailableRetry: Story = {
  args: { scenario: 'unavailable-retry' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openDraftNavigation(canvasElement);
    const next = await canvas.findByRole('button', { name: visitedPageName(2) });
    next.focus();
    await userEvent.keyboard('{Enter}');
    const retry = await canvas.findByRole('button', { name: m.own_drafts_retry() });
    await waitFor(() => expect(retry).toHaveFocus());
    await expect(next.closest('nav')?.querySelector('[aria-current="page"]')).toHaveTextContent('1');
    await userEvent.keyboard('{Enter}');
    const first = await canvas.findByRole('button', { name: visitedPageName(1) });
    const drafts = within(first.closest('section')!);
    await expect(drafts.getByText(m.studio_workspace_empty_page())).toBeVisible();
    await expect(drafts.getByRole('heading')).toHaveFocus();
    await userEvent.click(first);
    await expect(await canvas.findByRole('button', { name: visitedPageName(2) })).toBeVisible();
  },
};

export const UncertainIntent: Story = {
  args: { scenario: 'uncertain-intent' },
  decorators: [inShell],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    await userEvent.click(canvas.getByRole('button', { name: workbenchCopy[locale].newDraft }));
    await userEvent.click(await canvas.findByRole('button', { name: writingControlsCopy(getLocale()).properties }));
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_picker_choose() }));
    const picker = within(canvasElement.ownerDocument.body);
    await userEvent.type(await picker.findByRole('textbox', { name: m.realm_picker_input() }), 'fiction{Enter}');
    await userEvent.click(await picker.findByRole('button', { name: m.home_realm_select() }));
    await userEvent.type(
      await canvas.findByRole('textbox', { name: m.studio_account_title({}, { locale }) }),
      'A response was lost',
    );
    await userEvent.type(
      await canvas.findByRole('textbox', { name: m.studio_account_body({}, { locale }) }),
      'Retry must send the same private create intent.',
    );
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: m.studio_account_create({}, { locale }) })).toBeEnabled(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.studio_account_create({}, { locale }) }));
    await userEvent.click(await canvas.findByRole('button', { name: m.studio_native_retry() }));
    await canvas.findByRole('textbox', { name: m.studio_workspace_article_document() });
  },
};

export const ChooseDraftFromNavigation: Story = {
  tags: ['interaction'],
  parameters: { __id: 'studio-native-drafts--phone-keyboard-recovery' },
  decorators: [inShell],
  args: { scenario: 'populated' },
  globals: { locale: 'ja' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menu = canvas.queryByRole('button', { name: m.shell_open_navigation() });
    const navigation = menu ?? canvas.queryByRole('button', { name: m.shell_expand_navigation() });
    if (navigation) {
      navigation.focus();
      await expect(navigation).toHaveFocus();
      await userEvent.keyboard('{Enter}');
    }
    const page = within(canvasElement.ownerDocument.body);
    const draft = await page.findByRole('button', {
      name: `A private opening ${m.studio_workspace_private_draft()}`,
    });
    draft.focus();
    await expect(draft).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('textbox', { name: m.studio_workspace_article_document() });
    await expect(canvas.getByRole('heading', { name: 'A private opening' })).toHaveFocus();
    if (menu) await expect(draft).not.toBeVisible();
  },
};

export const SkipToDraftActions: Story = {
  tags: ['interaction'],
  parameters: { __id: 'studio-native-drafts--desktop-keyboard-recovery' },
  decorators: [inShell],
  args: { scenario: 'populated' },
  globals: { locale: 'de' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openDraftNavigation(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: `A private opening ${m.studio_workspace_private_draft()}` }),
    );
    await canvas.findByRole('textbox', { name: m.studio_workspace_article_document() });
    await userEvent.type(canvas.getByRole('textbox', { name: m.studio_workspace_title() }), '!');
    canvas.getByRole('link', { name: m.studio_workspace_skip() }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.studio_workspace_preview() })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.studio_workspace_versions() })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.studio_workspace_save() })).toHaveFocus();
    await expect(canvas.getByRole('button', { name: workbenchCopy[getLocale()].publication })).toBeVisible();
  },
};
