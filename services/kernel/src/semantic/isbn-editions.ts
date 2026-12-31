import type { Release } from '@rezics/definitions';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { readNativePartitionCoverage } from '../partition/partition.ts';
import { prepareReadDecisions, type Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { activeRelease, readRelease } from './definition-release-read.ts';
import { readCandidateDisclosure } from './disclosure.ts';
import { relatedReadDecisionEligibility } from './eligibility.ts';
import { FencePending, withoutFencedEntries } from './fences.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { factDataTypes, type Value } from './item.ts';
import { chooseLabel } from './language.ts';
import { readItemTypes, readLabels } from './public-subject-facts.ts';
import { withReadTransaction } from './read.ts';
import { readRelated } from './related-subject-read.ts';
import { effectiveGlobalSlotFactsBatch, slotId } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import readKeys from './isbn-edition-keys.sql';

const ISBN = 'schema:isbn';
const EDITION = 'bf:Instance';
export const MAX_ISBN_EDITIONS = 8;
// Each reference can contribute one additional redirect to a 200-key Access decision.
const MAX_REFERENCED_SUBJECTS = 100;
const MAX_PROVENANCE_BYTES = 4096;

type StoredSnak = { property: string; value: Value };
type StoredStatement = {
  rank: 'normal' | 'preferred' | 'deprecated';
  value: Value;
  qualifiers: StoredSnak[];
  references: { parts: StoredSnak[] }[];
};
type IsbnEditionRead = { complete: boolean; editions: { id: string; label: string }[] };

function admitsEditionIsbn(release: Release): boolean {
  return (
    release.properties[ISBN]?.datatype === 'external-id' && release.types[EDITION]?.properties.includes(ISBN) === true
  );
}

export function isNormalizedEditionIsbn(value: string): boolean {
  return (
    /^97[89][0-9]{10}$/u.test(value) &&
    [...value].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0) % 10 === 0
  );
}

