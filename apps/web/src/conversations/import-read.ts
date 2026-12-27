import type { ArchiveRequest, ArchiveResult } from './archive.worker';

// One operation at a time per worker. A cancelled attempt cannot finish
// against the next file, even if a message was already queued.
export function archiveReader() {
  let worker: Worker | undefined;
  function stop() {
    worker?.terminate();
    worker = undefined;
  }
  function read(request: ArchiveRequest, receive: (result: ArchiveResult) => void) {
    try {
      worker ??= new Worker(new URL('./archive.worker.ts', import.meta.url), { type: 'module' });
      const current = worker;
      function finish(result: ArchiveResult) {
        if (current !== worker) return;
        current.onmessage = current.onerror = current.onmessageerror = null;
        receive(result);
      }
      current.onerror = current.onmessageerror = () => finish({ kind: 'failed' });
      current.onmessage = ({ data }: MessageEvent<ArchiveResult>) => finish(data);
      current.postMessage(request);
    } catch {
      stop();
      receive({ kind: 'failed' });
    }
  }
  return { read, stop };
}
