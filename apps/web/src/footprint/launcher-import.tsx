import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ImportFileField } from '../features/import-review/file-field';
import { useEffect, useRef, useState } from 'react';
import { FootprintSubjectPicker, type ProgressPickerSubject } from './subject-picker';
import { m } from '../paraglide/messages.js';
import { changeFootprint, type EntryInput } from './server';

const header = '{"format":"rezics-launcher-footprints","version":1}';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d\d\dZ$/;

async function* lines(file: File) {
  const reader = file
    .stream()
    .pipeThrough(new TextDecoderStream('utf-8', { fatal: true }))
    .getReader();
  let pending = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      pending += chunk.value;
      let end = pending.indexOf('\n');
      while (end >= 0) {
        if (end > 1024) throw new Error('Invalid footprint export');
        yield pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        end = pending.indexOf('\n');
      }
      if (pending.length > 1024) throw new Error('Invalid footprint export');
    }
    if (pending) yield pending;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function record(line: string): EntryInput & { originId: string } {
  const item: unknown = JSON.parse(line);
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid footprint');
  const data = item as Record<string, unknown>;
  const { targetId, originId, startedAt, endedAt, durationSeconds } = data;
  if (
    Object.keys(data).length !== 5 ||
    typeof targetId !== 'string' ||
    !uuid.test(targetId) ||
    typeof originId !== 'string' ||
    !uuid.test(originId) ||
    typeof startedAt !== 'string' ||
    !instant.test(startedAt) ||
    typeof endedAt !== 'string' ||
    !instant.test(endedAt) ||
    typeof durationSeconds !== 'number' ||
    !Number.isSafeInteger(durationSeconds) ||
    durationSeconds < 0 ||
    durationSeconds > 2678400
  )
    throw new Error('Invalid footprint');
  return { targetId, originId, startedAt, endedAt, durationSeconds };
}

export function LauncherImport({
  viewer,
  csrfToken,
  disabled,
  reload,
}: {
  viewer: string;
  csrfToken: string;
  disabled: boolean;
  reload: () => Promise<void>;
}) {
  const run = useRef<AbortController | null>(null);
  useEffect(() => () => run.current?.abort(), []);
  const [file, setFile] = useState<File | null>(null);
  const [software, setSoftware] = useState<ProgressPickerSubject[]>([]);
  const [device, setDevice] = useState<ProgressPickerSubject[]>([]);
  const [pending, setPending] = useState(false);
  const [count, setCount] = useState(0);
  const [failure, setFailure] = useState(false);
  const [complete, setComplete] = useState(false);
  const busy = pending || disabled;
  async function importFile() {
    if (!file || busy) return;
    const controller = new AbortController();
    run.current = controller;
    setPending(true);
    setFailure(false);
    setComplete(false);
    let position = 0;
    let imported = count;
    try {
      const stream = lines(file);
      const first = await stream.next();
      if (first.value !== header) {
        await stream.return(undefined);
        throw new Error('Unknown footprint export');
      }
      for await (const line of stream) {
        controller.signal.throwIfAborted();
        if (!line) continue;
        const item = record(line);
        position += 1;
        if (position <= count) continue;
        const body = {
          ...item,
          ...(software[0] ? { softwareId: software[0].id } : {}),
          ...(device[0] ? { deviceId: device[0].id } : {}),
        };
        const result = await changeFootprint({
          data: { viewer, csrfToken, key: item.originId, mutation: { action: 'create', body } },
        });
        controller.signal.throwIfAborted();
        if (!result.saved) throw new Error('Footprint import was refused');
        imported += 1;
        setCount(imported);
      }
      setComplete(true);
    } catch {
      if (!controller.signal.aborted) setFailure(true);
    } finally {
      if (!controller.signal.aborted) {
        setPending(false);
        if (imported > count) await reload();
      }
      if (run.current === controller) run.current = null;
    }
  }
  return (
    <details className="space-y-3 border-t border-border pt-3">
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium">
        {m.footprint_import_launcher()}
      </NativeDisclosureSummary>
      <ImportFileField
        label={m.footprint_choose_export()}
        accept=".jsonl,application/x-ndjson"
        disabled={busy}
        onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          setCount(0);
          setFailure(false);
          setComplete(false);
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FootprintSubjectPicker
          label={m.footprint_software()}
          value={software}
          disabled={busy || count > 0}
          onValueChange={(items) => setSoftware(items.slice(-1))}
        />
        <FootprintSubjectPicker
          label={m.footprint_device()}
          value={device}
          disabled={busy || count > 0}
          onValueChange={(items) => setDevice(items.slice(-1))}
        />
      </div>
      {file && !complete && (
        <Button className="ui-control" type="button" variant="outline" disabled={busy} onClick={() => void importFile()}>
          {failure ? m.footprint_retry() : m.footprint_import_launcher()}
        </Button>
      )}
      {(pending || count > 0 || complete) && <p role="status">{m.footprint_imported({ count })}</p>}
      {failure && <p role="alert">{m.footprint_import_failed()}</p>}
    </details>
  );
}
