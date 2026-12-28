import { readNativeSpoilerLevel } from '@rezics/filter';
import { readingBylineProperty } from '@rezics/operations/reading-signals';
import type { Pool } from 'pg';
import { partitionReadClient } from '../database/pool.ts';
import type { Access } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { accountAgentId } from '../semantic/agents.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../semantic/contract/subject-values.ts';
import { currentRelationFacts, currentRelationKey } from '../semantic/current-relations.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { withPublicStatementReader } from '../semantic/statement-disclosure.ts';
import { readAccountDiscoverySummaries } from './access-port.ts';

function wholeBookAuthor(body: unknown): string | undefined {
  const credit = body as {
    rank?: string;
    value?: { type?: string; content?: unknown };
    qualifiers?: { property: string; value?: { type?: string; content?: unknown } }[];
  };
  if (
    (credit?.rank === 'normal' || credit?.rank === 'preferred') &&
    credit.value?.type === 'value' &&
    typeof credit.value.content === 'string' &&
    Array.isArray(credit.qualifiers) &&
    credit.qualifiers.every(
      (part) =>
        part?.value?.type === 'value' &&
        (readingBylineProperty(part.property) ||
          (part.property === 'rezics:spoilerLevel' && readNativeSpoilerLevel(part.value.content) === '0')),
    )
  )
    return credit.value.content;
  return undefined;
}

/** Verify the account's public representation and the exact holder's selected author credit.
 * Call on a released pool when declaring and before disclosing a declaration. */
export async function isReadingCreator(
  deps: { pool: Pool; access: Access; routeKey: Uint8Array },
  accountId: string,
  subjectId: string,
  creditId: string,
  deadline: number,
): Promise<boolean> {
  const route = routeOf(subjectId);
  if (route === null || routeOf(creditId) !== route || routeOf(accountId) === null) return false;
  const reader = { ...deps, actor: { kind: 'anonymous' as const }, deadline };
  return withPublicStatementReader(async () => {
    const represented = async () => {
      const accounts = await readAccountDiscoverySummaries(reader, [accountId], { context: 'verified-agent' });
      return accounts.get(accountId)?.verifiedAgent;
    };
    const author = await represented();
    if (!author || (author.type !== 'schema:Person' && author.type !== 'schema:Organization')) return false;
    const candidate = {
      subject: subjectId,
      property: 'schema:author',
      candidate: creditId,
      target: author.id,
      context: GLOBAL_SUBJECT_CONTEXT,
      requireRelation: true,
    };
    const credited = () =>
      withReadTransaction(
        deps.pool,
        async (client) => {
          await partitionReadClient(client, partitionOf(route));
          const facts = await currentRelationFacts(client, deps.routeKey, [candidate]);
          return wholeBookAuthor(facts.get(currentRelationKey(candidate))?.body);
        },
        deadline,
      );
    // Verification redirects the account's original agent without rewriting older credits.
    // Require that exact original and its current public terminal, never an unrelated alias.
    const original = await credited();
    if (!original || (original !== author.id && original !== accountAgentId(accountId))) return false;
    const current = await readCurrentSubjectSummaries(reader, [subjectId, original]);
    const book = current.summaries.get(subjectId);
    const creator = current.summaries.get(original);
    if (
      book?.id !== subjectId ||
      (book.type !== 'schema:Book' && book.type !== 'bf:Instance') ||
      creator?.id !== author.id ||
      creator.type !== author.type
    )
      return false;
    const confirmed = await represented();
    if (confirmed?.id !== author.id || confirmed.type !== author.type || (await credited()) !== original) return false;
    await current.verify();
    return true;
  });
}
