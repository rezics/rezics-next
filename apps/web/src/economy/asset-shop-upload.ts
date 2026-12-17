import { SHOP_CHUNK_BYTES, type ShopSubmission } from '@rezics/client';
import { localFileDigest } from '../features/catalogue/local-file-digest';
import type { ShopFile, ShopPublication } from './asset-shop';

export type Progress = (name: string, fraction: number, uploading: boolean) => void;
export type Publish = (command: ShopPublication) => Promise<ShopSubmission>;

export function receivedBytes(row: ShopSubmission, pin: ShopFile) {
  const count = Number(row.files.find((entry) => entry.sha256 === pin.sha256)?.received);
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > pin.size ||
    (count !== pin.size && count % SHOP_CHUNK_BYTES !== 0)
  )
    throw new Error('Invalid upload offset');
  return count;
}

function encoded(bytes: Uint8Array) {
  let data = '';
  for (let pos = 0; pos < bytes.length; pos += 8192) {
    data += String.fromCharCode(...bytes.subarray(pos, pos + 8192));
  }
  return btoa(data);
}

// A resumed selection must still be exactly the file the creators reviewed. A failed response
// can leave more bytes in storage. Refresh from the server before choosing an offset again.
export async function uploadAsset(
  row: ShopSubmission,
  pin: ShopFile,
  file: File,
  publish: Publish,
  signal: AbortSignal,
  progress: Progress,
) {
  if (file.name !== pin.name || file.size !== pin.size) throw new Error('File mismatch');
  const digest = await localFileDigest(file, signal, (fraction) => progress(file.name, fraction, false));
  if (digest.sha256 !== pin.sha256) throw new Error('Digest mismatch');
  let offset = receivedBytes(row, pin);
  const { submissionId, stamp } = row;
  while (offset < file.size) {
    signal.throwIfAborted();
    const end = Math.min(offset + SHOP_CHUNK_BYTES, file.size);
    const bytes = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    signal.throwIfAborted();
    if (bytes.length !== end - offset) throw new Error('Incomplete file read');
    const next = await publish({
      kind: 'upload',
      submissionId,
      stamp,
      offset,
      sha256: pin.sha256,
      data: encoded(bytes),
    });
    if (
      next.submissionId !== submissionId ||
      next.stamp !== stamp ||
      next.withdrawn ||
      receivedBytes(next, pin) !== end
    )
      throw new Error('Refresh the upload');
    offset = end;
    progress(file.name, offset / file.size, true);
    row = next;
  }
  return row;
}
