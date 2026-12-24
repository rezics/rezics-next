/// <reference types="wicg-file-system-access" />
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

export async function download(host: FileSession, file: Transfer, signal: AbortSignal, progress: Progress) {
  const { name, size } = file;
  // Only the user can choose a destination. The native host never sees that path.
  const handle = await window.showSaveFilePicker({ suggestedName: name.replace(/[\\/:*?"<>|]/g, '_') });
  const writer = await handle.createWritable();
  try {
    let reply = await host.file({ type: 'download', name, size });
    let offset = 0;
    while (reply.type === 'chunk') {
      try {
        signal.throwIfAborted();
        const bytes = decode(reply.data);
        await writer.write(bytes);
        offset += bytes.length;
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
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}
