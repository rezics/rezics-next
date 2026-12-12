import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

export function mountedReplyEditor(canvas: ReturnType<typeof within>) {
  // The accessible fallback is replaced when Tiptap mounts. Requery instead of retaining that detached node.
  return waitFor(async () => {
    const editor = canvas.getByRole('textbox', { name: m.thread_reply_label() });
    await expect(editor).toHaveClass('ProseMirror');
    await expect(editor).toHaveAttribute('contenteditable', 'true');
    await expect(editor).toBeVisible();
    return editor;
  });
}

export async function openFullReplyEditor(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByRole('button', { name: m.editor_formatting() }));
  await userEvent.click(await canvas.findByRole('button', { name: m.thread_reply_full_editor() }));
}
