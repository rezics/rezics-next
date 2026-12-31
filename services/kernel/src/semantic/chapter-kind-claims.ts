import { chapterKindScheme } from '@rezics/definitions/reviewed-vocabulary';
import type { CommandTransaction } from '../command/command.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { SubjectInputError, type Fact, type Value } from './item.ts';
import { reviewedClaims } from './reviewed-claims.ts';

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
        const claims = await reviewedClaims(client, routeKey, chapterKindScheme);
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
