import { expect, test } from 'bun:test';
import { normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import { undo } from '@tiptap/pm/history';
import { act, createRef, useState } from 'react';
import { editorDOM } from './helpers/editor-dom.ts';

function heading(id: string, text: string): DocumentNode {
  return { type: 'heading', attrs: { id, level: 2 }, content: [{ type: 'text', text }] };
}

test('reviewed append and anchored insert each preserve undo and refuse stale drafts', verifyPlacement, 15_000);

function verifyPlacement() {
  return editorDOM(async () => {
    const { createRoot } = await import('react-dom/client');
    const { RichTextEditor } = await import('../src/components/rich-text-editor.tsx');
    const initial = normalizeDocument({
      version: 'rezics-document-v1',
      profile: 'blocks',
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { id: 'original-paragraph' },
            content: [{ type: 'text', text: 'Original paragraph' }],
          },
          heading('original-heading', 'Existing heading'),
        ],
      },
    });
    const additions = [heading('chapter-one', 'Chapter one'), heading('chapter-two', 'Chapter two')];
    const append = createRef<(reviewed: DocumentSnapshot, blocks: readonly DocumentNode[]) => boolean>();
    const insert =
      createRef<(reviewed: DocumentSnapshot, blocks: readonly DocumentNode[], afterBlockId?: string) => boolean>();
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    let report: ((snapshot: DocumentSnapshot) => void) | undefined;
    function Draft() {
      const [value, setValue] = useState(initial);
      return (
        <RichTextEditor
          label="Draft"
          toolbar="never"
          value={value}
          appendBlocksRef={append}
          insertBlocksRef={insert}
          onChange={(snapshot) => {
            setValue(snapshot);
            const notify = report;
            report = undefined;
            notify?.(snapshot);
          }}
        />
      );
    }
    async function change(operation: () => void): Promise<DocumentSnapshot> {
      const next = new Promise<DocumentSnapshot>((resolve) => {
        report = resolve;
      });
      await act(async () => {
        operation();
        await next;
      });
      return next;
    }

    try {
      await act(async () => root.render(<Draft />));
      const { editor } = host.querySelector('.tiptap') as HTMLElement & { editor: Editor };
      const beforeAppend = await change(() => {
        const insertion = editor.state.doc.firstChild!.nodeSize - 1;
        editor.view.dispatch(editor.state.tr.insertText(' revised', insertion));
        expect(append.current!(initial, additions)).toBe(false);
      });
      expect(beforeAppend.doc.content?.[0]).toMatchObject({
        attrs: { id: 'original-paragraph' },
        content: [{ type: 'text', text: 'Original paragraph revised' }],
      });
      expect(append.current!(initial, additions)).toBe(false);
      const appended = await change(() => expect(append.current!(beforeAppend, additions)).toBe(true));
      expect(appended.doc.content?.slice(0, 2)).toEqual(beforeAppend.doc.content);
      expect(appended.doc.content?.slice(2)).toMatchObject(additions);

      const restored = await change(() => expect(undo(editor.state, editor.view.dispatch)).toBe(true));
      expect(restored.doc.content).toEqual(beforeAppend.doc.content);

      const choice: DocumentNode = {
        type: 'extensionBlock',
        attrs: {
          id: 'choice-marker',
          definition: 'narrata-choice',
          version: '1',
          payload: { choicePointId: 'choice-point:0123456789abcdef0123456789abcdef' },
          fallback: 'Interactive choice',
        },
      };
      expect(insert.current!(beforeAppend, [choice], 'original-paragraph')).toBe(false);
      expect(insert.current!(restored, [choice], 'missing-paragraph')).toBe(false);
      const inserted = await change(() => expect(insert.current!(restored, [choice], 'original-paragraph')).toBe(true));
      expect(inserted.doc.content?.map((block) => block.attrs?.id)).toEqual([
        'original-paragraph',
        'choice-marker',
        'original-heading',
      ]);
      expect(inserted.doc.content?.[1]).toMatchObject(choice);
      const restoredAgain = await change(() => expect(undo(editor.state, editor.view.dispatch)).toBe(true));
      expect(restoredAgain.doc.content).toEqual(restored.doc.content);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });
}
