import { _SHA256 } from '@noble/hashes/sha2.js';

// Only whole, 64-byte-aligned chunks precede a checkpoint. The eight SHA-256 words
// and committed chunk count suffice to continue after a restart on another server.
export class ArchiveHash extends _SHA256 {
  constructor(
    index: number,
    checkpoint: Buffer | null,
    private readonly chunkBytes: number,
  ) {
    super();
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      chunkBytes < 1 ||
      chunkBytes % 64 !== 0 ||
      !Number.isSafeInteger(chunkBytes) ||
      !Number.isSafeInteger(index * chunkBytes)
    )
      throw new RangeError('Invalid file checkpoint boundary');
    if (index === 0 && checkpoint === null) return;
    if (!checkpoint || checkpoint.length !== 32 || index === 0) throw new Error('Invalid private file checkpoint');
    for (let i = 0; i < this.S.length; i++) this.S[i] = checkpoint.readInt32BE(i * 4);
    this.length = index * chunkBytes;
  }

  checkpoint() {
    if (this.length % this.chunkBytes !== 0) throw new Error('Unaligned private file checkpoint');
    const state = Buffer.alloc(32);
    this.S.forEach((word, i) => state.writeInt32BE(word, i * 4));
    return state;
  }
}
