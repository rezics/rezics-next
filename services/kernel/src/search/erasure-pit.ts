import { SearchUnavailableError } from './opensearch.ts';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Only the native receipt for the requested PIT releases its durable custody.
 * OpenSearch returns HTTP 200 even when one or more shard contexts could not be deleted.
 * Its successful receipt also covers contexts that were already absent on replay.
 */
export function assertRetainedPitDeletion(pit: string, response: unknown): void {
  assertRetainedPitDeletions([pit], response);
}

export function assertRetainedPitDeletions(pits: readonly string[], response: unknown): void {
  const remaining = new Set(pits);
  if (
    remaining.size !== pits.length ||
    !record(response) ||
    'error' in response ||
    !Array.isArray(response.pits) ||
    response.pits.length !== pits.length
  )
    throw new SearchUnavailableError('Retained Search PIT cleanup is unconfirmed');
  for (const receipt of response.pits)
    if (
      !record(receipt) ||
      typeof receipt.pit_id !== 'string' ||
      !remaining.delete(receipt.pit_id) ||
      receipt.successful !== true ||
      'error' in receipt
    )
      throw new SearchUnavailableError('Retained Search PIT cleanup is unconfirmed');
}
