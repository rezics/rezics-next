import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { undo } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/core';
import { act, createContext, useContext } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentBody, type DocumentExtensionInput } from '../src/reader.ts';
import {
  extensionControls,
  insertExtension,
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
          extensionShortcuts={['[[', '/subject']}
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
    expect(tools.request).toBe(1);
    await act(async () => tools.dismiss());
    expect(editor.state.doc.textContent).toBe('@reader [[');
    await act(async () => type(' /subjec'));
    await act(async () => type('t'));
    const shortcut = tools;
    expect(shortcut.request).toBe(2);
    await act(async () => {
      expect(shortcut.insert(item)).toBe(true);
    });
    expect(editor.state.doc.textContent).toBe('@reader [[ ');
    expect(nodePositions(editor, 'extensionInline')).toHaveLength(1);
    await act(async () => type('[['));
    const stale = tools;
    await act(async () => type('moved'));
    expect(stale.insert(item)).toBe(false);
    expect(tools.request).toBeNull();
  });
}, 15_000);
