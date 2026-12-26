import type { RichTextEditorProps } from '@rezics/editor';
import { atlasEditor } from './atlas-editor';
import { chapterDestinations } from './narrata-destination';
import { editorChoice, type ChoiceOutline } from './narrata-choice';
import { ChoiceInChapter, ChoiceInsert, type ChoiceHost } from './narrata-choice-view';

/** Original and reused chapters share native Blocks, editor history and draft persistence. */
export function chapterEditor({
  outline,
  ...visit
}: Omit<ChoiceHost, 'source'> & { outline: ChoiceOutline }): Pick<
  RichTextEditorProps,
  'extensionShortcuts' | 'renderExtensionTools' | 'renderExtension'
> {
  const host = { ...visit, source: chapterDestinations(outline) };
  return {
    extensionShortcuts: [...atlasEditor.extensionShortcuts, '/choice'],
    renderExtensionTools: (tools) => (
      <>
        {atlasEditor.renderExtensionTools(tools)}
        <ChoiceInsert key={outline.revision} host={host} tools={tools} />
      </>
    ),
    renderExtension(occurrence, controls) {
      const choice = editorChoice(occurrence);
      return choice ? (
        <ChoiceInChapter
          key={outline.revision}
          host={host}
          markerId={occurrence.id}
          choice={choice}
          controls={controls}
        />
      ) : (
        atlasEditor.renderExtension(occurrence, controls)
      );
    },
  };
}
