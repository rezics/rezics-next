import { afterAll, expect, mock, test } from 'bun:test';
import { act, StrictMode } from 'react';
import type {
  NotebookRenameIntent,
  NotebookRenameReadResult,
  NotebookRenameResult,
} from '../src/knowledge/notebook-rename-panel';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { within } = await import('@testing-library/dom');
const { default: userEvent } = await import('@testing-library/user-event');
const { KnowledgeNotebookRenamePanel } = await import('../src/knowledge/notebook-rename-panel');
const { setLocale } = await import('../src/paraglide/runtime.js');

afterAll(() => dom.restore());

test('rename keeps the draft for fresh review after a conflict and retries the exact uncertain intent', async () => {
  setLocale('en', { reload: false });
  const id = (number: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(number).padStart(12, '0')}`;
  const notebookId = id(1);
  const initialRevision = id(2);
  const refreshedRevision = id(3);
  const savedRevision = id(4);
  const originalTitle = 'Original research';
  const refreshedTitle = 'Title saved by another visit';
  const draft = 'Field notes';
  let reads = 0;
  let preparations = 0;
  const intents: NotebookRenameIntent[] = [];
  const read = mock(async (selected: string): Promise<NotebookRenameReadResult> => {
    expect(selected).toBe(notebookId);
    const initial = reads++ === 0;
    return {
      state: 'ready',
      metadata: {
        notebookId,
        subjectId: id(5),
        title: initial ? originalTitle : refreshedTitle,
        unshared: true,
        metadataRevisionId: initial ? initialRevision : refreshedRevision,
      },
    };
  });
  const prepare = mock(async () => ({
    state: 'ready' as const,
    binding: { viewer: id(6), csrfToken: 'visit-csrf', credential: `prepared-${++preparations}` },
  }));
  const rename = mock(async (intent: NotebookRenameIntent): Promise<NotebookRenameResult> => {
    intents.push(intent);
    if (intents.length === 1) return { state: 'conflict' };
    if (intents.length === 2) return { state: 'uncertain' };
    return { state: 'acknowledged', receipt: { notebookId, metadataRevisionId: savedRevision } };
  });
  const onRename = mock();
  const user = userEvent.setup({ document: window.document });
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const canvas = within(host);
  const click = (name: string) => act(async () => user.click(canvas.getByRole('button', { name })));
  const titleInput = () => canvas.getByRole<HTMLInputElement>('textbox', { name: 'Notebook title' });
  try {
    await act(async () => {
      root.render(
        <StrictMode>
          <KnowledgeNotebookRenamePanel
            notebookId={notebookId}
            locale="en"
            read={read}
            prepare={prepare}
            rename={rename}
            current={() => true}
            onRename={onRename}
          />
        </StrictMode>,
      );
    });
    expect(read).toHaveBeenCalledTimes(0);
    await click('Rename notebook');
    expect(titleInput().value).toBe(originalTitle);
    await act(async () => {
      await user.clear(titleInput());
      await user.type(titleInput(), draft);
    });
    await click('Review new title');
    expect(rename).toHaveBeenCalledTimes(0);
    expect(canvas.getByText(originalTitle)).toBeTruthy();
    expect(canvas.getByText(draft)).toBeTruthy();

    await click('Confirm rename');
    expect(intents[0]).toMatchObject({ notebookId, title: draft, expectedMetadataRevisionId: initialRevision });
    expect(canvas.getByRole('alert')).toBeTruthy();
    expect(canvas.getByText(draft)).toBeTruthy();
    expect(canvas.queryByRole('button', { name: 'Confirm rename' })).toBeNull();

    await click('Load current title');
    expect(read).toHaveBeenCalledTimes(2);
    expect(canvas.getByText(refreshedTitle)).toBeTruthy();
    expect(titleInput().value).toBe(draft);
    expect(rename).toHaveBeenCalledTimes(1);
    await click('Review new title');
    expect(canvas.getByText(refreshedTitle)).toBeTruthy();
    expect(canvas.getByText(draft)).toBeTruthy();
    await click('Confirm rename');
    expect(intents[1]).toMatchObject({ notebookId, title: draft, expectedMetadataRevisionId: refreshedRevision });
    expect(intents[1]?.idempotencyKey).not.toBe(intents[0]?.idempotencyKey);
    expect(onRename).toHaveBeenCalledTimes(0);

    await click('Retry same rename');
    expect(rename).toHaveBeenCalledTimes(3);
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(intents[2]).toEqual(intents[1]);
    expect(canvas.getByRole('status').textContent).toContain('Notebook renamed.');
    expect(onRename).toHaveBeenCalledWith(draft, { notebookId, metadataRevisionId: savedRevision });
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
