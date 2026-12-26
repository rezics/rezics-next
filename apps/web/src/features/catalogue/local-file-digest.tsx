import { ProgressRow } from '@rezics/ui/progress-row';
import { Button } from '@rezics/ui/shadcn/button';
import { FileCheck } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';

type Digest = { size: number; sha256: string };
type Selection =
  | { state: 'reading'; name: string; fraction: number }
  | { state: 'ready'; name: string; value: Digest }
  | { state: 'error'; name: string };

/** Process one MiB at a time so a large release never needs a whole-file buffer. */
export async function localFileDigest(
  file: Blob,
  signal: AbortSignal,
  progress: (fraction: number) => void,
): Promise<Digest> {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('Expected a nonempty file.');
  const { sha256 } = await import('@noble/hashes/sha2.js');
  signal.throwIfAborted();
  const hash = sha256.create();
  const block = 1024 * 1024;
  try {
    for (let offset = 0; offset < file.size; offset += block) {
      signal.throwIfAborted();
      const end = Math.min(file.size, offset + block);
      const bytes = await file.slice(offset, end).arrayBuffer();
      signal.throwIfAborted();
      if (bytes.byteLength !== end - offset) throw new Error('Incomplete local file read.');
      hash.update(new Uint8Array(bytes));
      progress(end / file.size);
    }
    signal.throwIfAborted();
    return {
      size: file.size,
      sha256: Array.from(hash.digest(), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    };
  } finally {
    hash.destroy();
  }
}

export function FileDigestValue({
  size,
  sha256,
  locale,
  full = true,
  peers,
}: Partial<Digest> & { locale: string; full?: boolean; peers?: readonly string[] }) {
  return (
    <div dir="ltr" className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
      {size !== undefined && <span className="tabular-nums">{new Intl.NumberFormat(locale).format(size)} B</span>}
      {sha256 && (
        <span className="inline-flex min-w-0 max-w-full items-baseline gap-2">
          <span className="shrink-0 text-xs text-muted-foreground">SHA-256</span>
          <ResourceIdentifier value={sha256} label="SHA-256" locale={locale} full={full} peers={peers} />
        </span>
      )}
    </div>
  );
}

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
