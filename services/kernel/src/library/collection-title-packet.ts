import { isUtf8 } from 'node:buffer';
import type { CollectionTitleKey } from './contract/index.ts';
import { unavailable } from './direct-collection-proof.ts';

/** Freeze the exact projected bytes before confirmation. A repeated terminal
 * still owes a matching answer at every position, but only one native write. */
export function titlePacket(terminals: readonly string[], values: readonly CollectionTitleKey[]) {
  if (!Array.isArray(values) || terminals.length > 100 || values.length !== terminals.length) unavailable();
  const positions = new Map<string, number>();
  const ids: string[] = [];
  const encoded: string[] = [];
  const proofs: string[] = [];
  for (const [i, terminal] of terminals.entries()) {
    const point = values[i];
    if (!point || point.terminal !== terminal) unavailable();
    const { key, proof } = point;
    if (
      !(key instanceof Uint8Array) ||
      !key.length ||
      key.length > 1537 ||
      !(proof instanceof Uint8Array) ||
      (proof.length !== 0 && proof.length !== 32)
    )
      unavailable();
    const bytes = Buffer.from(key);
    const witness = Buffer.from(proof).toString('hex');
    // Empty proof means withheld. Visible absence or overflow also sorts last
    // but retains the full proof. A real empty name is the single byte s.
    const last = bytes.length === 1 && bytes[0] === 0x7a;
    if (!last && (bytes[0] !== 0x73 || !witness || !isUtf8(bytes) || bytes.toString('utf8', 1).length > 512))
      unavailable();
    const name = bytes.toString('hex');
    const prior = positions.get(terminal);
    if (prior !== undefined) {
      if (encoded[prior] !== name || proofs[prior] !== witness) unavailable();
      continue;
    }
    positions.set(terminal, ids.length);
    ids.push(terminal);
    encoded.push(name);
    proofs.push(witness);
  }
  return { ids, encoded, proofs };
}
