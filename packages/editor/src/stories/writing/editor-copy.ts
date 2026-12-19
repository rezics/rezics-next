import { useMemo } from 'react';
import { useLocale } from '@rezics/ui/locale';
import type { EditorEmojiPickerOptions } from '../../components/editor-emoji-picker.tsx';
import type { RichTextEditorProps } from '../../components/rich-text-editor.tsx';

type EditorCopy = Required<Pick<RichTextEditorProps, 'labels' | 'preferencesLabels' | 'workbenchLabels'>> & {
  emoji: EditorEmojiPickerOptions['labels'];
};

declare const __EDITOR_MESSAGES__: Record<string, EditorCopy>;

const prompts: Record<string, string> = {
  en: 'Write something for REZICS',
  'zh-Hant': '在 REZICS 寫點什麼吧',
  'zh-Hans': '在 REZICS 写点什么吧',
  ja: 'REZICS に投稿する内容を入力',
  ko: 'REZICS에 글을 작성하세요',
  de: 'Schreibe etwas für REZICS',
  fr: 'Écrivez quelque chose pour REZICS',
  es: 'Escribe algo para REZICS',
};

const messages = __EDITOR_MESSAGES__;

// Keep the authored language and sample document independent of the preview interface.
export function useEditorStoryCopy() {
  const { locale } = useLocale();
  return useMemo(() => {
    const { labels, preferencesLabels, workbenchLabels, emoji } = messages[locale] ?? messages.en!;
    const placeholder = prompts[locale] ?? prompts.en!;
    return {
      placeholder,
      labels,
      preferencesLabels,
      workbenchLabels,
      emojiPicker: { locale, labels: emoji },
    };
  }, [locale]);
}
