import { withQueryAccounting } from '../database/pool.ts';
import type { PublicFilterCost, PublicFilterProjectionMeaning, PublicFilterSource } from '../semantic/index.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { treeByteLength } from './public-filter-codec.ts';
import type { PublicFilterConsumerContext } from './public-filter-consumer-contract.ts';
import type { CustodyCost } from './public-filter-custody-contract.ts';
import type { SubjectHit } from './query.ts';

export type SubjectScoreMeter = {
  cost: { -readonly [K in keyof CustodyCost]: number };
  inputLimit: number;
  add(cost: PublicFilterCost): void;
  check(): void;
};

const unavailable = () => new SearchUnavailableError('Missing current catalogue identity');

/** Every nomination that matched the full query needs one aligned native decision. Only the
 * producer can discard a denied original. A sealed page must revalidate its entire window. */
export async function subjectScoreOwners(input: {
  hits: readonly SubjectHit[];
  types: readonly string[];
  phase: 'prepare' | 'disclose';
  context: PublicFilterConsumerContext;
  meter: SubjectScoreMeter;
  source: Pick<PublicFilterSource, 'readPublicFilterSubjectIdentities'>;
  meaning: PublicFilterProjectionMeaning;
}) {
  const { hits, types, phase, context, meter, source, meaning } = input;
  const { cost } = meter;
  const rows: { original: string; terminal: string }[] = [];
  const accepted: number[] = [];
  if (!hits.length) return { rows, accepted };
  const subjects = hits.map(({ id }) => id);
  const read = source.readPublicFilterSubjectIdentities;
  if (!read || new Set(subjects).size !== subjects.length || cost.inputKeys + subjects.length > meter.inputLimit)
    throw unavailable();
  const observe = () =>
    read({
      subjects,
      meaning,
      context,
      inputLimit: subjects.length,
      ...(phase === 'disclose' && { requireVisibleOriginals: true as const }),
      directCatalogue: { types, phase },
    });
  // Serving already meters the native page. Preparation owns a separate SQL reservation.
  const current =
    phase === 'disclose'
      ? await observe()
      : await withQueryAccounting(
          {
            connection: (dispatch) => dispatch(),
            async query(sql, parameters, dispatch) {
              if (cost.statements + 5 > 16) throw unavailable();
              cost.statements++;
              cost.bytes += Buffer.byteLength(sql) + treeByteLength(parameters, 'value');
              // Source charges the identity and Access decision. Include home, privacy,
              // readiness, redirect, revision and erasure probes plus release controls.
              cost.rows += 4 + 7 * subjects.length;
              cost.dependencyPoints += 4 + 6 * subjects.length;
              meter.check();
              const result = await dispatch();
              if (!result || typeof result !== 'object' || !('rows' in result) || !Array.isArray(result.rows))
                throw unavailable();
              cost.bytes += treeByteLength(result.rows, 'value');
              meter.check();
              return result;
            },
          },
          observe,
        );
  meter.add(current.cost);
  meter.check();
  if (current.status !== 'observed' || current.rows.length !== hits.length) throw unavailable();
  const witnesses = new Map(current.rows.map((row) => [row.subject, row]));
  for (const [position, hit] of hits.entries()) {
    const row = witnesses.get(hit.id);
    if (!row || row.terminal !== hit.id || row.partition !== hit.partition || row.currentRelease !== meaning.digest)
      throw unavailable();
    rows.push({ original: hit.id, terminal: row.terminal });
    if (phase === 'prepare' && row.catalogueVisible === false) continue;
    if (row.catalogueVisible !== true || row.securityRevision !== String(hit.securityRevision)) throw unavailable();
    accepted.push(position);
  }
  return { rows, accepted };
}
