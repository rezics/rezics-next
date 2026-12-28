import { useLayoutEffect, useRef, useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { currentClipboard, writeCodeToClipboard } from '../threads/wide-document-copy';
import type { VisitorMemoCopy } from './memo-visitor-export';
import { knowledgeControl } from './workspace';

const deliveryMessage = {
  requested: () => m.notes_visitor_check(),
  blocked: () => m.thread_portable_error_download(),
  copying: () => m.notes_visitor_copying(),
  copied: () => m.notes_visitor_paste(),
  partial: () => m.thread_portable_copy_hint(),
  denied: () => m.thread_portable_error_copy(),
};
type Delivery = keyof typeof deliveryMessage;

export type ReviewActions = { current: () => boolean; confirm: () => void };

export function CopyDelivery({
  result,
  current,
  confirm,
  json,
}: {
  current: () => boolean;
  confirm?: () => void;
  result: VisitorMemoCopy;
  json: boolean;
}) {
  const { text } = result;
  const file = result.state === 'ready' ? result : null;
  const [delivery, setDelivery] = useState<Delivery>();
  const [source, setSource] = useState(!json);
  const selection = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const confirmation = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (delivery === 'denied' || delivery === 'blocked') select();
      else confirmation.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [delivery]);

  function select() {
    if (!current()) return;
    selection.current?.focus();
    selection.current?.select();
    selection.current?.scrollIntoView({ block: 'nearest' });
  }
  async function copy() {
    if (!current()) return;
    setDelivery('copying');
    const copied = await writeCodeToClipboard(text, currentClipboard());
    if (!mounted.current || !current()) return;
    setDelivery(copied === 'copied' ? 'copied' : 'denied');
    if (copied !== 'copied') setSource(true);
  }
  function download() {
    if (!file || !current()) return;
    try {
      if (!('download' in HTMLAnchorElement.prototype)) throw new Error('No browser download');
      downloadLocalBlob(new Blob([file.bytes], { type: file.mediaType }), file.filename);
      setDelivery('requested');
    } catch {
      setDelivery('blocked');
      setSource(true);
    }
  }

  return (
    <div className="min-w-0 space-y-3 text-sm">
      {file && (
        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]" dir="auto">
          {m.thread_portable_format({ format: file.filename, bytes: file.bytes.length })}
        </p>
      )}
      {file === null && <p role="alert">{m.notes_visitor_limit()}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className={knowledgeControl}
          disabled={!file || delivery === 'copying'}
          onClick={download}
        >
          <Download aria-hidden />
          {m.notes_export_download()} {json ? '.json' : '.txt'}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          disabled={delivery === 'copying'}
          onClick={copy}
        >
          <Copy aria-hidden />
          {m.notes_export_copy()}
        </Button>
        {json && !source && (
          <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => setSource(true)}>
            {m.notes_export_full()}
          </Button>
        )}
      </div>
      {delivery && (
        <p role="status">
          {json && delivery === 'copied' ? m.notes_visitor_json_paste() : deliveryMessage[delivery]()}
        </p>
      )}
      {source && (
        <Textarea
          readOnly
          autoComplete="off"
          spellCheck={false}
          aria-label={m.thread_portable_export_preview()}
          ref={selection}
          className="h-44 max-h-64 [field-sizing:fixed] text-base"
          dir="auto"
          value={text}
          onCopy={(event) => {
            if (!current()) {
              event.preventDefault();
              return;
            }
            if (delivery === 'copying') return;
            const { currentTarget } = event;
            const complete =
              currentTarget.selectionStart === 0 && currentTarget.selectionEnd === currentTarget.value.length;
            setDelivery(complete ? 'copied' : 'partial');
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 empty:hidden">
        {source && (
          <Button type="button" className={knowledgeControl} variant="ghost" onClick={select}>
            {m.notes_visitor_select()}
          </Button>
        )}
        {confirm && (delivery === 'requested' || delivery === 'copied') && (
          <Button type="button" className={knowledgeControl} variant="outline" ref={confirmation} onClick={confirm}>
            {m.notes_visitor_confirm()}
          </Button>
        )}
      </div>
    </div>
  );
}
