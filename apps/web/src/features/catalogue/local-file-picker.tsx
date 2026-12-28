import { ProgressRow } from '@rezics/ui/progress-row';
import { Button } from '@rezics/ui/shadcn/button';
import { FileCheck } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { localFileDigest, type Digest } from './local-file-digest';

type Selection =
  | { state: 'reading'; name: string; fraction: number }
  | { state: 'ready'; name: string; value: Digest }
  | { state: 'error'; name: string };

export function LocalFileDigest({ locale, children }: { locale: string; children: (digest: Digest) => ReactNode }) {
  const o = { locale: locale as never };
  const picker = useRef<HTMLInputElement>(null);
  const task = useRef<AbortController | undefined>(undefined);
  const [selection, setSelection] = useState<Selection>();
  useEffect(() => () => task.current?.abort(), []);
  function clear() {
    task.current?.abort();
    task.current = undefined;
    setSelection(undefined);
  }
  async function read(file: File) {
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    const name = file.name;
    setSelection({ state: 'reading', name, fraction: 0 });
    try {
      let last = 0;
      const value = await localFileDigest(file, signal, (fraction) => {
        if (fraction - last >= 0.01 && !signal.aborted) {
          setSelection({ state: 'reading', name, fraction });
          last = fraction;
        }
      });
      if (!signal.aborted) setSelection({ state: 'ready', name, value });
    } catch {
      if (!signal.aborted) setSelection({ state: 'error', name });
    }
  }
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <p className="text-muted-foreground">{m.file_source_local({}, o)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          hidden
          ref={picker}
          aria-label={m.asset_tool_file({}, o)}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void read(file);
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()}>
          <FileCheck aria-hidden />
          {m.asset_tool_file({}, o)}
        </Button>
        {selection && (
          <Button type="button" variant="ghost" size="sm" onClick={clear}>
            {selection.state === 'reading' ? m.candidate_cancel({}, o) : m.file_source_clear({}, o)}
          </Button>
        )}
      </div>
      {selection && (
        <p className="break-all">
          <bdi>{selection.name}</bdi>
        </p>
      )}
      {selection?.state === 'reading' && (
        <ProgressRow
          label={'SHA-256 ' + new Intl.NumberFormat(locale, { style: 'percent' }).format(selection.fraction)}
          value={selection.fraction}
        />
      )}
      {selection?.state === 'error' && <p role="alert">{m.file_source_failed({}, o)}</p>}
      {selection?.state === 'ready' && children(selection.value)}
    </div>
  );
}
