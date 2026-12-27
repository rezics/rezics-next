import { useMemo, useState } from 'react';
import type { ReplyEditorMode, RichTextEditorProps } from '@rezics/editor';
import { PreferredRichTextEditor } from '../editor/preferred-rich-text-editor';
import { m } from '../paraglide/messages.js';
import { knowledgeEditorLabels } from './editor-labels';

type Props = Pick<
  RichTextEditorProps,
  | 'onEditPosition'
  | 'editPositionRef'
  | 'value'
  | 'onChange'
  | 'readOnly'
  | 'actions'
  | 'onSnapshotError'
  | 'onSnapshotPending'
> & {
  locale: string;
  onShortcut: () => void;
};

/** The owning visit decides what to do with a validated snapshot and a save shortcut. */
export function MemoComposer({ locale, onShortcut, ...props }: Props) {
  const [mode, setMode] = useState<ReplyEditorMode>('quick');
  const labels = useMemo(knowledgeEditorLabels, [locale]);
  return (
    <div
      className="min-w-0 lg:[&_[data-reply-mode]:not([data-reply-mode=full])_.ProseMirror]:min-h-48!"
      onKeyDownCapture={(event) => {
        if (
          (event.metaKey || event.ctrlKey) &&
          event.key === 'Enter' &&
          !event.nativeEvent.isComposing &&
          !event.repeat &&
          event.target instanceof HTMLElement &&
          event.target.closest('.ProseMirror')
        ) {
          event.preventDefault();
          event.stopPropagation();
          onShortcut();
        }
      }}
    >
      <PreferredRichTextEditor
        {...props}
        compact
        labels={labels}
        label={m.knowledge_memo_body()}
        placeholder={m.knowledge_note_placeholder()}
        lang={locale}
        replyControls={{
          mode,
          onModeChange: setMode,
          fullEditor: m.thread_reply_full_editor(),
          quickReply: m.knowledge_memo_compact(),
        }}
        onSave={onShortcut}
      />
    </div>
  );
}
