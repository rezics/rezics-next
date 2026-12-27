import type { Conversation, ConversationSelection } from '@rezics/document/conversation';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { help, row } from './common';
import { downloadFile } from './download';
import { archiveReader } from './import-read';

type Input = { conversation: Conversation; selection: ConversationSelection };
type Preview = Input & { locale: string; text: string; file: Blob; numbers: string };

export function TranscriptReview({ conversation, selection, disabled }: Input & { disabled: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  const [result, setResult] = useState<Preview | 'failed'>();
  const [error, setError] = useState(false);
  const locale = getLocale();
  // Only a mounted review of these exact inputs can offer its prepared bytes.
  const preview =
    result &&
    result !== 'failed' &&
    result.locale === locale &&
    result.conversation === conversation &&
    result.selection === selection
      ? result
      : undefined;
  useEffect(() => {
    if (!open) return;
    const reader = archiveReader();
    reader.read(
      {
        kind: 'transcript',
        conversation,
        selection,
        labels: {
          parent: m.conversation_parent(),
          reply: m.conversation_reply(),
          edited: m.conversation_edited(),
          excerpt: m.conversation_excerpt(),
          omitted: m.conversation_txt_omitted(),
          spoiler: m.editor_behavior_spoiler(),
        },
      },
      (response) => {
        reader.stop();
        if (response.kind !== 'transcript') return setResult('failed');
        try {
          const file = new Blob([response.text], { type: 'text/plain;charset=utf-8' });
          setResult({ conversation, selection, locale, text: response.text, numbers: response.numbers, file });
        } catch {
          setResult('failed');
        }
      },
    );
    return reader.stop;
  }, [open, conversation, selection, locale]);

  function download() {
    if (!open || !preview || disabled) return;
    try {
      downloadFile(preview.file, 'transcript.txt');
      setError(false);
    } catch {
      setError(true);
    }
  }

  const summary = m.conversation_import_selected({
    count: String(selection.messageIds.length),
    total: String(conversation.messages.length),
  });
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control shrink"
        disabled={disabled}
        onClick={() => {
          setResult(undefined);
          setError(false);
          show(true);
        }}
      >
        <FileText aria-hidden />
        {m.conversation_txt_review()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={show}
        onOpenChangeComplete={(visible) => {
          if (!visible) setResult(undefined);
        }}
        finalFocus={() => trigger.current ?? false}
        title="transcript.txt"
        className="sm:max-w-2xl"
        description={summary + (preview ? ' · UTF-8 · ' + preview.file.size.toLocaleString(locale) + ' B' : '')}
        closeLabel={m.conversation_close()}
      >
        {result === 'failed' ? (
          <p role="alert">{m.conversation_import_projection_error()}</p>
        ) : preview ? (
          <div className="grid min-w-0 gap-3 wrap-anywhere">
            <p className={help}>{m.conversation_txt_help()}</p>
            {selection.messageIds.length <= 6 ? (
              <p className="text-sm">
                {m.conversation_txt_source()} · <bdi>{preview.numbers}</bdi>
              </p>
            ) : (
              <NativeDisclosure label={m.conversation_txt_source()}>
                <bdi>{preview.numbers}</bdi>
              </NativeDisclosure>
            )}
            <pre
              tabIndex={0}
              className="max-h-[45dvh] min-w-0 overflow-y-auto rounded-lg bg-muted p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere"
            >
              {preview.text}
            </pre>
            {error && <p role="alert">{m.conversation_import_download_failed()}</p>}
            <div className={row}>
              <Button type="button" className="ui-control" variant="outline" onClick={() => show(false)}>
                {m.contribute_back()}
              </Button>
              <Button type="button" className="ui-control" disabled={!open || disabled} onClick={download}>
                <Download aria-hidden />
                {m.conversation_download()} TXT
              </Button>
            </div>
          </div>
        ) : (
          <p role="status">{m.candidate_loading()}</p>
        )}
      </ResponsiveDialog>
    </>
  );
}