/** Resolve a public ISBN against current selected facts and canonical identity in one read snapshot. */
export async function readIsbnEditions(
  { pool, access, routeKey }: { pool: Pool; access: Access; routeKey: Uint8Array },
  { isbn, languages, deadline }: { isbn: string; languages: readonly string[]; deadline: number },
): Promise<IsbnEditionRead> {
  if (!isNormalizedEditionIsbn(isbn)) throw new TypeError('Expected a normalized ISBN-13');
  const decisions = await prepareReadDecisions(access, {
    actor: { kind: 'anonymous' },
    actions: new Set(['subject:read']),
    context: { pool, deadline },
  });
  const eligibility = relatedReadDecisionEligibility();

  return withPublicStatementReader(() =>
    withReadTransaction(
      pool,
      async (client) => {
        if (!(await readNativePartitionCoverage(client))) return { complete: false, editions: [] };
        const active = await activeRelease(client);
        if (!active || !admitsEditionIsbn(active.release)) return { complete: false, editions: [] };

        const allowed = async (ids: readonly string[]) => {
          if (ids.length === 0) return new Set<string>();
          const result = await decisions.decide(client, {
            action: 'subject:read',
            resourceType: 'semantic.subject',
            ids,
            eligibility,
          });
          return new Set(ids.filter((id) => result[id]?.allowed === true));
        };

        const rows = await readKeys.run(client, { isbn, key_limit: MAX_ISBN_EDITIONS + 1 });
        const [first] = rows;
        if (!first) return { complete: false, editions: [] };
        if (rows.length === 1 && first.id === null && first.route === null) return { complete: true, editions: [] };
        const keys = rows.map(({ id, route, release }) => {
          if (id === null || route === null || routeOf(id) !== route)
            throw new Error('ISBN lookup returned an unroutable Subject');
          return { id, release };
        });
        let complete = keys.length <= MAX_ISBN_EDITIONS;
        const window = keys.slice(0, MAX_ISBN_EDITIONS);
        const ids = window.map(({ id }) => id);
        const types = await readItemTypes(client, ids);
        const readable = await allowed(ids.filter((id) => types.get(id) === EDITION));
        const releases = new Map<string, Release | null>([[active.digest, active.release]]);
        const slots: { subject: string; property: string; slot: string; release: Release }[] = [];
        for (const { id, release: digest } of window) {
          if (!readable.has(id)) continue;
          if (digest && !releases.has(digest)) releases.set(digest, await readRelease(client, digest));
          const release = digest ? releases.get(digest) : undefined;
          if (!release) {
            complete = false;
            continue;
          }
          if (admitsEditionIsbn(release)) slots.push({ subject: id, property: ISBN, slot: slotId(id, ISBN), release });
        }
        const selected = await effectiveGlobalSlotFactsBatch(client, slots);
        const matching = selected.flatMap(({ facts }, index) => {
          const { subject, slot, release } = slots[index]!;
          return facts.flatMap((fact) => {
            const body = fact.body as StoredStatement;
            const value = body.value;
            if (
              !fact.statement_id ||
              body.rank === 'deprecated' ||
              value.type !== 'value' ||
              typeof value.content !== 'string' ||
              value.content.replace(/-/gu, '') !== isbn
            )
              return [];
            return [
              {
                route: routeOf(subject)!,
                subject_id: subject,
                candidate_id: fact.statement_id,
                slot_id: slot,
                fact,
                body,
                release,
              },
            ];
          });
        });
        const unfenced = await withoutFencedEntries(client, routeKey, matching, MAX_PROVENANCE_BYTES).catch((error) => {
          if (error instanceof FencePending) throw new AccessUnavailableError('contention');
          throw error;
        });
        const evidence = unfenced.map(({ body, subject_id, candidate_id, fact, release }) => {
          const datatypes = factDataTypes(release, [fact]);
          const targets = [...body.qualifiers, ...body.references.flatMap(({ parts }) => parts)].flatMap((snak) =>
            datatypes[snak.property] === 'wikibase-item' &&
            snak.value.type === 'value' &&
            typeof snak.value.content === 'string'
              ? [snak.value.content]
              : [],
          );
          return { subject_id, candidate_id, targets };
        });
        const references = [...new Set(evidence.flatMap(({ targets }) => targets))];
        if (references.length > MAX_REFERENCED_SUBJECTS) return { complete: false, editions: [] };
        const related = await readRelated(client, references);
        const relatedIds = Object.entries(related).flatMap(([id, item]) =>
          item.redirect ? [id, item.redirect] : [id],
        );
        const relatedAllowed = await allowed([...new Set(relatedIds)]);

        const disclosed = new Set<string>();
        for (const { subject_id, candidate_id, targets } of evidence) {
          if (disclosed.has(subject_id)) continue;
          const allTargetsReadable = targets.every((id) => {
            const item = related[id];
            return item && relatedAllowed.has(id) && (!item.redirect || relatedAllowed.has(item.redirect));
          });
          if (!allTargetsReadable) continue;
          const disclosure = await readCandidateDisclosure(client, { subject: subject_id, candidate: candidate_id });
          if (!disclosure) complete = false;
          else if (disclosure.disclosed) disclosed.add(subject_id);
        }
        if (disclosed.size === 0) return { complete, editions: [] };

        const { mappings } = await readReleasedIdentityMappingsInSnapshot(client, [...disclosed]);
        const mapped = mappings.filter((mapping) => mapping.state === 'mapped');
        if (mapped.length !== disclosed.size) complete = false;
        if (mapped.length === 0) return { complete, editions: [] };
        const terminals = [...new Set(mapped.map(({ terminal }) => terminal))];
        const { mappings: canonical } = await readReleasedIdentityMappingsInSnapshot(client, terminals);
        const canonicalById = new Map(terminals.map((id, index) => [id, canonical[index]] as const));
        const titleIds = new Set<string>();
        const terminalTypes = await readItemTypes(client, terminals);
        const terminalAllowed = await allowed(terminals.filter((id) => terminalTypes.get(id) === EDITION));
        for (const { terminal, epoch } of mapped) {
          // A released redirect does not make an unmatched ISBN current on its destination.
          if (!disclosed.has(terminal)) continue;
          const current = canonicalById.get(terminal);
          if (
            current?.state !== 'mapped' ||
            current.original !== terminal ||
            current.terminal !== terminal ||
            current.epoch !== epoch
          ) {
            complete = false;
            continue;
          }
          if (terminalAllowed.has(terminal)) titleIds.add(terminal);
        }

        const labels = await readLabels(client, [...titleIds]);
        const editions = [...titleIds].map((id) => ({
          id,
          label: chooseLabel(labels.get(id) ?? {}, languages)?.value ?? '',
        }));
        return { complete, editions };
      },
      deadline,
    ),
  );
}
