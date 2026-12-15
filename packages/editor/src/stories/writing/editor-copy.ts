import { useMemo } from 'react';
import { useLocale } from '@rezics/ui/locale';
import type { EditorEmojiPickerOptions } from '../../components/editor-emoji-picker.tsx';
import type { RichTextEditorProps } from '../../components/rich-text-editor.tsx';

type EditorCopy = Pick<RichTextEditorProps, 'labels' | 'preferencesLabels' | 'workbenchLabels'> & {
  emoji: EditorEmojiPickerOptions['labels'];
};

declare const __EDITOR_MESSAGES__: Record<string, EditorCopy>;

const prompts: Record<string, [string, string]> = {
  en: ['Write something for REZICS', 'Edit block Markdown'],
  'zh-Hant': ['在 REZICS 寫點什麼吧', '編輯區塊 Markdown'],
  'zh-Hans': ['在 REZICS 写点什么吧', '编辑区块 Markdown'],
  ja: ['REZICS に投稿する内容を入力', 'ブロックの Markdown を編集'],
  ko: ['REZICS에 글을 작성하세요', '블록 마크다운 편집'],
  de: ['Schreibe etwas für REZICS', 'Block-Markdown bearbeiten'],
  fr: ['Écrivez quelque chose pour REZICS', 'Modifier le Markdown du bloc'],
  es: ['Escribe algo para REZICS', 'Editar Markdown del bloque'],
};

const messages = __EDITOR_MESSAGES__;

// Keep the authored language and sample document independent of the preview interface.
export function useEditorStoryCopy() {
  const { locale } = useLocale();
  return useMemo(() => {
    const { labels, preferencesLabels, workbenchLabels, emoji } = messages[locale] ?? messages.en!;
    const [placeholder, editBlockSource] = prompts[locale] ?? prompts.en!;
    return {
      placeholder,
      labels,
      preferencesLabels,
      workbenchLabels: { ...workbenchLabels, editBlockSource },
      emojiPicker: { locale, labels: emoji },
    };
  }, [locale]);
}
