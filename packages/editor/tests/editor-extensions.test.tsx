import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { undo } from '@tiptap/pm/history';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/core';
import { act, createContext, useContext } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentBody, type DocumentExtensionInput } from '../src/reader.ts';
import {
  extensionControls,
  insertExtension,
  insertExtensionText,
  prepareBlockInsertion,
  prepareRevision,
  selectedProse,
  type EditorExtensionControls,
  type EditorExtensionTools,
} from '../src/components/editor-extension-commands.ts';
import { editorRoot } from './helpers/editor-dom.ts';
import { editorStateFixture, nodePositions } from './helpers/editor-state.ts';

const item: DocumentExtensionInput = {
  inline: true,
  definition: 'example.item',
  version: '1',
  payload: { source: 'a' },
  fallback: 'Subject',
};
const board: DocumentExtensionInput = {
  inline: false,
  definition: 'example.board',
  version: '1',
  payload: { entries: [] },
  fallback: 'Ranking',
};
const current = () => true;

test('one prepared operation replaces selected text with all reviewed blocks and undo restores the selection', () => {
  const fixture = editorStateFixture(fromPlainText('A selected Z', 'blocks').doc);
  const { editor } = fixture;
  fixture.select(TextSelection.create(editor.state.doc, 3, 11));
  const original = fixture.snapshot();
  expect(prepareBlockInsertion(editor, current, null, { rootCaret: true })).toBeNull();
  const insert = prepareBlockInsertion(editor, current)!;
  const before = fixture.transactionCount;
  const blocks = fromPlainText('First\nSecond', 'blocks');
  expect(insert(blocks)).toBe(true);
  expect(fixture.transactionCount).toBe(before + 1);
  expect(fixture.snapshot().doc.content!.map((block) => block.content?.[0]?.text)).toEqual([
    'A ',
    'First',
    'Second',
    ' Z',
  ]);
  expect(editor.state.selection.$from.parent.textContent).toBe(' Z');
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(fixture.snapshot()).toEqual(original);
  expect([editor.state.selection.from, editor.state.selection.to]).toEqual([3, 11]);
  expect(insert(blocks)).toBe(false);
});

test('a delayed result cannot redirect the insertion after typing, moving the caret or retiring the visit', () => {
  const fixture = editorStateFixture(fromPlainText('Text', 'blocks').doc);
  const { editor } = fixture;
  const blocks = fromPlainText('New', 'blocks');
  const moved = prepareBlockInsertion(editor, current)!;
  fixture.select(TextSelection.create(editor.state.doc, 3));
  expect(moved(blocks)).toBe(false);
  const typed = prepareBlockInsertion(editor, current)!;
  expect(insertExtensionText(editor, '{{field1}}', current)).toBe(true);
  expect(typed(blocks)).toBe(false);
  let live = true;
  const retired = prepareBlockInsertion(editor, () => live)!;
  live = false;
  expect(retired(blocks)).toBe(false);
  expect(editor.state.doc.textContent).toBe('Te{{field1}}xt');
});

test('reviewing a revision preserves live controls but does not overwrite a later edit', () => {
  const fixture = editorStateFixture(fromPlainText('End', 'blocks').doc);
  const { editor } = fixture;
  expect(insertExtension(editor, board, current)).toBe(true);
  const { node } = nodePositions(editor, 'extensionBlock')[0]!;
  const controls = extensionControls(
    {
      editor,
      node,
      getPos: () => nodePositions(editor, 'extensionBlock')[0]!.pos,
    },
    current,
  );
  const review = prepareRevision(editor, current)!;
  const intro = fromPlainText('Start', 'blocks').doc.content!;
  const body = { ...review.body, doc: { type: 'doc', content: [...intro, ...review.body.doc.content!] } };
  expect(review.apply(body)).toBe(true);
  expect(controls.duplicate({ entries: [] }, 'Second')).not.toBeNull();
  expect(review.apply(review.body)).toBe(false);
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(fixture.snapshot()).toEqual(body);
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(fixture.snapshot()).toEqual(review.body);
});

test('plain passage conversion rejects selections that would silently discard rich text', () => {
  const fixture = editorStateFixture(fromPlainText('First\nSecond', 'blocks').doc);
  const { editor } = fixture;
  fixture.select(TextSelection.create(editor.state.doc, 1, editor.state.doc.content.size - 1));
  expect(selectedProse(editor, current)).toBe('First\n\nSecond');
  editor.view.dispatch(editor.state.tr.addMark(1, 3, editor.schema.marks.bold!.create()));
  expect(selectedProse(editor, current)).toBeNull();
});

