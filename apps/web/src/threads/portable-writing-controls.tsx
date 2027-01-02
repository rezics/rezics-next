import { ActionBar } from '@rezics/ui/toolbar';
import { clickDownloadLink } from '../shell/local-download';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { PortableWriting, portableWritingLimits, type WritingSource } from './portable-writing';
import { PortableWritingPreview } from './portable-writing-preview';
import { portableErrorText, WritingRepairNotice, writingActionClass } from './portable-writing-feedback';

/** Bind to the existing composer visit, never another storage or editor snapshot owner. */
export function usePortableWriting(source: WritingSource, admitted: boolean) {
  const latest = useRef(source);
  latest.current = source;
  const [transfer, setTransfer] = useState<PortableWriting | null>(null);
  useLayoutEffect(() => {
    if (!admitted || !source.current()) {
      setTransfer(null);
      return;
    }
    const local = new PortableWriting(
      {
        signal: source.signal,
        current: () => latest.current.current(),
        revision: () => latest.current.revision(),
        replaceable: () => latest.current.replaceable(),
        snapshot: () => latest.current.snapshot(),
        replace: (body) => latest.current.replace(body),
        focus: () => latest.current.focus(),
      },
      {
        createURL: (blob) => URL.createObjectURL(blob),
        revokeURL: (url) => URL.revokeObjectURL(url),
        download: (url, filename) => {
          if (typeof HTMLAnchorElement === 'undefined' || !('download' in HTMLAnchorElement.prototype))
            throw new Error('Download unavailable');
          clickDownloadLink(url, filename);
        },
        copy: async (text) => {
          await navigator.clipboard.writeText(text);
        },
      },
    );
    setTransfer(local);
    return () => local.retire();
  }, [source.signal, admitted]);
  return transfer;
}

/** Redact synchronously on account/route retirement, including before React can commit a replacement. */
function usePrivateWritingRedaction(host: RefObject<HTMLDivElement | null>, signal: AbortSignal) {
  useLayoutEffect(() => {
    const redact = () => {
      const node = host.current;
      if (!node) return;
      node.hidden = true;
      // Clear controls before detaching their section, including references retained by a late callback.
      for (const field of node.querySelectorAll('textarea')) field.value = '';
      for (const preview of node.querySelectorAll<HTMLElement>('[data-private-writing]')) preview.textContent = '';
      for (const input of node.querySelectorAll('input[type="file"]')) (input as HTMLInputElement).value = '';
    };
    signal.addEventListener('abort', redact, { once: true });
    if (signal.aborted) redact();
    return () => signal.removeEventListener('abort', redact);
  }, [host, signal]);
}

export function PortableWritingToolbar({ transfer }: { transfer: PortableWriting }) {
  const state = useSyncExternalStore(transfer.subscribe, transfer.snapshot, transfer.snapshot);
  return (
    <Button
      type="button"
      variant="outline"
      className={writingActionClass}
      aria-expanded={state.open}
      onClick={transfer.toggle}
    >
      {m.thread_portable_files()}
    </Button>
  );
}

