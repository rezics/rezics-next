import { chapterKindScheme, reviewedVocabularyByScheme } from '@rezics/definitions/reviewed-vocabulary';
import type { CommandTransaction } from '../command/command.ts';
import { readNativePartitionCoverage } from '../partition/partition.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { importedTupleRouteOf } from './adapters/imported-route.ts';
import { SubjectInputError, type Fact, type Value } from './item.ts';
import readClaim from './bulk-read-claim.sql';

/** Same reversible tuple as the reviewed catalogue producer. Labels never supply an identity. */
export async function chapterKindClaims(client: CommandTransaction, routeKey: Uint8Array) {
  if (!(await readNativePartitionCoverage(client))) throw new AccessUnavailableError('contention');
  const source = 'rezics_reviewed_vocabulary';
  const claims = new Map<string, string>();
  for (const { literalMember: member } of reviewedVocabularyByScheme(chapterKindScheme)) {
    const external_id = 'v1:' + Buffer.from(JSON.stringify([chapterKindScheme, member])).toString('base64url');
    const route = importedTupleRouteOf()(routeKey, source, external_id);
    const claim = await readClaim.run(client, { route, source, external_id });
    if (claim) claims.set(member, claim.subject_id);
  }
  return claims;
}

/** Creation, proposal and bulk all require a claimed Concept. Current disclosure belongs to the reader. */
export async function requireChapterKindClaims(
  client: CommandTransaction,
  routeKey: Uint8Array | undefined,
  facts: readonly Pick<Fact, 'property' | 'body'>[],
  proposal = false,
) {
  let ids: Set<string> | undefined;
  let index = 0;
  for (const fact of facts) {
    if (fact.property !== 'rezics:chapter') continue;
    const { qualifiers } = fact.body as { qualifiers: { property: string; value: Value }[] };
    for (const [ordinal, qualifier] of qualifiers.entries()) {
      if (qualifier.property !== 'rezics:chapterKind') continue;
      if (!ids) {
        if (!routeKey) throw new AccessUnavailableError('contention');
        const claims = await chapterKindClaims(client, routeKey);
        claims.delete('');
        ids = new Set(claims.values());
      }
      const { value } = qualifier;
      if (value.type !== 'value' || typeof value.content !== 'string' || !ids.has(value.content)) {
        const prefix = proposal ? '/statement' : '/statements/rezics:chapter/' + index;
        throw new SubjectInputError([
          { pointer: prefix + '/qualifiers/' + ordinal + '/value/content', code: 'out_of_range' },
        ]);
      }
    }
    index++;
  }
}
