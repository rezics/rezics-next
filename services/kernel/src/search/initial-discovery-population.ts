import type { PoolClient } from 'pg';
import type { DiscoveryTarget } from './account-discovery.ts';
import type { DiscoveryCandidateRegistration } from './discovery-candidate-coverage.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';
import { discoveryIndexName } from './indices.ts';

type Allocation = DiscoveryTarget & { state: string };
type Startup = { allocation: string; job: PublicFilterConsumerJob; bootstrap: string };
type Progress = { stamp: string; cursor: number[] };

function advances(current: number[], previous: number[]) {
  for (const [i, value] of current.entries()) if (value !== previous[i]) return value > previous[i]!;
  return false;
}
const allocation = (target: DiscoveryTarget, digest: string) =>
  JSON.stringify([target.prefix, target.generation, target.uuid, target.incarnation, digest]);

/** Populating Account copies consumes foreign claims. Each delivery changes
 * the native Account revision, so an early mixed enrollment can be invalid
 * before population finishes. Allow one short drain, never a readiness gate. */
export function initialClaimDrain(now = () => performance.now()) {
  let stop: number | undefined;
  let next = 0;
  return async (pending: () => Promise<boolean>) => {
    const at = now();
    stop ??= at + 60_000;
    if (at >= stop) return false;
    if (at < next) return true;
    next = at + 1_000;
    if (await pending()) return true;
    // A new registration after this point follows ordinary reconciliation.
    stop = at;
    return false;
  };
}

/** One maintenance scheduling hint. It cannot authorize a request or prove readiness. */
export class InitialDiscoveryPopulation {
  private started: Startup | 'finished' | undefined;
  private last: (Progress & { at: number }) | undefined;

