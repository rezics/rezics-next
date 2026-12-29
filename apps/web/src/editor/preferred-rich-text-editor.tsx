import { RichTextEditor, type RichTextEditorProps } from '@rezics/editor';
import { localizedEditorPreferences, localizedEditorWorkbench } from './labels';
import { localizedBehaviorLabels, localizedTableLabels } from './behavior-labels';
import { localizedFormattingLabels } from './formatting-labels';
import { useEditorPreferences } from './preferences';
import { useEditorImagePresentation } from './media-presentation';
import { localizedMediaLabels } from './media-labels';
import { PreviewImages } from './preview-images';
import { useMemo } from 'react';
import { localizedEditorEmojiPicker } from './emoji-picker-labels';

/** Every Web authoring host uses one account/device/session preference binding. */
export function PreferredRichTextEditor({
  accountPreferencesActive = true,
  ...props
}: RichTextEditorProps & { accountPreferencesActive?: boolean }) {
  const preferences = useEditorPreferences({ accountPreferencesActive });
  const media = useEditorImagePresentation(props.value, !props.renderImage);
  const mediaVisitKey = useMemo(
    () => ({ viewer: media.visitKey, host: props.mediaVisitKey }),
    [media.visitKey, props.mediaVisitKey],
  );
  return (
    <PreviewImages.Provider value={(id) => media.images?.get(id) ?? null}>
      <RichTextEditor
        {...props}
        {...preferences}
        renderImage={props.renderImage ?? media.renderImage}
        mediaVisitKey={mediaVisitKey}
        preset={props.preset ?? (props.compact ? 'compact' : 'writing')}
        labels={{
          ...localizedBehaviorLabels(),
          ...localizedFormattingLabels(),
          ...localizedMediaLabels(),
          ...props.labels,
        }}
        preferencesLabels={localizedEditorPreferences()}
        workbenchLabels={localizedEditorWorkbench()}
        emojiPicker={props.emojiPicker ?? localizedEditorEmojiPicker()}
        tableLabels={localizedTableLabels()}
      />
    </PreviewImages.Provider>
  );
}
