import type { Attachment } from '@rezics/vault';
import { browserClient } from './browser';
import { downloadStream, saveAttachmentCopy } from './download';

export async function download(name: string, data: string | Uint8Array<ArrayBuffer>) {
  async function* bytes() {
    yield typeof data === 'string' ? new TextEncoder().encode(data) : data;
  }
  await downloadStream(name, bytes());
}

export function downloadAttachment(file: Attachment, chunks: AsyncIterable<Uint8Array<ArrayBuffer>>) {
  return browserClient ? saveAttachmentCopy(file.name, chunks) : downloadStream(file.name, chunks);
}
