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
const { studioWorkbenchFixture } = await import('../src/kernel/fake/studio-workbench');
const { editionDocumentDigest } = await import('../src/content-editions/edition-model');
const { revisionConflictCopy } = await import('../src/studio/revision-conflict-copy');
const { m } = await import('../src/paraglide/messages.js');

afterAll(dom.restore);

const paragraph = (text: string): DocumentNode => ({
  type: 'paragraph',
  attrs: { id: 'same-paragraph' },
  content: [{ type: 'text', text }],
});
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
function draft(text: string) {
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: { type: 'doc', content: [paragraph(text), opaque] },
  });
}

test('a concurrent save compares the same paragraph and Cancel keeps the live editor, exact payload and undo', async () => {
  setAuthoringFixtureLocale('en');
  const fixture = await studioWorkbenchFixture('column', 'populated', 'en');
  const initial = fixture.props.input.initialSelection!;
  const initialBody = draft('Before either edit');
  const serverBody = draft('Saved in a second visit');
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
        commands: { insertContentAt: (range: { from: number; to: number }, text: string) => boolean };
      };
    };
    const workingText = 'Unsaved in the original visit';
    await act(async () => {
      expect(
        editor.editor.commands.insertContentAt(
          { from: 1, to: initialBody.doc.content![0]!.content![0]!.text!.length + 1 },
          workingText,
        ),
      ).toBe(true);
    });
    await act(async () =>
      waitFor(() =>
        expect(controller.snapshot().selected?.body.doc.content?.[0]?.content?.[0]?.text).toBe(workingText),
      ),
    );
    const working = controller.snapshot().selected!.body;
    expect(working.doc.content![0]!.attrs?.id).toBe('same-paragraph');
    expect(working.doc.content![1]).toEqual(initialBody.doc.content![1]);

    serverHead = server;
    await click(m.studio_workspace_save());
    await act(async () => waitFor(() => expect(controller.snapshot().selected?.conflicted).toBe(true)));
    expect(saveDraft.mock.calls[0]?.[0].expectedRevisionId).toBe(original.revision.exact.revisionId);
    expect(readCurrentDraft).not.toHaveBeenCalled();

    await click(labels.review);
    const review = getByRole(host, 'region', { name: labels.review });
    const serverReading = await within(review).findByRole('region', { name: m.studio_revision_current() });
    const workingReading = within(review).getByRole('region', { name: labels.unsent });
    expect(serverReading.textContent).toContain('Saved in a second visit');
    expect(workingReading.textContent).toContain(workingText);
    for (const reading of [serverReading, workingReading])
      expect(reading.querySelector('p[data-block-id]')?.getAttribute('data-block-id')).toBe('same-paragraph');
    expect(readCurrentDraft.mock.calls[0]?.[0]).toEqual({
      projectId: input.projectId,
      postId: original.revision.exact.postId,
      threadId: null,
    });
    await click(labels.copyUnsent, review);
    expect(copy).toHaveBeenCalledWith(workingText);
    await click(m.editor_cancel(), review);
    expect(queryByRole(host, 'region', { name: labels.review })).toBeNull();
    expect(host.querySelector('.tiptap')).toBe(editor);
    expect(controller.snapshot().selected?.source).toBe(original);
    expect(serializeDocument(controller.snapshot().selected!.body)).toBe(serializeDocument(working));
    expect(serverHead).toBe(server);
    expect(saveDraft).toHaveBeenCalledTimes(1);

    await click(labels.review);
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
});
