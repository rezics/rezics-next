import { createHash } from 'node:crypto';
import type { CollectionTitleKey } from '../library/contract/index.ts';
import { routeOf } from '../route/route.ts';
import { MAX_COLLECTION_TITLE_BYTES, type CollectionTitlePoint } from '../semantic/collection-title-points.ts';
import { MAX_NAME_SORT_CHARACTERS } from './document.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { scopeOrderedNameKey } from './scope-ordered.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function invalid(): never {
  throw new SearchUnavailableError('Collection title evidence is unavailable');
}

/** The three IDs are fixed-width ASCII. Tag and byte length precede the complete
 * original input, then the remaining bytes are the exact published sort key. */
function inputProof(format: string, build: string, terminal: string, original: string | null, key: Uint8Array) {
  if (
    typeof format !== 'string' ||
    !/^[0-9a-f]{64}$/.test(format) ||
    typeof build !== 'string' ||
    !uuid.test(build) ||
    routeOf(terminal) === null
  )
    invalid();
  if (
    original !== null &&
    (typeof original !== 'string' || original.length > MAX_COLLECTION_TITLE_BYTES || !original.isWellFormed())
  )
    invalid();
  const bytes = original === null ? 0 : Buffer.byteLength(original);
  if (bytes > MAX_COLLECTION_TITLE_BYTES) invalid();
  const header = Buffer.alloc(3);
  header[0] = original === null ? 0 : 1;
  header.writeUInt16BE(bytes, 1);
  return createHash('sha256')
    .update('collection-title-input-v2')
    .update(format)
    .update(build)
    .update(terminal)
    .update(header)
    .update(original ?? '')
    .update(key)
    .digest();
}

/** Only the installed worker may pair a visible input with its normalized output. */
export function collectionTitleKey(
  format: string,
  build: string,
  terminal: string,
  input: CollectionTitlePoint,
  normalized: string | null,
): CollectionTitleKey {
  const key = scopeOrderedNameKey(normalized);
  if (input.kind === 'withheld') {
    if (normalized !== null) invalid();
    return { terminal, key, proof: Buffer.alloc(0) };
  }
  if ((input.title === null && normalized !== null) || (input.title === '' && normalized !== '')) invalid();
  return { terminal, key, proof: inputProof(format, build, terminal, input.title, key) };
}

/** Join only after disclosure. An absent visible title has a proof, even
 * though it shares the missing-last key with withheld and overflow rows. */
export function verifyCollectionTitleKey(
  format: string,
  build: string,
  point: CollectionTitleKey,
  original: string | null,
): string | null {
  if (!point) invalid();
  const { terminal, key, proof } = point;
  if (
    !(key instanceof Uint8Array) ||
    key.byteLength < 1 ||
    key.byteLength > 1 + 3 * MAX_NAME_SORT_CHARACTERS ||
    !(proof instanceof Uint8Array) ||
    proof.byteLength !== 32 ||
    !inputProof(format, build, terminal, original, key).equals(proof)
  )
    invalid();
  if (key[0] === 0x7a && key.length === 1 && original !== '') return null;
  if (key[0] !== 0x73 || original === null) invalid();
  try {
    const name = decoder.decode(key.subarray(1));
    if ((original !== '' || name === '') && scopeOrderedNameKey(name).equals(key)) return name;
  } catch {
    // Invalid UTF-8 and oversized decoded names fail the same private proof.
  }
  return invalid();
}
