import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { publicationRows, targets } from './product-publication.mjs';

const families = ['subject', 'discovery'];
const sha = (value) => createHash('sha256').update(value).digest('hex');
const verify = (condition, message) => {
  if (!condition) throw new Error('Publication observation failed for ' + message);
};

// Keep the physical reference independent from the production serializer.
export const wireId = (lane, id) => (lane === 'subject' ? id : 'discovery-v1:schema%3ABook:' + id);

// Both input sets come from native verification. Only the membership bit
// crosses the diagnostic boundary, including when the HTTP reply was lost.
export function timelyOriginals(births, receipts) {
  const native = new Map(births.map((b) => [b.subjectId, b]));
  verify(native.size === births.length, 'duplicate original');
  const timely = new Set();
  for (const receipt of receipts) {
    const birth = native.get(receipt.subjectId);
    verify(
      birth &&
        birth.transactionId === receipt.transactionId &&
        birth.partitionNo === receipt.partitionNo &&
        birth.epoch === receipt.epoch &&
        birth.position === receipt.position &&
        typeof receipt.timely === 'boolean',
      'receipt and census coordinates',
    );
    native.delete(receipt.subjectId);
    if (receipt.timely) timely.add(birth.subjectId);
  }
  return timely;
}

export function visibleBooks(lane, index, batch, response) {
  const { status, body } = response;
  const hits = body?.hits?.hits;
  verify(
    status === 200 &&
      body?.timed_out === false &&
      body._shards?.failed === 0 &&
      body._shards.total > 0 &&
      body._shards.total === body._shards.successful &&
      body.hits?.total?.relation === 'eq' &&
      Array.isArray(hits) &&
      body.hits.total.value === hits.length,
    lane + ' complete shard response',
  );
  const wanted = new Map(batch.map(({ subjectId, ...rest }) => [wireId(lane, subjectId), { subjectId, ...rest }]));
  const seen = new Set();
  const matching = new Set();
  for (const { _id, _source, _index, _version } of hits) {
    const original = wanted.get(_id);
    verify(
      original &&
        _index === index &&
        !seen.has(original.subjectId) &&
        _source?.id === original.subjectId &&
        _source.partition === original.partitionNo &&
        Number.isSafeInteger(_version) &&
        BigInt(_version) >= BigInt(original.position) &&
        (lane === 'subject'
          ? _source.type === 'schema:Book'
          : _source.owner === 'semantic' &&
            _source.kind === 'schema:Book' &&
            String(_source.source_position) === String(_version)),
      lane + ' exact born identity',
    );
    seen.add(original.subjectId);
    if (lane === 'subject') {
      // A writer can advance after the database cut. Only a later
      // independently sampled receipt can qualify that newer version.
      verify(
        typeof original.subjectVersion === 'string' &&
          /^[1-9][0-9]*$/.test(original.subjectVersion) &&
          BigInt(original.subjectVersion) >= BigInt(original.position),
        'Subject settlement version',
      );
      if (String(_version) !== original.subjectVersion) continue;
    }
    matching.add(original.subjectId);
  }
  return matching;
}

async function physical(search, index, lane, rows) {
  const observed = [];
  for (let offset = 0; offset < rows.length; offset += 128) {
    const batch = rows.slice(offset, offset + 128);
    const response = await search.request(
      'POST',
      '/' + index + '/_search',
      {
        track_total_hits: true,
        version: true,
        size: batch.length,
        _source: ['id', 'partition', 'type', 'owner', 'kind', 'source_position'],
        query: { ids: { values: batch.map((row) => wireId(lane, row.subjectId)) } },
      },
      { query: { allow_partial_search_results: 'false' }, timeoutMs: 5000 },
    );
    observed.push(...visibleBooks(lane, index, batch, response));
  }
  return observed;
}

// Use a read before a new committed position as a lower bound on every
// contained birth. Even a lost ACK or a late response keeps this deadline.
const advance = `WITH changed AS MATERIALIZED (
  SELECT p.partition_no,p.epoch,p.position,h.lo
    FROM unnest($1::bigint[]) WITH ORDINALITY h(lo,ordinal)
    JOIN core.partition p ON p.partition_no=h.ordinal-1
   WHERE p.position<>h.lo
)
SELECT h.partition_no AS home,h.position::text AS head,h.epoch,
       o.position::text AS birth,o.event_seq AS slot,o.id::text AS event,o.subject AS id
FROM changed h LEFT JOIN LATERAL (
  SELECT position,event_seq,id,subject FROM core.outbox
   WHERE partition_no=h.partition_no AND epoch=h.epoch AND position>h.lo AND position<=h.position
     AND type='com.rezics.subject.created.v1' AND payload_state='present'
   ORDER BY position,event_seq OFFSET 0
) o ON true ORDER BY h.partition_no,o.position,o.event_seq`;

