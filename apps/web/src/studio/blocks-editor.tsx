import type { RichTextEditorProps } from '@rezics/editor';
import { videoDraftEditor } from '../video/document-editor';
import { AtlasEdit, AtlasInsert } from '../atlas/embed-editor';
import { bookAtlasReference } from '../books/reader/atlas';

// Keep chapter authoring on the shared Blocks commands, preserving unknown extensions and their fallbacks.
export const studioBlocksEditor = {
  ...videoDraftEditor,
  extensionShortcuts: ['/atlas', ...videoDraftEditor.extensionShortcuts],
  renderExtensionTools: (tools) => (
    <>
      <AtlasInsert tools={tools} />
      {videoDraftEditor.renderExtensionTools(tools)}
    </>
  ),
  renderExtension: (occurrence, controls) => {
    const view = bookAtlasReference(occurrence);
    return view ? <AtlasEdit view={view} controls={controls} /> : null;
  },
} satisfies Pick<
  RichTextEditorProps,
  'extensionShortcuts' | 'renderExtensionTools' | 'renderExtension' | 'renderVideo'
>;
