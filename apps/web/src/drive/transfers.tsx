import {
  copyFile,
  DriveError,
  downloadStream,
  uploadFile,
  type DriveCall,
  type DriveUploadOptions,
} from '@rezics/client/drive';
import { DRIVE_CHUNK_BYTES, type DriveNode, type DriveUpload, type DriveVersion } from '@rezics/operations/drive';
import { Button } from '@rezics/ui/shadcn/button';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { ArrowUpFromLine, Download, Pause, Play, X } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { bytes, date, failure, Pages, useCommand, useDrive } from './state';

type UploadTarget = { parentId: string | null; replace?: DriveNode; resume?: DriveUpload };
type Job = { file: File | DriveVersion; options: DriveUploadOptions };
const Queue = createContext<{
  busy: boolean;
  start(files: File[], target: UploadTarget): void;
  copy(files: { name: string; version: DriveVersion }[], parentId: string | null): void;
} | null>(null);

// One active file and one outstanding chunk. Keep the local file across pauses and route-local folder changes.
export function Transfers({ children }: { children: ReactNode }) {
  const { call, refresh, can } = useDrive();
  const allowed = can('upload');
  const running = useRef<AbortController | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [progress, update] = useState<number>();
  const [paused, pause] = useState(false);
  const [canceling, cancel] = useState(false);
  const [issue, report] = useState<string>();
  useLayoutEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );

  useLayoutEffect(() => {
    if (!allowed) {
      running.current?.abort();
      running.current = null;
      setJobs([]);
    }
  }, [allowed]);

  async function send(queue: Job[]) {
    if (running.current || !allowed) return;
    const controller = new AbortController();
    running.current = controller;
    pause(false);
    report(undefined);
    try {
      while (queue.length) {
        const { file, options } = queue[0]!;
        setJobs(queue);
        update(undefined);
        const transfer: DriveUploadOptions = {
          ...options,
          signal: controller.signal,
          onProgress(bytes, upload) {
            if (running.current !== controller) return;
            options.resume = upload;
            update(bytes);
          },
        };
        if ('fileId' in file) await copyFile(call, file, transfer);
        else await uploadFile(call, file, transfer);
        if (running.current !== controller) return;
        queue = queue.slice(1);
        setJobs(queue);
        refresh(m.drive_updated());
        if (controller.signal.aborted) break;
      }
    } catch (error) {
      if (running.current === controller) {
        if (!controller.signal.aborted) report(failure(error, true));
        refresh();
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        pause(true);
      }
    }
  }

  function start(files: File[], { parentId, replace, resume }: UploadTarget) {
    if (jobs.length || running.current || !files.length) return;
    void send(
      files.map((file) => ({
        file,
        options: {
          name: resume?.name ?? replace?.name ?? file.name.trim().normalize('NFC'),
          parentId,
          key: crypto.randomUUID(),
          ...(replace ? { replace: { id: replace.id, revision: replace.revision } } : {}),
          ...(resume ? { resume } : {}),
        },
      })),
    );
  }

  function copy(files: { name: string; version: DriveVersion }[], parentId: string | null) {
    if (jobs.length || running.current || !can('read') || !files.length) return;
    void send(
      files.map(({ name, version }) => ({ file: version, options: { name, parentId, key: crypto.randomUUID() } })),
    );
  }

  const active = jobs[0];
  const copying = active && 'fileId' in active.file;
  const size = active && ('fileId' in active.file ? active.file.bytes : active.file.size);
  async function dismiss(job: Job) {
    if ('fileId' in job.file && job.options.resume) {
      cancel(true);
      const id = job.options.resume.id;
      try {
        await call('cancel', { id }, id + '-cancel');
      } catch (error) {
        if (!(error instanceof DriveError && error.status === 404)) {
          report(failure(error, true));
          refresh();
          return;
        }
      } finally {
        cancel(false);
      }
    }
    setJobs([]);
    refresh();
  }
  return (
    <Queue value={{ busy: !!active, start, copy }}>
      {active && (
        <div className="grid min-w-0 gap-2 border-y py-3 text-sm">
          <ActionBar
            label={m.drive_uploads()}
            context={
              <span role="status">
                {active.options.name} ·{' '}
                {paused
                  ? m.library_state_paused()
                  : progress === undefined
                    ? m.candidate_loading()
                    : bytes(progress) + ' / ' + bytes(size!)}
                {jobs.length > 1 && ' · +' + (jobs.length - 1)}
              </span>
            }
          >
            {paused ? (
              <>
                <ToolbarButton
                  label={m.library_continue()}
                  icon={<Play />}
                  disabled={canceling}
                  onClick={() => void send(jobs)}
                />
                <ToolbarButton
                  label={copying ? m.action_cancel() : m.conversation_close()}
                  icon={<X />}
                  disabled={canceling}
                  onClick={() => void dismiss(active)}
                />
              </>
            ) : (
              <ToolbarButton label={m.drive_pause()} icon={<Pause />} onClick={() => running.current?.abort()} />
            )}
          </ActionBar>
          <progress
            className="h-1 w-full accent-primary"
            aria-label={active.options.name}
            max={size || 1}
            value={progress}
          />
          {issue && (
            <p role="alert" className="text-destructive">
              {issue}
            </p>
          )}
          {paused && !copying && active.options.resume && (
            <p className="text-muted-foreground">{m.drive_resume_hint()}</p>
          )}
        </div>
      )}
      {children}
    </Queue>
  );
}

