import { BLOCK, decode, encode, RemoteError } from '../host';
import type { FileSession } from './session';

type Progress = (bytes: number) => void;
type Transfer = { name: string; size: number };

async function cancel(host: FileSession) {
  await host.file({ type: 'cancel' }).catch(() => {});
}

export async function upload(host: FileSession, file: File, signal: AbortSignal, progress: Progress) {
  const { name, size } = file;
  let reply = await host.file({ type: 'upload', name, size });
  let offset = 0;
  while (reply.type === 'next') {
    let data: Uint8Array;
    try {
      data = new Uint8Array(await file.slice(offset, offset + BLOCK).arrayBuffer());
      if (!data.length) throw new RemoteError('The local file changed. Choose it again.');
      signal.throwIfAborted();
    } catch (error) {
      await cancel(host);
      throw error;
    }
    reply = await host.file({ type: 'chunk', data: encode(data) });
    offset += data.length;
    progress(offset);
  }
  if (reply.type !== 'done' || offset !== size) throw new RemoteError('The upload was incomplete.');
}

// The save picker can truncate an existing file as soon as the user confirms.
// Collect a browser-managed blob before offering any local download.
export async function download(host: FileSession, file: Transfer, signal: AbortSignal, progress: Progress) {
  const { name, size } = file;
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  // Consume concurrently so writes are bounded by browser backpressure.
  const result = new Response(readable, { headers: { 'Content-Type': 'application/octet-stream' } })
    .blob()
    .catch(() => null);
  try {
    let reply = await host.file({ type: 'download', name, size });
    let offset = 0;
    while (reply.type === 'chunk') {
      try {
        signal.throwIfAborted();
        const data = decode(reply.data);
        if (!data.length || offset + data.length > size) throw new RemoteError('The file changed. Refresh the folder.');
        await writer.write(data);
        offset += data.length;
        progress(offset);
        signal.throwIfAborted();
      } catch (error) {
        await cancel(host);
        throw error;
      }
      reply = await host.file({ type: 'next' });
    }
    if (reply.type !== 'done' || offset !== size) throw new RemoteError('The download was incomplete.');
    await writer.close();
    const blob = await result;
    signal.throwIfAborted();
    if (!blob || blob.size !== size) throw new Error();
    return blob;
  } catch (error) {
    await writer.abort().catch(() => {});
    signal.throwIfAborted();
    if (error instanceof RemoteError) throw error;
    throw new RemoteError('Could not prepare the download. Check free space or try a smaller file.');
  }
}