export async function publicationObserver({ pool, search, prefix, consumers, before, lanes }) {
  const { discoveryIndexName, discoveryIndexUuid } = await import('../../services/kernel/src/search/indices.ts');
  const { routeOf, partitionOf } = await import('../../services/kernel/src/route/route.ts');
  const indices = {
    subject: lanes.subject.indexName,
    discovery: discoveryIndexName(prefix, lanes.discovery.generation),
  };
  async function registered() {
    const [current, subject, discovery] = await Promise.all([
      targets(pool, prefix, consumers),
      ...families.map((lane) => discoveryIndexUuid(search, indices[lane])),
    ]);
    verify(
      isDeepStrictEqual(current, lanes) && subject === lanes.subject.uuid && discovery === lanes.discovery.uuid,
      'physical registrations',
    );
  }
  await registered();
  const heads = before.heads.map(({ position }) => position);
  const cohort = new Map();
  const pending = new Set();
  let lower = before.readStartedMs;
  async function sample() {
    const started = Date.now();
    const { rows } = await pool.query({ name: 'capacity_changed_heads_v1', text: advance, values: [heads] });
    const read = Date.now();
    const previous = cohort.size;
    for (const { home, epoch, head, birth, id, slot, event } of rows) {
      verify(before.heads[home]?.epoch === epoch && BigInt(head) >= BigInt(heads[home]), 'monotone native home');
      heads[home] = head;
      if (!birth) continue;
      const route = routeOf(id);
      verify(route !== null && partitionOf(route) === home && !cohort.has(id), 'new original');
      cohort.set(id, { partitionNo: home, epoch, position: birth, route, subjectId: id, slot, event, lower, read });
      pending.add(id);
    }
    verify(started >= lower && read >= started, 'monotone sampler');
    lower = started;
    const page = [];
    for (const id of pending) {
      page.push(cohort.get(id));
      if (page.length === 512) break;
    }
    if (page.length) {
      await registered();
      const receipts = await publicationRows(pool, prefix, lanes, page);
      const byLane = { subject: [], discovery: [] };
      const keys = new Set();
      for (const row of receipts) {
        const key = row.lane + row.id;
        verify(families.includes(row.lane) && pending.has(row.id) && !keys.has(key), 'distinct receipts');
        keys.add(key);
        const item = cohort.get(row.id);
        if (row.covered && row.settled && !item[row.lane])
          byLane[row.lane].push(row.lane === 'subject' ? { ...item, subjectVersion: row.subjectVersion } : item);
      }
      verify(keys.size === 2 * page.length, 'both receipt rosters');
      const visible = await Promise.all(families.map((lane) => physical(search, indices[lane], lane, byLane[lane])));
      await registered();
      const finished = Date.now();
      verify(finished >= read, 'physical observation clock');
      for (const [i, lane] of families.entries()) for (const id of visible[i]) cohort.get(id)[lane] = finished;
      for (const item of page) {
        pending.delete(item.subjectId);
        if (!item.subject || !item.discovery) pending.add(item.subjectId);
      }
    }
    const now = Date.now();
    return {
      started,
      read,
      through: now,
      born: cohort.size - previous,
      total: cohort.size,
      waiting: pending.size,
      lanes: Object.fromEntries(
        families.map((lane) => {
          const open = [...pending].map((id) => cohort.get(id)).filter((item) => !item[lane]);
          return [
            lane,
            {
              confirmed: cohort.size - open.length,
              oldestUpperMs: open.reduce((age, item) => Math.max(age, now - item.lower), 0),
            },
          ];
        }),
      ),
    };
  }
  function close(census, limitMs, timely) {
    verify(cohort.size === census.bookBirthCount && !census.otherBirthCount, 'native census size');
    const rows = census.births.map(({ subjectId, partitionNo, epoch, position, eventSeq, eventId }) => {
      const b = cohort.get(subjectId);
      verify(
        b &&
          b.partitionNo === partitionNo &&
          b.epoch === epoch &&
          b.position === position &&
          b.slot === eventSeq &&
          b.event === eventId,
        'position and complete event identity',
      );
      return [sha(eventId), b.lower, b.read, b.subject ?? null, b.discovery ?? null, timely.has(subjectId)];
    });
    const grades = Object.fromEntries(
      families.map((lane, i) => {
        const ages = rows
          .filter((row) => row[3 + i] !== null)
          .map((row) => row[3 + i] - row[1])
          .sort((a, b) => a - b);
        return [
          lane,
          {
            observed: ages.length,
            unobserved: rows.length - ages.length,
            within: ages.filter((age) => age <= limitMs).length,
            p95UpperMs: ages[Math.ceil(ages.length * 0.95) - 1] ?? null,
            maxUpperMs: ages.at(-1) ?? null,
          },
        ];
      }),
    );
    return {
      limitMs,
      grades,
      complete: rows.length > 0 && families.every((lane) => grades[lane].within === rows.length),
      evidence: {
        fields: ['eventSha256', 'earliestMs', 'presentByMs', 'subjectByMs', 'discoveryByMs', 'timelyDurable'],
        rows,
      },
    };
  }
  return { sample, close };
}