test('insert at the caret, revise only the selected occurrence, and undo each change', () => {
  const fixture = editorStateFixture({
    type: 'doc',
    content: [{ type: 'paragraph', attrs: { id: 'intro' }, content: [{ type: 'text', text: 'AB' }] }],
  });
  const { editor } = fixture;
  fixture.select(TextSelection.create(editor.state.doc, 2));
  expect(insertExtension(editor, board, current)).toBe(true);
  const snapshot = fixture.snapshot();
  expect(snapshot.doc.content!.map((node) => node.type)).toEqual(['paragraph', 'extensionBlock', 'paragraph']);
  expect(snapshot.doc.content![0]!.attrs?.id).toBe('intro');
  expect(snapshot.doc.content![0]!.content![0]!.text).toBe('A');
  expect(snapshot.doc.content![2]!.content![0]!.text).toBe('B');
  expect(editor.state.selection.$from.parent.textContent).toBe('B');
  const { node, pos } = nodePositions(editor, 'extensionBlock')[0]!;
  const first = extensionControls({ editor, node, getPos: () => pos }, current);
  expect(first.update({ entries: ['a'] }, 'My ranking')).toBe(true);
  expect(editor.state.doc.nodeAt(pos)!.attrs.id).toBe(node.attrs.id);
  expect(first.remove()).toBe(false);
  expect(first.update({}, 'Stale')).toBe(false);
  const second = extensionControls({ editor, node: editor.state.doc.nodeAt(pos)!, getPos: () => pos }, current);
  expect(second.remove()).toBe(true);
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(editor.state.doc.nodeAt(pos)!.attrs.fallback).toBe('My ranking');
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(fixture.snapshot()).toEqual(snapshot);
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(editor.state.doc.textContent).toBe('AB');
});

test('moving an unchanged extension keeps the live view editable and undo restores both moves and edits', () => {
  const fixture = editorStateFixture(fromPlainText('First\nLast', 'blocks').doc);
  const { editor } = fixture;
  const lastId = editor.state.doc.lastChild!.attrs.id;
  expect(insertExtension(editor, board, current)).toBe(true);
  const initial = fixture.snapshot();
  const { node } = nodePositions(editor, 'extensionBlock')[0]!;
  // ProseMirror can move an equal node view, keeping its original node reference.
  const getPos = () => nodePositions(editor, 'extensionBlock')[0]?.pos;
  const controls = extensionControls({ editor, node, getPos }, current);
  expect(controls.update(board.payload, board.fallback, 'removed')).toBe(false);
  expect(controls.update(board.payload, board.fallback, lastId)).toBe(true);
  expect(controls.snapshot()?.doc.content!.at(-1)?.attrs?.id).toBe(node.attrs.id);
  const moved = fixture.snapshot();
  expect(controls.update({ entries: ['b'] }, 'Revised', null)).toBe(true);
  expect(fixture.snapshot().doc.content![0]?.attrs).toMatchObject({ id: node.attrs.id, fallback: 'Revised' });
  expect(controls.remove()).toBe(false);
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(fixture.snapshot()).toEqual(moved);
  expect(undo(editor.state, editor.view.dispatch)).toBe(true);
  expect(fixture.snapshot()).toEqual(initial);
});

test('inline atoms in table cells keep their payload and the reader honors context, unknown versions and spoilers', () => {
  const fixture = editorStateFixture({
    type: 'doc',
    content: [
      {
        type: 'table',
        content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph' }] }] }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'extensionInline',
            attrs: { definition: item.definition, version: '2', payload: null, fallback: 'New version' },
          },
        ],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Read ' },
          {
            type: 'extensionInline',
            attrs: { definition: item.definition, version: '1', payload: {}, fallback: 'Subject' },
          },
          {
            type: 'extensionInline',
            attrs: { definition: item.definition, version: '1', payload: {}, fallback: 'Secret' },
            marks: [{ type: 'spoiler' }],
          },
        ],
      },
    ],
  });
  const { editor } = fixture;
  fixture.select(TextSelection.create(editor.state.doc, 4));
  expect(prepareBlockInsertion(editor, current, null, { rootCaret: true })).toBeNull();
  expect(insertExtension(editor, item, current)).toBe(true);
  expect(nodePositions(editor, 'extensionInline')[0]!.node.attrs.payload).toEqual(item.payload);
  const before = editor.state.doc;
  expect(insertExtension(editor, { ...item, payload: Symbol() }, current)).toBe(false);
  expect(editor.state.doc).toBe(before);
  const seen: string[] = [];
  const html = renderToStaticMarkup(
    <DocumentBody
      document={fixture.snapshot()}
      renderExtension={(occurrence) => {
        seen.push(occurrence.context);
        return occurrence.version === '1' ? <span>Hosted {occurrence.context}</span> : null;
      }}
    />,
  );
  expect(seen).toEqual(['table', 'standalone', 'text']);
  expect(html).toContain('Hosted table');
  expect(html).toContain('New version');
  expect(html).toContain('Hosted text');
});

