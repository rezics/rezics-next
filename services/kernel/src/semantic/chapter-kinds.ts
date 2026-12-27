import { chapterKindScheme, reviewedVocabularyByScheme } from '@rezics/definitions/reviewed-vocabulary';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { prepareReadDecisions, type Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { chapterKindClaims } from './chapter-kind-claims.ts';
import { activeRelease } from './definition-release-read.ts';
import { relatedReadDecisionEligibility } from './eligibility.ts';
import { FencePending, withoutFencedEntries } from './fences.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import type { Value } from './item.ts';
import { readItemTypes, readLabels } from './public-subject-facts.ts';
import { withReadTransaction } from './read.ts';
import { effectiveGlobalSlotFactsBatch, slotId } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';

type ChapterKind = { id: string; member: string; labels: Record<string, string> };
type StoredPart = { property: string; value: Value };
type StoredFact = { value: Value; rank: string; qualifiers: StoredPart[]; references: { parts: StoredPart[] }[] };

/** One public snapshot. The editor needs reviewed choices before the first placement exists. */
export async function readChapterKinds(
  { pool, access, routeKey }: { pool: Pool; access: Access; routeKey: Uint8Array },
  deadline: number,
): Promise<{ items: ChapterKind[] }> {
  const decisions = await prepareReadDecisions(access, {
    actor: { kind: 'anonymous' },
    actions: new Set(['subject:read']),
    context: { pool, deadline },
  });
  return withPublicStatementReader(() =>
    withReadTransaction(
      pool,
      async (client) => {
        const release = await activeRelease(client);
        if (!release) throw new AccessUnavailableError('contention');
        if (!release.release.properties['rezics:chapter']?.qualifiers.includes('rezics:chapterKind'))
          return { items: [] };
        const claims = await chapterKindClaims(client, routeKey);
        const scheme = claims.get('');
        if (!scheme) return { items: [] };
        const ids = [...new Set(claims.values())];
        const types = await readItemTypes(client, ids);
        const allowed = await decisions.decide(client, {
          action: 'subject:read',
          resourceType: 'semantic.subject',
          ids,
          eligibility: relatedReadDecisionEligibility(),
        });
        const { mappings } = await readReleasedIdentityMappingsInSnapshot(client, ids);
        const current = new Set(
          mappings.flatMap((row) =>
            row.state === 'mapped' && row.original === row.terminal && allowed[row.original]?.allowed
              ? [row.original]
              : [],
          ),
        );
        const seeds = reviewedVocabularyByScheme(chapterKindScheme).flatMap((seed) => {
          const id = claims.get(seed.literalMember);
          return id && current.has(id) && types.get(id) === seed.type ? [{ id, seed }] : [];
        });
        const slots = seeds.flatMap(({ id: subject, seed }) =>
          seed.facts.map(({ property, value, target, citations }) => ({
            subject,
            property,
            slot: slotId(subject, property),
            expected: target ? scheme : value,
            citations,
          })),
        );
        const selection = await effectiveGlobalSlotFactsBatch(client, slots);
        const evidence = selection.flatMap(({ facts }, index) => {
          const slot = slots[index]!;
          // Only the reviewed assertion with its public URL citations supplies binding evidence.
          const matches = facts.filter(({ body }) => {
            const fact = body as StoredFact;
            return (
              fact.rank !== 'deprecated' &&
              fact.value.type === 'value' &&
              fact.value.content === slot.expected &&
              fact.qualifiers.length === 0 &&
              fact.references.length === slot.citations.length &&
              fact.references.every(
                ({ parts }, i) =>
                  parts.length === 1 &&
                  parts[0]?.property === 'schema:url' &&
                  parts[0].value.type === 'value' &&
                  parts[0].value.content === slot.citations[i],
              )
            );
          });
          return matches.length === 1 && matches[0]?.statement_id
            ? [
                {
                  route: routeOf(slot.subject)!,
                  subject_id: slot.subject,
                  slot_id: slot.slot,
                  candidate_id: matches[0].statement_id,
                },
              ]
            : [];
        });
        const safe = await withoutFencedEntries(client, routeKey, evidence, 4096).catch((error) => {
          if (error instanceof FencePending) throw new AccessUnavailableError('contention');
          throw error;
        });
        const selected = new Set(safe.map((item) => item.slot_id));
        const bound = seeds.filter(({ id, seed }) =>
          seed.facts.every(({ property }) => selected.has(slotId(id, property))),
        );
        if (!bound.some(({ id }) => id === scheme)) return { items: [] };
        const labels = await readLabels(
          client,
          bound.map(({ id }) => id),
        );
        const items = bound.flatMap(({ id, seed }) => {
          const terms = labels.get(id);
          return seed.literalMember && terms && Object.keys(terms).length
            ? [{ id, member: seed.literalMember, labels: terms }]
            : [];
        });
        return { items };
      },
      deadline,
    ),
  );
}