  remember(target: Allocation, digest: string, job: PublicFilterConsumerJob) {
    if (
      this.started ||
      target.generation !== 1 ||
      !['populating', 'replaying', 'reconciling', 'ready'].includes(target.state) ||
      job.consumer.physicalTarget !== discoveryIndexName(target.prefix, 1) ||
      job.consumer.incarnation !== target.uuid ||
      job.consumer.meaningDigest !== digest
    )
      return;
    const bootstrap = /^0:bootstrap:0%3A([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(job.job)?.[1];
    if (bootstrap) this.started = { allocation: allocation(target, digest), job, bootstrap };
  }

  async deferHome(
    target: Allocation,
    digest: string,
    progress: (original: Startup) => Promise<Progress | undefined>,
    now = () => performance.now(),
  ): Promise<boolean> {
    const original = this.started;
    if (!original || original === 'finished' || original.allocation !== allocation(target, digest)) return false;
    let frontier: Progress | undefined;
    try {
      frontier = await progress(original);
    } catch (error) {
      // Surface the failed attempt. A broken hint cannot block future turns.
      this.started = 'finished';
      throw error;
    }
    if (original !== this.started) return false;
    const at = now();
    // A verification reset can revisit the same prefix indefinitely.
    // Only an ordinal beyond this execution's high water mark buys time.
    if (frontier && (this.last?.stamp !== frontier.stamp || advances(frontier.cursor, this.last.cursor)))
      this.last = { ...frontier, at };
    // Two maintenance intervals without a new frontier, a missing locator or
    // an unproved superset restore ordinary independent scheduling.
    if (frontier && this.last && at - this.last.at < 60_000) return true;
    this.started = 'finished';
    this.last = undefined;
    return false;
  }
}

/** Only consider a live, worker-owned population on this first physical allocation.
 * Compare the same domains, dependency members and consumer substitution as mixed
 * reconciliation. No page, ACK, credential or readiness evidence leaves this call. */
export async function initialBookProgress(
  client: Pick<PoolClient, 'query'>,
  target: DiscoveryTarget,
  { job, bootstrap }: Startup,
  book: DiscoveryCandidateRegistration,
  home: DiscoveryCandidateRegistration,
) {
  if (job.consumer.readDefinition !== book.definition) return;
  const result = await client.query<Progress>(
    `SELECT b.account_after||':'||b.coverage_after||':'||
        encode(sha256(convert_to(coalesce(o.consumer_work,p.consumer_work,r.consumer_work),'UTF8')),'hex') AS stamp,
        ARRAY[coalesce((verification.state->>'linked')::int,-1), coalesce((verification.state->>'after')::int,-1),
              coalesce((verification.state->>'page')::int,-1), coalesce((verification.state->>'item')::int,0),
              coalesce((verification.state#>>'{winners,own}')::int,0), coalesce((verification.state#>>'{winners,home}')::int,-1),
              coalesce(tip.ack_after,0)] AS cursor
     FROM search.discovery_generation g
     JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,g.prefix||'discovery-g1',g.index_uuid)
     JOIN search.public_filter_registration r ON (r.partition_no,r.id,r.consumer)=(0,$4,$5)
       AND r.state='active' AND r.physical_target=t.physical_target
     JOIN search.public_preparation w ON (w.partition_no,w.prefix,w.kind,w.locator->>'key')=(0,g.prefix,'repair',$6)
       AND w.locator->'job'=$7::jsonb AND w.expires_at>$8 AND NOT (w.locator ? 'bookView')
     JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=(0,$9,$10)
       AND b.snapshot_kind='pit' AND b.state IN ('capturing','begun','adopted')
       AND b.coverage_publication IS NULL AND b.publication_job IS NULL AND b.book_request_capture IS NULL
       AND semantic.public_filter_native_json(r.consumer::jsonb)=semantic.public_filter_native_json(b.consumer::jsonb)
     JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
     JOIN semantic.public_filter_read_definition c ON (c.partition_no,c.read_definition)=(0,$11)
       AND (c.source_id,c.configuration,c.release_digest)=(d.source_id,d.configuration,d.release_digest)
     LEFT JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
       AND o.state='open' AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text
     LEFT JOIN search.public_filter_repair_verification v ON (v.partition_no,v.observation,v.execution)=
       (0,o.observation,(
          SELECT min(member#>>'{1,1}') FROM jsonb_array_elements(
            CASE WHEN o.consumer_work IS JSON ARRAY THEN o.consumer_work::jsonb->1 END) member
          WHERE member->>0='execution' AND member#>>'{1,0}'='value' HAVING count(*)=1))
     LEFT JOIN LATERAL (
       SELECT semantic.public_filter_native_json(v.progress::jsonb) AS state OFFSET 0
     ) verification ON true
     LEFT JOIN semantic.public_filter_repair_step tip
       ON (tip.partition_no,tip.bootstrap,tip.execution)=(0,b.bootstrap,v.execution)
       AND tip.verified_root IS NOT NULL AND tip.verified_next IS NULL
     LEFT JOIN search.public_filter_pit_claim p ON (p.partition_no,p.bootstrap)=(0,b.bootstrap)
       AND p.registration=r.id AND p.state IN ('new','opening','retained')
     WHERE (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=(0,$1,1,$2,$3)
       AND g.state IN ('populating','replaying','reconciling','ready','active')
       AND (r.consumer_work IS NULL OR r.consumer_bootstrap='0:'||b.bootstrap::text)
       AND '["domain","accounts"]'=ANY(c.coverage_keys)
       AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))->'complete'='true'::jsonb
       AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))->'kinds'=
           coalesce(c.discovery_book_domain,semantic.discovery_read_domain(c.capture))->'kinds'
       AND d.coverage_keys @> c.coverage_keys AND d.dependency_keys @> c.dependency_keys
       AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
         SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
       AND semantic.public_filter_mixed_consumer_for_definition($12,c.read_definition,d.read_definition)=r.consumer`,
    [
      target.prefix,
      target.uuid,
      target.incarnation,
      book.registration,
      book.consumer,
      JSON.stringify([job.consumer.physicalTarget, job.job]),
      JSON.stringify(job),
      Date.now(),
      bootstrap,
      book.definition,
      home.definition,
      home.consumer,
    ],
  );
  const row = result.rows[0];
  return row?.stamp ? row : undefined;
}