export function useUploadPicker(props: UploadTarget) {
  const queue = useContext(Queue);
  const input = useRef<HTMLInputElement>(null);
  const label = props.replace ? m.drive_version() : props.resume ? m.drive_resume() : m.drive_upload();
  return {
    label,
    disabled: !queue || queue.busy,
    copy: queue?.copy,
    open: () => input.current?.click(),
    input: (
      <input
        ref={input}
        type="file"
        aria-label={label}
        hidden
        multiple={!props.replace && !props.resume}
        onChange={(event) => {
          queue?.start(Array.from(event.target.files ?? []), props);
          event.target.value = '';
        }}
      />
    ),
  };
}

export function UploadButton(props: UploadTarget) {
  const picker = useUploadPicker(props);
  return (
    <>
      {picker.input}
      <ToolbarButton
        variant={props.resume || props.replace ? 'outline' : 'default'}
        icon={<ArrowUpFromLine />}
        label={picker.label}
        disabled={picker.disabled}
        onClick={picker.open}
      />
    </>
  );
}

export function Uploads() {
  const { can } = useDrive();
  return (
    <>
      {!can('read') && (
        <div>
          <UploadButton parentId={null} />
        </div>
      )}
      <p className="text-sm text-muted-foreground">{m.drive_resume_hint()}</p>
      <Pages title={m.drive_uploads()} operation="uploads" input={{}}>
        {(page) => (
          <ul className="divide-y">
            {page.items.map((upload) => (
              <Pending key={upload.id} upload={upload} />
            ))}
          </ul>
        )}
      </Pages>
    </>
  );
}

function Pending({ upload }: { upload: DriveUpload }) {
  const [confirm, setConfirm] = useState(false);
  const command = useCommand();
  const busy = useContext(Queue)?.busy || command.busy;
  return (
    <li className="grid min-w-0 gap-2 py-4">
      <h2 className="font-medium">{upload.name}</h2>
      <p className="text-sm text-muted-foreground">
        {bytes(Math.min(upload.bytes, upload.nextIndex * DRIVE_CHUNK_BYTES))} / {bytes(upload.bytes)} ·{' '}
        {m.economy_expires_at()} {date(upload.expiresAt, true)}
      </p>
      <ActionBar label={m.drive_uploads()}>
        {confirm ? (
          <>
            <ToolbarButton label={m.action_cancel()} disabled={busy} onClick={() => setConfirm(false)} />
            <ToolbarButton
              label={m.drive_cancel_upload()}
              variant="destructive"
              disabled={busy}
              onClick={() => void command.run('cancel', { id: upload.id })}
            />
          </>
        ) : (
          <>
            <UploadButton parentId={upload.parentId} resume={upload} />
            <ToolbarButton label={m.drive_cancel_upload()} disabled={busy} onClick={() => setConfirm(true)} />
          </>
        )}
      </ActionBar>
      {command.feedback}
    </li>
  );
}

