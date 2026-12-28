import { createHash } from 'node:crypto';
import type { CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { IdentityEpochStoreError } from './contract/identity-errors.ts';
import {
  EMPTY_IDENTITY_SEARCH_TERMS_DIGEST,
  indexTermTexts,
  readIdentitySearchIndexTermSlotShapeSql,
  readIdentitySearchIndexTermSlotSql,
  readIdentitySearchIndexTermSlots,
} from './identity-search-index-terms.ts';

export { EMPTY_IDENTITY_SEARCH_TERMS_DIGEST };

type TermRow = {
  prior_current: boolean;
  slot_id: string | null;
  kind: 'label' | 'description' | 'alias' | null;
  language_digest: string | null;
  terms: unknown[];
  fact_count: number;
};

function appendDigest(previous: string, slot: string, kind: string, language: string, terms: readonly string[]) {
  return createHash('sha256')
    .update(JSON.stringify([previous, slot, kind, language, terms]))
    .digest('hex');
}

/** One complete native term slot, in the order of its actual public Source facts. */
export async function readIdentitySearchIndexTermSlot(
  tx: CommandTransaction,
  subject: string,
  after: string | null,
  digest: string,
) {
  const key = [routeOf(subject), subject, after];
  const shape = (
    await tx.query<{ prior_current: boolean; slot_id: string | null; fact_limit: number }>(
      readIdentitySearchIndexTermSlotShapeSql,
      key,
    )
  ).rows[0];
  if (!shape?.prior_current)
    throw new IdentityEpochStoreError('identity_epoch_unavailable', 'Search writer term cursor changed');
  if (shape.slot_id === null) return { state: 'complete' as const, after, digest, points: 1 };
  const limit = shape.fact_limit;
  if (!Number.isInteger(limit) || limit < 0 || limit > 32)
    throw new IdentityEpochStoreError('identity_epoch_unavailable', 'Search writer term count is unavailable');
  const first = (await tx.query<TermRow>(readIdentitySearchIndexTermSlotSql, [...key, limit])).rows[0];
  if (!first?.prior_current || first.slot_id !== shape.slot_id)
    throw new IdentityEpochStoreError('identity_epoch_unavailable', 'Search writer term cursor changed');
  if (first.kind === null || first.language_digest === null)
    throw new IdentityEpochStoreError('identity_epoch_unavailable', 'Search writer term key is unavailable');
  const terms = indexTermTexts(first.terms);
  if (!Number.isInteger(first.fact_count) || first.fact_count < terms.length || first.fact_count > limit)
    throw new IdentityEpochStoreError('identity_epoch_unavailable', 'Search writer term count is unavailable');
  return {
    state: 'progress' as const,
    after: first.slot_id,
    digest: appendDigest(digest, first.slot_id, first.kind, first.language_digest, terms),
    points: 2 + first.fact_count,
  };
}

export async function readIdentitySearchIndexTerms(
  tx: CommandTransaction,
  subject: string,
  completed: Readonly<{ points: number; digest: string }>,
) {
  const current = await readIdentitySearchIndexTermSlots(tx, subject, completed.points);
  if (current?.remaining !== 0) return null;
  let digest = EMPTY_IDENTITY_SEARCH_TERMS_DIGEST;
  const terms = {
    label: [] as { language: string; value: string }[],
    description: [] as { language: string; value: string }[],
    alias: [] as { language: string; value: string }[],
  };
  for (const row of current.slots) {
    if (row.kind === null || row.language === null || row.slot_id === null || row.state !== 'progress') return null;
    const values = indexTermTexts(row.terms);
    const language = createHash('sha256').update(row.language).digest('hex');
    digest = appendDigest(digest, row.slot_id, row.kind, language, values);
    const current = row.kind === 'alias' ? [...new Set(values)] : values.slice(-1);
    terms[row.kind].push(...current.map((value) => ({ language: row.language!, value })));
  }
  if (digest !== completed.digest) return null;
  for (const values of Object.values(terms))
    values.sort((a, b) => (a.language < b.language ? -1 : a.language > b.language ? 1 : 0));
  return { labels: terms.label, descriptions: terms.description, aliases: terms.alias };
}
