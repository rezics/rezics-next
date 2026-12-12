import { expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import { Fragment, Slice } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { documentExtensionsForProfile } from '../src/components/document-extensions.ts';

test.each(['text', 'blocks'] as const)(
  '%s native external paste preserves the first authored heading and following marks',
  (profile) => {
    const schema = getSchema(documentExtensionsForProfile(profile));
    const sourceHeading = schema.nodes.heading!.create(
      { id: 'incoming-heading', level: 2, lang: 'ja', dir: 'rtl', textAlign: 'right' },
      schema.text('First structured heading'),
    );
    const sourceParagraph = schema.nodes.paragraph!.create(
      { id: 'incoming-body' },
      schema.text('Formatted opening', [schema.marks.bold!.create()]),
    );
    // This is the maintained parser's shape for external HTML, without private clipboard slice metadata.
    const slice = Slice.maxOpen(Fragment.fromArray([sourceHeading, sourceParagraph]));
    const before = schema.nodes.doc!.create(null, schema.nodes.paragraph!.create({ id: 'target' }));
    const state = EditorState.create({ schema, doc: before, selection: TextSelection.create(before, 1) });
    const pasted = state.apply(state.tr.replaceSelection(slice)).doc;
    expect(pasted.firstChild!.type.name).toBe('heading');
    expect(pasted.firstChild!.attrs).toMatchObject({
      id: 'incoming-heading',
      level: 2,
      lang: 'ja',
      dir: 'rtl',
      textAlign: 'right',
    });
    expect(pasted.firstChild!.textContent).toBe('First structured heading');
    expect(pasted.lastChild!.toJSON()).toEqual(sourceParagraph.toJSON());
  },
);
