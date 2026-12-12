import { _SHA256 } from '@noble/hashes/sha2.js';
import { chunkBytes } from './contract.ts';

// Only whole, 64-byte-aligned chunks precede a checkpoint. The eight SHA-256 words
// and committed chunk count suffice to continue after a restart on another server.
export class ArchiveHash extends _SHA256 {
  constructor(index: number, checkpoint: Buffer | null) {
    super();
    if (index === 0 && checkpoint === null) return;
    if (!checkpoint || checkpoint.length !== 32 || index === 0) throw new Error('Invalid private file checkpoint');
    this.set(
      checkpoint.readInt32BE(0),
      checkpoint.readInt32BE(4),
      checkpoint.readInt32BE(8),
      checkpoint.readInt32BE(12),
      checkpoint.readInt32BE(16),
      checkpoint.readInt32BE(20),
      checkpoint.readInt32BE(24),
      checkpoint.readInt32BE(28),
    );
    this.length = index * chunkBytes;
  }

  checkpoint() {
    if (this.length % chunkBytes !== 0) throw new Error('Unaligned private file checkpoint');
    const state = Buffer.alloc(32);
    this.get().forEach((word, i) => state.writeInt32BE(word | 0, i * 4));
    return state;
  }
}
