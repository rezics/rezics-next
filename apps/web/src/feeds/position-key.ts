import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

// Coordinates can match a freshly admitted item without keeping its ID, title or destination.
export function positionKey(value: string) {
  return bytesToHex(sha256(new TextEncoder().encode(value)));
}
