import { chooseSelect, selectOptions, selectValue } from './support/select';
import { afterAll, expect, mock, test } from 'bun:test';
import { normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { act } from 'react';
import type { DraftBlockReapply, StudioInput, StudioPort, StudioResult, StudioSelection } from '../src/studio/contract';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { getByRole, queryByRole, waitFor, within } = await import('@testing-library/dom');
const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('./helpers/authoring-mount');
const { editionDocumentDigest } = await import('../src/content-editions/edition-model');
const { StudioController } = await import('../src/studio/controller');
const { StudioWorkbench } = await import('../src/studio/workspace');
const { fullDateTime } = await import('../src/threads/byline-time');
const { m } = await import('../src/paraglide/messages.js');

afterAll(dom.restore);

const projectId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const postId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const threadId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const boardId = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const blockId = 'second-paragraph';

function draft(first: string, second: string): DocumentSnapshot {
  const paragraph = (id: string, value: string): DocumentNode => ({
    type: 'paragraph',
    attrs: { id },
    content: [{ type: 'text', text: value }],
  });
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: { type: 'doc', content: [paragraph('first-paragraph', first), paragraph(blockId, second)] },
  });
}

async function selection(
  revisionId: string,
  title: string,
  savedAt: string,
  body: DocumentSnapshot,
): Promise<StudioSelection> {
  return {
    revision: {
      exact: { postId, revisionId, sha256: await editionDocumentDigest(body) },
      title,
      savedAt,
      body,
      mediaIds: [],
    },
    visibility: 'draft',
    permissions: { edit: true, publish: false },
    native: { threadId, boardId, licence: 'CC-BY-4.0', subjectIds: [] },
  };
}

test.each(['accepted', 'stale'] as const)(
  'a selected paragraph applies to the exact saved draft (%s)',
  async (state) => {
    setAuthoringFixtureLocale('en');
    const initial = await selection(
      '0192f3a0-6c1e-7b2a-9d4e-000000000005',
      'Current chapter',
      '2026-11-14T13:00:00.000000Z',
      draft('Current first paragraph', 'Current second paragraph'),
    );
    const historical = await selection(
      '0192f3a0-6c1e-7b2a-9d4e-000000000006',
      'Earlier chapter',
      '2026-11-14T12:00:00.000000Z',
      draft('Earlier first paragraph', 'Earlier second paragraph'),
    );
    const receipt = await selection(
      '0192f3a0-6c1e-7b2a-9d4e-000000000007',
      'Current chapter',
      '2026-11-14T14:00:00.000000Z',
      draft('First paragraph saved concurrently', 'Earlier second paragraph'),
    );
    const unused = mock(async (): Promise<never> => {
      throw new Error('No body save, draft opening or publication during paragraph reapply');
    });
    const reapplyDraftBlock = mock(async (_input: DraftBlockReapply): Promise<StudioResult<StudioSelection>> =>
      state === 'accepted'
        ? { ok: true, value: receipt }
        : { ok: false, error: { kind: 'block-stale', message: m.studio_revision_block_stale() } },
    );
    const revision = mock(
      async (_input: Parameters<StudioPort['revision']>[0]): Promise<StudioResult<StudioSelection['revision']>> => ({
        ok: true,
        value: historical.revision,
      }),
    );
    const port: StudioPort = {
      isCurrent: () => true,
      documents: unused,
      open: unused,
      createDraft: unused,
      saveDraft: unused,
      reapplyDraftBlock,
      versions: async () => ({
        ok: true,
        value: {
          items: [{ exact: historical.revision.exact, savedAt: historical.revision.savedAt }],
          nextCursor: null,
        },
      }),
      revision,
      reviewPublication: unused,
      publish: unused,
      publications: unused,
    };
    const input: StudioInput = {
      visitKey: 'paragraph-reapply',
      projectId,
      title: 'Column',
      profile: { kind: 'articles', seriesTitle: null },
      initialSelection: initial,
      documents: { items: [], nextCursor: null },
      publications: { items: [], nextCursor: null },
      canCreateDraft: false,
      canPublish: false,
    };
    const controller = new StudioController(input, port);
    const { host, close } = await mountAuthoringFixture(
      <StudioWorkbench input={input} port={port} controller={controller} />,
    );
    const click = async (name: string, scope: HTMLElement = host) => {
      await act(async () => getByRole(scope, 'button', { name, exact: true }).click());
    };
    try {
      const editor = host.querySelector('.tiptap');
      const working = controller.snapshot().selected;
      expect(editor).toBeTruthy();
      await click(m.studio_workspace_versions());
      const compare = m.studio_revision_compare({ savedAt: fullDateTime(historical.revision.savedAt, 'en') });
      await waitFor(() => expect(getByRole(host, 'button', { name: compare, exact: true })).toBeTruthy());
      await click(compare);
      await waitFor(() => expect(controller.snapshot().historical).toBe(historical.revision));
      expect(revision.mock.calls[0]?.[0]).toEqual({ projectId, document: historical.revision.exact });

      const chooser = getByRole(host, 'combobox', { name: m.studio_revision_block_choose() });
      const review = chooser.closest('section')!;
      const apply = m.studio_revision_block_apply();
      expect((await selectOptions(chooser)).map((option) => option.dataset.value)).toEqual([
        '',
        'first-paragraph',
        blockId,
      ]);
      expect(queryByRole(review, 'button', { name: apply })).toBeNull();
      await chooseSelect(chooser, blockId);
      expect(within(review).getByText('Current second paragraph')).toBeTruthy();
      expect(within(review).getByText('Earlier second paragraph')).toBeTruthy();
      expect(within(review).queryByText('Earlier first paragraph')).toBeNull();
      await click(apply, review);
      expect(reapplyDraftBlock).toHaveBeenCalledTimes(1);
      expect(reapplyDraftBlock.mock.calls[0]?.[0]).toEqual({
        projectId,
        base: initial.revision.exact,
        source: historical.revision.exact,
        blockId,
        threadId,
        title: initial.revision.title,
        idempotencyKey: expect.any(String),
      });
      if (state === 'accepted') {
        await waitFor(() => expect(controller.snapshot().selected?.source).toBe(receipt));
        expect(controller.snapshot().selected?.body.doc.content).toEqual(receipt.revision.body.doc.content);
        expect(host.textContent).toContain('First paragraph saved concurrently');
        expect(controller.snapshot().selected?.dirty).toBe(false);
      } else {
        const alert = await waitFor(() => getByRole(host, 'alert'));
        expect(alert.textContent).toContain(m.studio_revision_block_stale());
        expect(controller.snapshot().selected).toBe(working);
        expect(host.querySelector('.tiptap')).toBe(editor);
        expect(selectValue(chooser)).toBe(blockId);
        expect(controller.hasUnresolvedCommand()).toBe(false);
      }
      expect(unused).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  },
);
