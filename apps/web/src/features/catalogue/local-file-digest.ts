export type Digest = { size: number; sha256: string };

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
