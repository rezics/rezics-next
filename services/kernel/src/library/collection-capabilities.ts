import { parseCollectionCapabilities, type CollectionCapability } from '@rezics/definitions/contract';
import { ProblemError } from '../http/problem-error.ts';

/** A set on the wire. Stable order keeps receipts, history and copied revisions comparable. */
export function collectionCapabilities(value: unknown): CollectionCapability[] {
  const selected = parseCollectionCapabilities(value);
  if (!selected) throw new ProblemError('invalid_request');
  return selected;
}
