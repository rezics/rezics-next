import type { CommandTransaction } from '../command/command.ts';
import type { PublicationResult, PublicationVerdict } from './publication.ts';
import insertRecord from './publication-insert.sql';
import insertHead from './publication-head-insert.sql';
import moveHead from './publication-head-move.sql';

function postgresCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
}

/** Write the ordinary decision inside the native Realm command and its governance lock. */
export async function writePublicationDecision(
  tx: CommandTransaction,
  {
    realmRoute,
    publicationId,
    realmId,
    subjectId,
    verdict,
    expected,
    accountId,
    at,
    recordedTransactionId = null,
  }: {
    realmRoute: number;
    publicationId: string;
    realmId: string;
    subjectId: string;
    verdict: PublicationVerdict;
    expected: string | null;
    accountId: string;
    at: string;
    recordedTransactionId?: string | null;
  },
) {
  const value: PublicationResult = {
    publicationId,
    realmId,
    subjectId,
    verdict,
    predecessor: expected,
    subjectRevisionId: null,
    publishedAt: at,
  };
  try {
    await insertRecord.run(tx, {
      route: realmRoute,
      publication: publicationId,
      realm: realmId,
      subject: subjectId,
      verdict,
      predecessor: expected,
      actor: accountId,
      at,
      transaction_id: recordedTransactionId,
    });
  } catch (error) {
    if (postgresCode(error) === '23503') return { conflict: 'predecessor' as const };
    throw error;
  }
  const moved = expected
    ? await moveHead.run(tx, {
        route: realmRoute,
        realm: realmId,
        subject: subjectId,
        publication: publicationId,
        verdict,
        expected,
        at,
      })
    : await insertHead.run(tx, {
        route: realmRoute,
        realm: realmId,
        subject: subjectId,
        publication: publicationId,
        verdict,
        at,
      });
  if (!moved) return { conflict: 'head' as const };
  const event =
    verdict === 'adopt'
      ? 'com.rezics.community.publication.adopted.v1'
      : verdict === 'withdraw'
        ? 'com.rezics.community.publication.withdrawn.v1'
        : 'com.rezics.community.publication.rejected.v1';
  return { value, events: [{ type: event, subject: realmId, data: value }] };
}
