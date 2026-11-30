import type { EditorEmojiPickerOptions } from '@rezics/editor';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export function localizedEditorEmojiPicker(): EditorEmojiPickerOptions {
  return {
    locale: getLocale(),
    labels: {
      insert: m.editor_emoji_insert(),
      description: m.editor_emoji_description(),
      search: m.editor_emoji_search(),
      skinTone: m.editor_emoji_skin_tone(),
      loading: m.editor_emoji_loading(),
      empty: m.editor_emoji_empty(),
      unavailable: m.editor_emoji_unavailable(),
    },
  };
}
