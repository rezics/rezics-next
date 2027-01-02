import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act } from 'react';
import { normalizeDocument, serializeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { DraftSave, StudioPort, StudioResult, StudioSelection } from '../src/studio/contract';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('./helpers/authoring-mount');
const { getByRole, queryByRole, waitFor, within } = await import('@testing-library/dom');
const { StudioWorkbench } = await import('../src/studio/workspace');
const { StudioController } = await import('../src/studio/controller');
const { studioWorkbenchFixture } = await import('../src/stories/content/studio/studio-workbench-fixture');
const { editionDocumentDigest } = await import('../src/content-editions/edition-model');
const { revisionConflictCopy } = await import('../src/studio/revision-conflict-copy');
const { chapterEditsCopy } = await import('../src/studio/chapter-edits-copy');
const { m } = await import('../src/paraglide/messages.js');

afterAll(dom.restore);

const conflictBlocks = {
  paragraph: {
    selector: 'p[data-block-id]',
    originalText: 'Before either edit',
    savedText: 'Saved in a second visit',
    unsentText: 'Unsaved in the original visit',
  },
  codeBlock: {
    selector: 'pre[data-block-id]',
    originalText: 'if (ready) {\n  start();\n}\n',
    savedText: 'if (ready) {\n  save();\n}\n',
    unsentText: 'if (ready) {\n  review();\n}\n',
  },
};
type ConflictBlock = keyof typeof conflictBlocks;

const opaque: DocumentNode = {
  type: 'extensionBlock',
  attrs: {
    id: 'opaque',
    definition: 'example',
    version: '1',
    payload: { detail: [1, 'nested'] },
    fallback: 'Opaque block',
  },
};
function draft(type: ConflictBlock, id: string, text: string) {
  const block: DocumentNode = {
    type,
    attrs: { id, ...(type === 'codeBlock' ? { language: 'javascript' } : {}) },
    content: [{ type: 'text', text }],
  };
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: { type: 'doc', content: [block, opaque] },
  });
}

