import { createHash } from 'node:crypto';
import type { CommandTransaction } from '../command/command.ts';

function hash(value: unknown): Buffer {
  return createHash('sha256').update(JSON.stringify(value)).digest();
}

/** Only these mechanical pages need to replay the original cursor or boolean.
 * The caller has locked live terminal authority before this point. This store
 * carries resource coordinates, never titles, account IDs or actor credentials. */
export async function erasurePage<T>(
  tx: CommandTransaction,
  scope: { route: number; resource: string; key: string; kind: 'titles' | 'links'; request: unknown },
  body: () => Promise<{ value: T; changed: boolean }>,
) {
  const key = [scope.route, scope.resource, scope.kind, hash(scope.key), hash(scope.request)];
  const existing = await tx.query<{ matches: boolean; response: T }>(
    `SELECT digest=$5 AS matches,response FROM content.erasure_page_receipt
     WHERE route=$1 AND resource_id=$2 AND kind=$3 AND page_key=$4 FOR SHARE`,
    key,
  );
  if (existing.rows.length) {
    const previous = existing.rows[0]!;
    if (!previous.matches) throw new Error('Erasure page key was reused for another request');
    return { value: previous.response, changed: false, replayed: true };
  }
  const result = await body();
  // A conflicting concurrent first writer aborts this transaction. The next
  // attempt will read its committed response after rechecking the authority.
  await tx.query(
    `INSERT INTO content.erasure_page_receipt(route,resource_id,kind,page_key,digest,response)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
    [...key, JSON.stringify(result.value)],
  );
  return { ...result, replayed: false };
}