export function PortableWritingControls({
  dialog = false,
  transfer,
  signal,
  disabled,
  phase,
}: {
  dialog?: boolean;
  transfer: PortableWriting;
  signal: AbortSignal;
  disabled: boolean;
  phase: 'ready' | 'pending' | 'failed';
}) {
  const state = useSyncExternalStore(transfer.subscribe, transfer.snapshot, transfer.snapshot);
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const choice = useRef<ReturnType<PortableWriting['beginChoice']> | null>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const host = useRef<HTMLDivElement>(null);
  usePrivateWritingRedaction(host, signal);
  useLayoutEffect(() => {
    if (!state.download || !state.open) return;
    copyField.current?.focus();
    copyField.current?.select();
  }, [state.download, state.open]);
  if (!state.open) return null;
  const content = (
    <div
      ref={host}
      className={
        dialog
          ? 'min-w-0 space-y-4 wrap-anywhere'
          : 'mt-4 min-w-0 space-y-4 border-t border-border pt-4 [overflow-wrap:anywhere]'
      }
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          transfer.close();
        }
      }}
    >
      {dialog ? (
        <>
          <DialogTitle>{m.thread_portable_heading()}</DialogTitle>
          <DialogDescription>{m.thread_portable_privacy()}</DialogDescription>
        </>
      ) : (
        <>
          <h2 className="font-medium">{m.thread_portable_heading()}</h2>
          <p className="text-sm text-muted-foreground">{m.thread_portable_privacy()}</p>
        </>
      )}
      {disabled ? <p role="status">{m.thread_portable_error_busy()}</p> : null}
      {phase === 'failed' ? <p role="alert">{m.thread_portable_raw_warning()}</p> : null}
      <input
        ref={fileInput}
        type="file"
        className="sr-only"
        tabIndex={-1}
        accept=".json,.txt,.md,.markdown,application/json,text/plain,text/markdown"
        aria-label={m.thread_portable_choose()}
        disabled={disabled}
        onClick={() => {
          choice.current = transfer.beginChoice();
        }}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0] ?? null;
          event.currentTarget.value = '';
          const select = choice.current ?? transfer.beginChoice();
          choice.current = null;
          void select(file);
        }}
      />
      <ActionBar label={m.thread_portable_heading()} className="gap-2">
        <Button
          type="button"
          variant="outline"
          className={writingActionClass}
          disabled={disabled}
          onClick={() => fileInput.current?.click()}
        >
          {m.thread_portable_choose()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={writingActionClass}
          disabled={phase !== 'ready'}
          onClick={() => transfer.export('json')}
        >
          {m.thread_portable_export_json()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={writingActionClass}
          disabled={phase !== 'ready'}
          onClick={() => transfer.export('text')}
        >
          {m.thread_portable_export_text()}
        </Button>
        {phase === 'failed' ? (
          <Button type="button" variant="outline" className={writingActionClass} onClick={() => transfer.export('raw')}>
            {m.thread_portable_export_raw()}
          </Button>
        ) : null}
      </ActionBar>
      {state.reading ? (
        <div className="space-y-2">
          <p role="status">{m.thread_portable_reading()}</p>
          <Button type="button" variant="outline" className={writingActionClass} onClick={transfer.cancel}>
            {m.thread_portable_cancel()}
          </Button>
        </div>
      ) : null}
      {state.error ? <p role="alert">{portableErrorText(state.error)}</p> : null}
      {state.preview ? (
        <PortableWritingPreview preview={state.preview} transfer={transfer} disabled={disabled} />
      ) : null}
      {state.download ? (
        <section aria-labelledby={`${id}-export`} className="min-w-0 space-y-3" data-private-writing>
          <h3 id={`${id}-export`} className="font-medium">
            {state.download.kind === 'raw' ? m.thread_portable_export_raw() : m.thread_portable_export_preview()}
          </h3>
          {state.download.kind === 'raw' ? <p>{m.thread_portable_raw_warning()}</p> : null}
          {state.downloaded ? <p role="status">{m.thread_portable_download_started()}</p> : null}
          {state.download.kind !== 'raw' && state.download.byteLength > portableWritingLimits.fileBytes ? (
            <p role="alert">{m.thread_portable_large_export({ bytes: portableWritingLimits.fileBytes })}</p>
          ) : null}
          <WritingRepairNotice repairs={state.download.repairs} />
          <label htmlFor={`${id}-copy`} className="block text-sm">
            {m.thread_portable_copy_hint()}
          </label>
          <Textarea
            id={`${id}-copy`}
            ref={copyField}
            readOnly
            value={state.download.content}
            className="min-h-32 w-full min-w-0 font-mono text-sm"
          />
          <Button type="button" variant="outline" className={writingActionClass} onClick={() => void transfer.copy()}>
            {m.thread_portable_copy()}
          </Button>
          {state.copied ? <p role="status">{m.thread_portable_copied()}</p> : null}
        </section>
      ) : null}
      <Button type="button" variant="ghost" className={writingActionClass} onClick={transfer.close}>
        {m.thread_portable_close()}
      </Button>
    </div>
  );
  return dialog ? (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) transfer.close();
      }}
    >
      <DialogContent className="min-w-0 max-h-[85dvh] overflow-y-auto sm:max-w-2xl">{content}</DialogContent>
    </Dialog>
  ) : (
    content
  );
}
