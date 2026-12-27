import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Copy, Download, FileText, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import { browserPublicOrigin } from '../../../shell/origin';
import { copyPostReferenceDestination } from '../../../threads/post-reference-copy';
import type { Presentation } from './presentation';
import { comparisonText } from './text';

type Props = { presentation: Presentation; current: () => boolean };

export function ComparisonExport(props: Props) {
  const o = { locale: props.presentation.locale as never };
  const close = useRef<HTMLButtonElement>(null);
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" className="ui-control" />}>
        <FileText aria-hidden />
        {m.subject_compare_export({}, o)}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        initialFocus={close}
        className="max-h-[92dvh] gap-3 overflow-y-auto p-4 wrap-anywhere sm:max-w-2xl sm:p-6"
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <DialogTitle>{m.subject_compare_export_title({}, o)}</DialogTitle>
          <DialogClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-control"
                aria-label={m.report_copy_recovery_close({}, o)}
              />
            }
            ref={close}
          >
            <X aria-hidden />
          </DialogClose>
        </div>
        <DialogDescription>{m.subject_compare_export_scope({}, o)}</DialogDescription>
        <Preview {...props} />
      </DialogContent>
    </Dialog>
  );
}

/** The dialog owns one prepared text. Nothing is stored or fetched on open, copy or download. */
function Preview({ presentation, current }: Props) {
  const o = { locale: presentation.locale as never };
  const field = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [text] = useState(() => {
    try {
      return comparisonText(presentation, browserPublicOrigin(), new Date());
    } catch {
      return;
    }
  });
  if (!text) return <p role="alert">{m.subject_compare_export_unavailable({}, o)}</p>;

  function recover(message: string) {
    if (!current() || !field.current?.isConnected) return;
    setMessage(message);
    field.current.focus();
    field.current.select();
  }
  async function copy() {
    if (!current() || pending || !text) return;
    setPending(true);
    setMessage('');
    try {
      if ((await copyPostReferenceDestination(text, navigator.clipboard)) === 'success') {
        setMessage(m.thread_portable_copied({}, o));
        return;
      }
    } catch {
      // Some hosts deny access to the clipboard object itself.
    } finally {
      setPending(false);
    }
    recover(m.thread_portable_error_copy({}, o));
  }
  function download() {
    if (!current() || pending || !text) return;
    try {
      downloadLocalBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'rezics-comparison.txt');
      setMessage(m.subject_compare_export_requested({}, o));
    } catch {
      recover(m.conversation_import_download_failed({}, o));
    }
  }
  return (
    <>
      <Textarea
        ref={field}
        readOnly
        dir="auto"
        aria-label={m.subject_compare_export_title({}, o)}
        className="h-[48dvh] min-w-0 field-sizing-fixed overscroll-contain wrap-anywhere"
        spellCheck={false}
        value={text}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" className="ui-control" aria-disabled={pending} aria-busy={pending} onClick={copy}>
          <Copy aria-hidden />
          {m.thread_draft_copy({}, o)}
        </Button>
        <Button type="button" className="ui-control" variant="outline" disabled={pending} onClick={download}>
          <Download aria-hidden />
          {m.cite_text({}, o)}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {message}
      </p>
    </>
  );
}