async function verifyConcurrentSave(type: ConflictBlock) {
  const { selector, originalText, savedText, unsentText } = conflictBlocks[type];
  const blockId = `same-${type}`;
  setAuthoringFixtureLocale('en');
  const fixture = await studioWorkbenchFixture('column', 'populated', 'en');
  const initial = fixture.props.input.initialSelection!;
  const initialBody = draft(type, blockId, originalText);
  const serverBody = draft(type, blockId, savedText);
  async function selection(body: DocumentSnapshot, revisionId = initial.revision.exact.revisionId) {
    return {
      ...initial,
      revision: {
        ...initial.revision,
        body,
        exact: { ...initial.revision.exact, revisionId, sha256: await editionDocumentDigest(body) },
      },
    };
  }
  const original = await selection(initialBody);
  const server = await selection(serverBody, crypto.randomUUID());
  let serverHead = original;
  const saveDraft = mock(async (command: DraftSave): Promise<StudioResult<StudioSelection>> => {
    if (command.expectedRevisionId !== serverHead.revision.exact.revisionId)
      return { ok: false, error: { kind: 'stale', message: 'Expected draft revision no longer matches.' } };
    serverHead = await selection(command.body, crypto.randomUUID());
    return { ok: true, value: serverHead };
  });
  let finishRead: (() => void) | undefined;
  const readCurrentDraft = mock(
    async (
      _request: Parameters<NonNullable<StudioPort['readCurrentDraft']>>[0],
      _signal: AbortSignal,
    ): Promise<StudioResult<StudioSelection>> => {
      if (readCurrentDraft.mock.calls.length > 1) await new Promise<void>((done) => (finishRead = done));
      return { ok: true, value: serverHead };
    },
  );
  const port: StudioPort = { ...fixture.props.port, saveDraft, readCurrentDraft };
  const input = { ...fixture.props.input, initialSelection: original };
  const controller = new StudioController(input, port);
  const mount = await mountAuthoringFixture(
    <StudioWorkbench {...fixture.props} input={input} port={port} controller={controller} />,
    fixture.dispose,
  );
  const copy = spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const labels = revisionConflictCopy.en;
  const { host } = mount;
  async function click(name: string, scope: HTMLElement = host) {
    await act(async () => getByRole(scope, 'button', { name }).click());
  }
  try {
    const editor = host.querySelector<HTMLElement>('.tiptap')! as HTMLElement & {
      editor: {
        commands: { insertContentAt: (range: { from: number; to: number }, node: DocumentNode) => boolean };
      };
    };
    await act(async () => {
      expect(
        editor.editor.commands.insertContentAt(
          { from: 1, to: originalText.length + 1 },
          {
            type: 'text',
            text: unsentText,
          },
        ),
      ).toBe(true);
    });
    await act(async () =>
      waitFor(() => expect(controller.snapshot().selected?.body.doc.content?.[0]?.content?.[0]?.text).toBe(unsentText)),
    );
    const working = controller.snapshot().selected!.body;
    expect(working.doc.content![0]!.attrs?.id).toBe(blockId);
    expect(working.doc.content![1]).toEqual(initialBody.doc.content![1]);

    serverHead = server;
    await click(m.studio_workspace_save());
    await act(async () => waitFor(() => expect(controller.snapshot().selected?.conflicted).toBe(true)));
    expect(saveDraft.mock.calls[0]?.[0].expectedRevisionId).toBe(original.revision.exact.revisionId);
    const review = getByRole(host, 'region', { name: labels.review });
    const disclosure = await within(review).findByText(chapterEditsCopy('en').copy);
    if (!disclosure.closest('details')?.open) await act(async () => disclosure.click());
    const serverReading = await within(review).findByRole('region', { name: m.studio_revision_current() });
    const workingReading = within(review).getByRole('region', { name: labels.unsent });
    const savedBlock = serverReading.querySelector(selector);
    const unsentBlock = workingReading.querySelector(selector);
    expect(savedBlock?.textContent).toBe(savedText);
    expect(unsentBlock?.textContent).toBe(unsentText);
    for (const block of [savedBlock, unsentBlock]) {
      expect(block?.getAttribute('data-block-id')).toBe(blockId);
      if (type === 'codeBlock') expect(block?.querySelector('code')?.getAttribute('data-language')).toBe('javascript');
    }
    expect(readCurrentDraft.mock.calls[0]?.[0]).toEqual({
      projectId: input.projectId,
      postId: original.revision.exact.postId,
      threadId: null,
    });
    await click(labels.copyUnsent, review);
    expect(copy).toHaveBeenCalledWith(unsentText);
    await click(m.editor_cancel(), review);
    expect(queryByRole(host, 'region', { name: labels.review })).toBeNull();
    expect(host.querySelector('.tiptap')).toBe(editor);
    expect(controller.snapshot().selected?.source).toBe(original);
    expect(serializeDocument(controller.snapshot().selected!.body)).toBe(serializeDocument(working));
    expect(serverHead).toBe(server);
    expect(saveDraft).toHaveBeenCalledTimes(1);

    await click(labels.review);
    await act(async () => waitFor(() => expect(readCurrentDraft).toHaveBeenCalledTimes(2)));
    const signal = readCurrentDraft.mock.calls[1]?.[1];
    await click(m.editor_cancel(), getByRole(host, 'region', { name: labels.review }));
    expect(signal?.aborted).toBe(true);
    await act(async () => finishRead?.());
    expect(queryByRole(host, 'region', { name: labels.review })).toBeNull();

    await click(m.editor_undo());
    await act(async () =>
      waitFor(() =>
        expect(serializeDocument(controller.snapshot().selected!.body)).toBe(serializeDocument(initialBody)),
      ),
    );
    expect(serverHead).toBe(server);
    expect(saveDraft).toHaveBeenCalledTimes(1);
  } finally {
    finishRead?.();
    copy.mockRestore();
    await mount.close();
  }
}

test('a concurrent save compares the same paragraph and Cancel keeps the live editor, exact payload and undo', () =>
  verifyConcurrentSave('paragraph'));

test('a concurrent save compares and copies exact code text with the same block ID and language', () =>
  verifyConcurrentSave('codeBlock'));

test('a reviewed save cannot replace input typed while checking the latest private version', async () => {
  const fixture = await studioWorkbenchFixture('column', 'concurrent', 'en');
  const { input, port } = fixture.props;
  const saveDraft = mock(port.saveDraft);
  const controller = new StudioController(input, { ...port, saveDraft, readCurrentDraft: port.open });
  const disconnect = controller.connect();
  try {
    controller.changeTitle('My title');
    expect(await controller.save()).toBe(false);
    const selected = controller.snapshot().selected!;
    expect(selected.conflicted).toBe(true);
    const { signal } = new AbortController();
    const head = await controller.readConflictHead(signal);
    if (!head.ok) throw new Error('Missing current column draft');
    const keepTitle = new Map([[-1, 'local' as const]]);
    const previous = controller.resolveConflict(selected, head.value, keepTitle, signal);
    controller.changeTitle('A later title');
    await previous;
    const live = controller.snapshot().selected!;
    expect(live.title).toBe('A later title');
    expect(live.conflicted).toBe(true);
    expect(saveDraft).toHaveBeenCalledTimes(1);
    await controller.resolveConflict(live, head.value, keepTitle, signal);
    expect(saveDraft).toHaveBeenCalledTimes(2);
    const command = saveDraft.mock.calls[1]![0];
    expect(command.title).toBe(live.title);
    expect(command.expectedRevisionId).toBe(head.value.revision.exact.revisionId);
    expect(serializeDocument(command.body)).toBe(serializeDocument(head.value.revision.body));
    expect(controller.snapshot().selected?.dirty).toBe(false);
  } finally {
    disconnect();
    fixture.dispose();
  }
});