type Picker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;

function saveObject(file: Blob, name: string, cleanup?: () => void) {
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(file);
  anchor.download = name;
  anchor.rel = 'noopener';
  anchor.click();
  function release() {
    window.clearTimeout(timer);
    window.removeEventListener('pagehide', release);
    URL.revokeObjectURL(anchor.href);
    cleanup?.();
  }
  const timer = window.setTimeout(release, 60_000);
  window.addEventListener('pagehide', release, { once: true });
}

// A bounded fallback for browsers without a save dialog. Stage large files on disk before handing them to the browser.
async function save(
  call: DriveCall,
  name: string,
  version: DriveVersion,
  shareId: string | undefined,
  signal: AbortSignal,
  report: (bytes: number) => void,
) {
  let written = 0;
  const stream = () =>
    downloadStream(call, version, shareId).pipeThrough(
      new TransformStream<Uint8Array, Uint8Array<ArrayBuffer>>({
        transform(chunk, controller) {
          written += chunk.byteLength;
          report(written);
          controller.enqueue(Uint8Array.from(chunk));
        },
      }),
      { signal },
    );
  const picker = (window as Window & { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (picker) {
    const handle = await picker.call(window, { suggestedName: name });
    signal.throwIfAborted();
    await stream().pipeTo(await handle.createWritable(), { signal });
    return;
  }
  if (version.bytes <= 32 * 1024 ** 2) {
    const file = await new Response(stream()).blob();
    signal.throwIfAborted();
    saveObject(file, name);
    return;
  }
  const folder = await navigator.storage.getDirectory();
  const path = 'drive-' + crypto.randomUUID();
  const remove = () => void folder.removeEntry(path).catch(() => undefined);
  try {
    const handle = await folder.getFileHandle(path, { create: true });
    await stream().pipeTo(await handle.createWritable(), { signal });
    const file = await handle.getFile();
    signal.throwIfAborted();
    saveObject(file, name, remove);
  } catch (error) {
    remove();
    throw error;
  }
}

export function DownloadButton({
  name,
  version,
  shareId,
  compact,
}: {
  name: string;
  version: DriveVersion;
  shareId?: string;
  compact?: boolean;
}) {
  const { call } = useDrive();
  const current = useRef<AbortController | null>(null);
  const [progress, update] = useState<number>();
  const [issue, report] = useState<string>();
  useLayoutEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [version.id, shareId],
  );

  async function download() {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    report(undefined);
    update(0);
    try {
      await save(call, name, version, shareId, controller.signal, update);
    } catch (error) {
      if (!controller.signal.aborted && !(error instanceof DOMException && error.name === 'AbortError'))
        report(failure(error));
    } finally {
      controller.abort();
      if (current.current === controller) {
        current.current = null;
        update(undefined);
      }
    }
  }
  if (compact) {
    const label =
      (progress === undefined ? m.conversation_download() : m.action_cancel() + ' · ' + bytes(progress)) + ' · ' + name;
    return (
      <>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          title={label}
          onClick={() => (progress === undefined ? void download() : current.current?.abort())}
        >
          {progress === undefined ? <Download aria-hidden /> : <X aria-hidden />}
        </Button>
        {progress !== undefined && (
          <progress
            className="col-span-full h-1 w-full accent-primary"
            aria-label={name}
            max={version.bytes}
            value={progress}
          />
        )}
        {issue && (
          <p role="alert" className="col-span-full pb-2 text-sm text-destructive">
            {issue}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      {progress === undefined ? (
        <ToolbarButton label={m.conversation_download()} icon={<Download />} onClick={() => void download()} />
      ) : (
        <ToolbarButton
          label={m.action_cancel() + ' · ' + bytes(progress)}
          icon={<X />}
          onClick={() => current.current?.abort()}
        />
      )}
      {issue && (
        <p role="alert" className="text-destructive text-sm">
          {issue}
        </p>
      )}
    </>
  );
}
