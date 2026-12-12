import type { RichTextEditorProps } from '@rezics/editor';
import { AtlasEdit, AtlasInsert } from '../atlas/embed-editor';
import { bookAtlasReference } from '../books/reader/atlas';

// Keep chapter authoring on the shared Blocks commands, preserving unknown extensions and their fallbacks.
export const atlasEditor = {
  extensionShortcuts: ['/atlas'],
  renderExtensionTools: (tools) => <AtlasInsert tools={tools} />,
  renderExtension: (occurrence, controls) => {
    const view = bookAtlasReference(occurrence);
    return view ? <AtlasEdit view={view} controls={controls} /> : null;
  },
} satisfies Pick<RichTextEditorProps, 'extensionShortcuts' | 'renderExtensionTools' | 'renderExtension'>;
