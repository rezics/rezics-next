import { useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import type { Content } from '@rezics/vault';
import { browserClient } from './browser';
import { items } from './messages';
import { Failure, useTask } from './ui';

export function AttachmentName({ file }: { file: Pick<File, 'name' | 'size'> }) {
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <bdi className="font-medium wrap-anywhere">{file.name}</bdi>
      <span className="text-xs text-muted-foreground">
        {file.size.toLocaleString()} {file.size === 1 ? 'byte' : 'bytes'}
      </span>
    </div>
  );
}

export function useAttachment(saved: Content['file'], required: boolean, disabled: boolean) {
  const input = useRef<HTMLInputElement>(null);
  // undefined keeps the saved version, null explicitly removes it on save.
  const [selection, select] = useState<File | null>();
  const { pending, error, run, clearError } = useTask();
  const current = selection === undefined ? saved : selection;
  const label = current ? items.replace : items.attach;
  function choose() {
    const picker = window as Window & { showOpenFilePicker?: () => Promise<FileSystemFileHandle[]> };
    clearError();
    // An unrestricted Android file input also requests capture permissions.
    // Ask for a document and retain only its File for this edit.
    const pick = browserClient && picker.showOpenFilePicker?.bind(picker);
    if (!pick) return input.current?.click();
    run(async () => {
      try {
        const [handle] = await pick();
        if (handle) select(await handle.getFile());
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        throw Error('Couldn’t open the file. Choose a local copy and try again.');
      }
    });
  }
  const blocked = disabled || pending;
  return {
    file: selection,
    blocked: pending || (required && !current),
    field: (
      <div className="grid min-w-0 gap-2">
        <div role="status" className="grid min-w-0 gap-1">
          {current && <AttachmentName file={current} />}
          {saved && selection !== undefined && (
            <p className="text-xs text-muted-foreground wrap-anywhere">
              {selection ? 'Replaces' : 'Removes'} <bdi>{saved.name}</bdi> when you save.
            </p>
          )}
          {required && !current && <span className="text-sm">Choose a file to save this attachment.</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            hidden
            type="file"
            ref={input}
            aria-label={label}
            disabled={blocked}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) select(file);
              event.currentTarget.value = '';
            }}
          />
          <Button type="button" variant="outline" disabled={blocked} onClick={choose}>
            <Paperclip />
            {label}
          </Button>
          {selection !== undefined ? (
            <Button
              type="button"
              variant="ghost"
              disabled={blocked}
              onClick={() => {
                clearError();
                select(undefined);
              }}
            >
              {saved ? (selection ? 'Undo replacement' : 'Undo removal') : 'Clear selection'}
            </Button>
          ) : saved && !required ? (
            <Button
              type="button"
              variant="ghost"
              disabled={blocked}
              onClick={() => {
                clearError();
                select(null);
              }}
            >
              Remove file
            </Button>
          ) : null}
        </div>
        <Failure message={error} />
      </div>
    ),
  };
}
