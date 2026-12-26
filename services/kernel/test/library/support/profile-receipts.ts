import type { Pool } from 'pg';
import { nativeReceiptKeyCandidates } from '../../../src/command/receipt-key.ts';
import type { ProfileReceiptRow } from '../../../../../specs/library-profiles-driver.ts';

export type StoredProfileReceipt = Omit<ProfileReceiptRow, 'requestKey' | 'status'> & {
  commandKind: string;
  storageKey: string;
};

/** Caller text is observed at transport, never reconstructed from the keyed storage token.
 * Only successful responses can describe a committed receipt; denied/conflicting replays cannot replace it.
 */
export function createProfileReceiptObservations(pool: Pool) {
  const observations = new Map<string, Map<string, { requestKey: string; statuses: Set<number> }>>();
  return {
    observe(accountId: string, requestKey: string, response: Response, transportKey = requestKey) {
      if (!response.ok) return;
      let account = observations.get(accountId);
      if (!account) observations.set(accountId, (account = new Map()));
      let observation = account.get(requestKey);
      if (!observation) account.set(requestKey, (observation = { requestKey: transportKey, statuses: new Set() }));
      observation.statuses.add(response.status);
    },
    bind(row: StoredProfileReceipt): ProfileReceiptRow {
      const matches = [...(observations.get(row.accountId) ?? [])].filter(([key]) =>
        nativeReceiptKeyCandidates(pool, row.commandKind, row.accountId, key).includes(row.storageKey),
      );
      if (matches.length !== 1 || matches[0]![1].statuses.size !== 1)
        throw new Error(
          'Native Library dependency_unavailable: unobserved or ambiguous original receipt HTTP identity',
        );
      const { requestKey, statuses } = matches[0]![1];
      return {
        accountId: row.accountId,
        requestKey,
        digest: row.digest,
        status: [...statuses][0]!,
        response: row.response,
      };
    },
  };
}
