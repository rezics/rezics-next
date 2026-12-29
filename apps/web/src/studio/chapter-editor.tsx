import type { RichTextEditorProps } from '@rezics/editor';
import { isVariant, variantDefinition, variantLimits } from '@rezics/narrata';
import { createDraftSource, type DraftSource } from './narrata-draft';
import { TranslateChapter } from './narrata-translation-view';
import { VariantInChapter, VariantInsert } from './narrata-variant';
import { studioBlocksEditor } from './blocks-editor';
import { chapterDestinations, editorChoice, type ChoiceOutline } from './narrata-choice';
import { ChoiceInChapter, ChoiceInsert, type ChoiceHost } from './narrata-choice-view';

/** Original and reused chapters share native Blocks, editor history and draft persistence. */
export function chapterEditor({
  outline,
  destinations,
  ...visit
}: Omit<ChoiceHost, 'source' | 'draft'> & {
  outline: ChoiceOutline;
  destinations?: ReturnType<typeof chapterDestinations> | undefined;
}): Pick<RichTextEditorProps, 'extensionShortcuts' | 'renderExtensionTools' | 'renderExtension' | 'renderVideo'> {
  const source = destinations ?? chapterDestinations(outline);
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
                source: createDraftSource({ outline, viewer, locale, current }, (items) =>
                  source.observe(outline.revision, items),
                ),
              };
            return lookup.source;
          },
        }
      : {}),
  };
  return {
    renderVideo: studioBlocksEditor.renderVideo,
    extensionShortcuts: [...studioBlocksEditor.extensionShortcuts, '/choice', '/variant'],
    renderExtensionTools: (tools) => (
      <>
        {studioBlocksEditor.renderExtensionTools(tools)}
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
        studioBlocksEditor.renderExtension(occurrence, controls)
      );
    },
  };
}