test('unfocused compact tools inherit host context and stale node views cannot change a later visit', async () => {
  await editorRoot(async (host, root) => {
    const { RichTextEditor } = await import('../src/components/rich-text-editor.tsx');
    const Host = createContext('missing');
    function ContextLabel() {
      return <span data-tool="context">{useContext(Host)}</span>;
    }
    let tools!: EditorExtensionTools;
    let controls!: EditorExtensionControls;
    const value = fromPlainText('', 'blocks');
    const render = (visit: string) => (
      <Host.Provider value="reply">
        <RichTextEditor
          value={value}
          mediaVisitKey={visit}
          label="Reply"
          preset="compact"
          onChange={() => {}}
          renderExtensionTools={(port) => {
            tools = port;
            return <ContextLabel />;
          }}
          renderExtension={(occurrence, port) => {
            controls = port;
            return <span data-hosted="">{occurrence.fallback}</span>;
          }}
        />
      </Host.Provider>
    );
    await act(async () => root.render(render('first')));
    expect(host.querySelector('[data-tool=context]')!.textContent).toBe('reply');
    await act(async () => {
      expect(tools.insert(board)).toBe(true);
    });
    expect(host.querySelector('[data-hosted]')!.textContent).toBe('Ranking');
    const { editor } = host.querySelector('.tiptap') as HTMLElement & { editor: Editor };
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph');
    await act(async () => {
      editor.registerPlugin(new Plugin({}));
    });
    expect(controls.snapshot()?.doc.content?.[0]?.attrs?.fallback).toBe('Ranking');
    const stale = controls;
    const staleTools = tools;
    await act(async () => root.render(render('second')));
    expect(stale.update({}, 'Wrong visit')).toBe(false);
    expect(staleTools.insert(item)).toBe(false);
    await act(async () => {
      expect(controls.update({}, 'Second visit')).toBe(true);
    });
    expect(host.querySelector('[data-hosted]')!.textContent).toBe('Second visit');
  });
}, 15_000);

test('literal shortcuts retain text until acceptance, ignore account syntax, and reject moved targets', async () => {
  await editorRoot(async (host, root) => {
    const { RichTextEditor } = await import('../src/components/rich-text-editor.tsx');
    let tools!: EditorExtensionTools;
    await act(async () =>
      root.render(
        <RichTextEditor
          label="Post"
          value={fromPlainText('', 'blocks')}
          onChange={() => {}}
          extensionShortcuts={['[[', '/subject', '/template']}
          renderExtensionTools={(port) => {
            tools = port;
            return null;
          }}
        />,
      ),
    );
    const { editor } = host.querySelector('.tiptap') as HTMLElement & { editor: Editor };
    const type = (text: string) => {
      const { view } = editor;
      const { from, to } = editor.state.selection;
      const typed = () => editor.state.tr.insertText(text, from, to);
      if (!view.props.handleTextInput!(view, from, to, text, typed)) view.dispatch(typed());
    };
    await act(async () => type('@reader '));
    expect(tools.request).toBeNull();
    await act(async () => type('[['));
    const firstRequest = tools.request;
    expect(typeof firstRequest).toBe('number');
    expect(tools.shortcut).toBe('[[');
    await act(async () => tools.dismiss());
    expect(tools.request).toBeNull();
    expect(editor.state.doc.textContent).toBe('@reader [[');
    await act(async () => type(' /subjec'));
    await act(async () => type('t'));
    const subject = tools;
    expect(typeof subject.request).toBe('number');
    expect(subject.request).not.toBe(firstRequest);
    expect(subject.shortcut).toBe('/subject');
    await act(async () => {
      expect(subject.insert(item)).toBe(true);
    });
    expect(editor.state.doc.textContent).toBe('@reader [[ ');
    expect(nodePositions(editor, 'extensionInline')).toHaveLength(1);
    await act(async () => type('[['));
    const stale = tools;
    await act(async () => type('moved'));
    expect(stale.insert(item)).toBe(false);
    expect(tools.request).toBeNull();
    await act(async () => type(' /templat'));
    await act(async () => type('e'));
    expect(tools.shortcut).toBe('/template');
    const insert = tools.prepareInsertion()!;
    await act(async () => {
      expect(insert(fromPlainText('First\nSecond', 'blocks'))).toBe(true);
    });
    expect(tools.request).toBeNull();
    expect(tools.snapshot()?.doc.content?.map((item) => item.content?.[0]?.text)).toContain('Second');
    expect(editor.state.doc.textContent).not.toContain('/template');
  });
}, 15_000);
