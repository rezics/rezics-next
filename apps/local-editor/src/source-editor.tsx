import { defaultKeymap, historyKeymap } from '@codemirror/commands';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { useLayoutEffect, useRef } from 'react';
import { markdownBuffer, markdownSource } from './markdown-buffer.ts';

export function SourceEditor({
  initialSource,
  replacing,
  onChange,
}: {
  initialSource: string;
  replacing: boolean;
  onChange: (source: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);
  const readOnly = useRef(new Compartment());
  const initial = useRef(initialSource);
  const change = useRef(onChange);
  change.current = onChange;

  useLayoutEffect(() => {
    const editor = new EditorView({
      parent: container.current!,
      state: EditorState.create({
        doc: initial.current,
        extensions: [
          markdownBuffer(initial.current),
          readOnly.current.of([]),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'Markdown source' }),
          EditorView.lineWrapping,
          placeholder('Start writing Markdown…'),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) change.current(markdownSource(update.state));
          }),
        ],
      }),
    });
    view.current = editor;
    editor.focus();
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    view.current?.dispatch({
      effects: readOnly.current.reconfigure([EditorState.readOnly.of(replacing), EditorView.editable.of(!replacing)]),
    });
  }, [replacing]);

  return <div ref={container} className="source-editor" />;
}
