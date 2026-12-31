import { reviewedVocabularyByScheme } from '@rezics/definitions/reviewed-vocabulary';
import type { Release } from '@rezics/definitions';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { prepareReadDecisions, type Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { reviewedClaims } from './reviewed-claims.ts';
import { activeRelease } from './definition-release-read.ts';
import { relatedReadDecisionEligibility } from './eligibility.ts';
import { FencePending, withoutFencedEntries } from './fences.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import type { Value } from './item.ts';
import { readItemTypes, readLabels } from './public-subject-facts.ts';
import { withReadTransaction } from './read.ts';
import { effectiveGlobalSlotFactsBatch, slotId } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';

type ReviewedChoice = { id: string; member: string; labels: Record<string, string> };
type StoredPart = { property: string; value: Value };
type StoredFact = { value: Value; rank: string; qualifiers: StoredPart[]; references: { parts: StoredPart[] }[] };

export type ChoiceDependencies = { pool: Pool; access: Access; routeKey: Uint8Array };

/** Only an exact public, selected scheme and its unfenced members can supply local identifiers. */
export async function readReviewedChoices(
  { pool, access, routeKey }: ChoiceDependencies,
  schemeURI: string,
  available: (release: Release) => boolean,
  deadline: number,
): Promise<{ items: ReviewedChoice[] }> {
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
        if (!available(release.release)) return { items: [] };
        const claims = await reviewedClaims(client, routeKey, schemeURI);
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
        if (
          mappings.length !== ids.length ||
          mappings.some((row) => row.state === 'pending' || row.state === 'unavailable')
        )
          throw new AccessUnavailableError('contention');
        const current = new Set(
          mappings.flatMap((row) =>
            row.state === 'mapped' && row.original === row.terminal && allowed[row.original]?.allowed
              ? [row.original]
              : [],
          ),
        );
        const seeds = reviewedVocabularyByScheme(schemeURI).flatMap((seed) => {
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
