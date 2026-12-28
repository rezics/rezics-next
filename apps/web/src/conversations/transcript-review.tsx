import type { Conversation, ConversationSelection } from '@rezics/document/conversation';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, FileText } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { help, row } from './common';
import { downloadFile } from './download';
import { archiveReader } from './import-read';
import type { TranscriptFile } from './transcript-file';
import { TranscriptChoices } from './transcript-choices';
import { TranscriptFind } from './transcript-find';

type Input = { conversation: Conversation; selection: ConversationSelection };
type Preview = Input & TranscriptFile & { locale: string; file: Blob };

function useTranscript({ conversation, selection }: Input) {
  const [result, setResult] = useState<Preview | 'failed'>();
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
          setResult({ conversation, selection, locale, text: response.text, turns: response.turns, file });
        } catch {
          setResult('failed');
        }
      },
    );
    return reader.stop;
  }, [conversation, selection, locale]);

  return result === 'failed' ? 'failed' : preview;
}

function FileReview({
  preview,
  back,
  choose,
}: {
  preview: Preview;
  back: () => void;
  choose?: ((source: number) => void) | undefined;
}) {
  const [error, setError] = useState(false);
  const heading = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  function download() {
    try {
      downloadFile(preview.file, 'transcript.txt');
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      <p ref={heading} tabIndex={-1} className={help + ' outline-none'}>
        {m.conversation_import_selected({
          count: String(preview.turns.length),
          total: String(preview.conversation.messages.length),
        })}{' '}
        · UTF-8 · {preview.file.size.toLocaleString(preview.locale)} B
      </p>
      <p className={help}>{m.conversation_txt_help()}</p>
      <TranscriptFind text={preview.text} turns={preview.turns} choose={choose} />
      {error && <p role="alert">{m.conversation_import_download_failed()}</p>}
      <div className={row}>
        <Button type="button" className="ui-control shrink" variant="outline" onClick={back}>
          {m.contribute_back()}
        </Button>
        <Button type="button" className="ui-control" onClick={download}>
          <Download aria-hidden />
          {m.conversation_download()} TXT
        </Button>
      </div>
    </div>
  );
}

function Prepared({ conversation, selection, back, subset }: Input & { back: () => void; subset?: string[] }) {
  const current = useMemo(() => (subset ? { ...selection, messageIds: subset } : selection), [selection, subset]);
  const preview = useTranscript({ conversation, selection: current });
  const [picker, pick] = useState<{ file: Preview; source: number }>();
  if (!preview) return <p role="status">{m.candidate_loading()}</p>;
  if (preview === 'failed')
    return (
      <div className="grid justify-items-start gap-3">
        <p role="alert">{m.conversation_import_projection_error()}</p>
        <Button type="button" variant="outline" onClick={back}>
          {m.contribute_back()}
        </Button>
      </div>
    );
  if (picker?.file === preview)
    return (
      <TranscriptChoices
        conversation={conversation}
        file={preview}
        source={picker.source}
        back={() => pick(undefined)}
        review={(ids, edit) => <Prepared conversation={conversation} selection={selection} subset={ids} back={edit} />}
      />
    );
  return (
    <FileReview
      preview={preview}
      back={back}
      choose={subset || preview.turns.length < 2 ? undefined : (source) => pick({ file: preview, source })}
    />
  );
}

export function TranscriptReview({ conversation, selection, disabled }: Input & { disabled: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control shrink"
        disabled={disabled}
        onClick={() => show(true)}
      >
        <FileText aria-hidden />
        {m.conversation_txt_review()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={show}
        finalFocus={() => trigger.current ?? false}
        title="transcript.txt"
        className="sm:max-w-2xl"
        description={null}
        closeLabel={m.conversation_close()}
      >
        {open && !disabled && <Prepared conversation={conversation} selection={selection} back={() => show(false)} />}
      </ResponsiveDialog>
    </>
  );
}
