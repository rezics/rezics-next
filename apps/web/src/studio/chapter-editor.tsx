import type { RichTextEditorProps } from '@rezics/editor';
import { isVariant, variantDefinition, variantLimits } from '@rezics/narrata';
import { createDraftSource, type DraftSource } from './narrata-draft';
import type { BookStructure } from './contract';
import { TranslateChapter } from './narrata-translation-view';
import { VariantInChapter, VariantInsert } from './narrata-variant';
import { atlasEditor } from './atlas-editor';
import { chapterDestinations, editorChoice, type ChoiceOutline } from './narrata-choice';
import { ChoiceInChapter, ChoiceInsert, type ChoiceHost } from './narrata-choice-view';

/** Original and reused chapters share native Blocks, editor history and draft persistence. */
export function chapterEditor({
  outline,
  structure,
  ...visit
}: Omit<ChoiceHost, 'source' | 'draft'> & {
  outline: ChoiceOutline;
  structure?: BookStructure | null | undefined;
}): Pick<RichTextEditorProps, 'extensionShortcuts' | 'renderExtensionTools' | 'renderExtension'> {
  const source = chapterDestinations(outline, structure);
  const { viewer, locale, current } = visit;
  let lookup: { revision: string; source: DraftSource } | undefined;
  const host: ChoiceHost = {
    ...visit,
    source,
    ...(viewer
      ? {
          draft: () => {
            const { outline } = source;
            if (lookup?.revision !== outline.revision)
              lookup = {
                revision: outline.revision,
                source: createDraftSource({ outline, viewer, locale, current }, source.rememberPage),
              };
            return lookup.source;
          },
        }
      : {}),
  };
  return {
    extensionShortcuts: [...atlasEditor.extensionShortcuts, '/choice', '/variant'],
    renderExtensionTools: (tools) => (
      <>
        {atlasEditor.renderExtensionTools(tools)}
        <ChoiceInsert key={outline.revision} host={host} tools={tools} />
        <VariantInsert key={'variant' + outline.revision} host={host} tools={tools} />
        <TranslateChapter key={'translate' + outline.revision} host={host} tools={tools} />
      </>
    ),
    renderExtension(occurrence, controls) {
      const { id, inline, definition, version, payload, fallback } = occurrence;
      if (
        !inline &&
        id &&
        definition === variantDefinition &&
        version === '1' &&
        fallback.trim() &&
        fallback.length <= variantLimits.text &&
        isVariant(payload)
      )
        return (
          <VariantInChapter
            key={outline.revision}
            host={host}
            variant={payload}
            markerId={id}
            fallback={fallback}
            controls={controls}
          />
        );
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
