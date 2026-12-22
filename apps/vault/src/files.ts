import type { Attachment } from '@rezics/vault';
import { downloadStream } from './download';

export function download(name: string, data: string | Uint8Array<ArrayBuffer>) {
  async function* bytes() {
    yield typeof data === 'string' ? new TextEncoder().encode(data) : data;
  }
  return downloadStream(name, bytes());
}

export function downloadAttachment(file: Attachment, chunks: AsyncIterable<Uint8Array<ArrayBuffer>>) {
  return downloadStream(file.name, chunks);
}
