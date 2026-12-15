// Read a completed product block independently of the original user's save, readback and retry.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { productHttpFailure } from './product-failure.mjs';
import { productArrivals } from './arrival-budget.js';
import { requireBookReceipt } from './mixed-create-receipts.mjs';
import { capturePublicationBirths, publicationHeadMap } from './mixed-publication-births.mjs';
import { hasCurrentSubjectEvidence } from './search-evidence.js';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const sql = (name) => readFileSync(new URL('./' + name + '.sql', import.meta.url), 'utf8');
const deadlineMs = 15_000;
class EvidenceError extends Error {}
function check(valid, reason) {
  if (!valid) throw new EvidenceError(reason);
}

export function bookAttempt({ rows, stages, bookWrite }, key, beforeMs, afterMs) {
  const plan = productArrivals();
  const index = plan.findIndex(({ name }) => name === 'create');
  check(
    rows?.length === plan.length &&
      stages?.length === plan.length &&
      plan.every(({ name }, i) => rows[i]?.name === name) &&
      stages[index],
    'incomplete product schedule',
  );
  const row = rows[index];
  const ack = stages[index].ack;
  if (row.dispatchedMs === null) {
    check(bookWrite === null && ack === undefined, 'unexpected write evidence');
    return null;
  }
  check(
    Number.isFinite(row.dispatchedMs) &&
      bookWrite?.keySha256 === sha256(key) &&
      Number.isSafeInteger(bookWrite.startedAtMs) &&
      beforeMs < bookWrite.startedAtMs &&
      bookWrite.startedAtMs <= afterMs,
    'unbound Book attempt',
  );
  const { startedAtMs, acknowledgedAtMs, subjectSha256 } = bookWrite;
  check(
    ack === undefined
      ? acknowledgedAtMs === undefined && subjectSha256 === undefined && row.error !== undefined
      : Number.isFinite(ack) &&
          ack >= 0 &&
          Number.isSafeInteger(acknowledgedAtMs) &&
          startedAtMs <= acknowledgedAtMs &&
          acknowledgedAtMs <= afterMs &&
          typeof subjectSha256 === 'string' &&
          /^[a-f0-9]{64}$/.test(subjectSha256),
    'inconsistent Book acknowledgement',
  );
  return bookWrite;
}

// The retained label is the command-specific title. Recover even if the client lost the response.
export function bindBookReceipt(write, birth, request, native, closingMs) {
  requireBookReceipt(request, native);
  check(
    ['subjectId', 'partitionNo', 'epoch', 'position', 'transactionId'].every((key) => birth[key] === native[key]) &&
      (write.subjectSha256 === undefined || write.subjectSha256 === sha256(birth.subjectId)),
    'Book identity differs',
  );
  const receiptMs = Number(BigInt(native.receiptCreatedUs) / 1000n);
  check(
    write.startedAtMs <= receiptMs && receiptMs <= (write.acknowledgedAtMs ?? closingMs),
    'receipt timestamp outside attempt',
  );
  return receiptMs;
}

export function bookOutcome(lane, page, id, key, startedAtMs, receivedAtMs) {
  const discovery = lane === 'discovery';
  const hits = discovery ? page?.hits : page?.subjects;
  const asOf = typeof page?.as_of === 'string' ? Date.parse(page.as_of) : NaN;
  if (!Array.isArray(hits) || !Number.isFinite(asOf) || asOf > receivedAtMs) return 'invalid';
  const found = hits.filter((hit) => (discovery ? hit?.key?.id : hit?.id) === id);
  if (!found.length) return 'missing';
  const [hit] = found;
  if (
    found.length > 1 ||
    (discovery
      ? hit.key.owner !== 'semantic' || hit.key.kind !== 'schema:Book'
      : hit.type !== 'schema:Book' || hit.labels?.en !== key)
  )
    return 'invalid';
  if (
    lane !== 'suggest' &&
    !(
      hasCurrentSubjectEvidence(hit, id) &&
      hit.matchEvidence.reasons.some((r) => r.field === 'title' && r.language === 'en' && r.text === key)
    )
  )
    return 'unproven title';
  return asOf < startedAtMs ? 'stale as_of' : 'visible';
}

async function probe(origin, lane, write, { subjectId, expectedLabel: text }) {
  const start = Date.now();
  let result = 'transport';
  let status = null;
  try {
    const json =
      lane === 'discovery'
        ? { representation: 'discovery-v1', text, languages: ['en'], limit: 20 }
        : { text, filter: { type: { in: ['schema:Book'] } }, languages: ['en'], limit: 10 };
    const suggest = lane === 'suggest';
    const path = suggest ? '/v1/subjects:suggest?q=' + encodeURIComponent(text) : '/v1/subjects:search';
    const response = await fetch(origin + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      ...(!suggest && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) }),
    });
    status = response.status;
    const bytes = await response.text();
    if (status === 200) {
      result = 'invalid';
      result = bookOutcome(lane, JSON.parse(bytes), subjectId, text, write.startedAtMs, Date.now());
    } else result = productHttpFailure(status, bytes);
  } catch {
    // Preserve the failure category only. Transport and parse errors may contain paths or response data.
  }
  const end = Date.now();
  check(start >= (write.acknowledgedAtMs ?? write.startedAtMs) && end >= start, 'clock regression');
  const sinceAttemptMs = end - write.startedAtMs;
  return {
    status,
    result,
    durationMs: end - start,
    sinceAttemptMs,
    sinceAckMs: write.acknowledgedAtMs === undefined ? null : end - write.acknowledgedAtMs,
    observedByDeadline: result === 'visible' && sinceAttemptMs <= deadlineMs,
  };
}

// Restrict attribution to one released native registration per lane on both sides of the guest reads.
export async function targets(db, prefix, { subjectConsumer, discoveryConsumer }) {
  const { rows } = await db.query(sql('product-publication-targets'), [prefix]);
  const subjects = rows.filter((r) => r.lane === 'subject');
  const copies = rows.filter((r) => r.lane === 'discovery');
  const [s] = subjects,
    [d] = copies;
  return {
    subject:
      subjects.length === 1 && s.indexName === prefix + 'subjects-g' + s.generation && s.uuid && s.job && s.pass
        ? { ...s, consumer: subjectConsumer(prefix, s.generation) }
        : null,
    discovery: copies.length === 1 && d.uuid ? { ...d, consumer: discoveryConsumer(prefix, d.generation) } : null,
  };
}

export function publisherEvidence(lane, before, after, row) {
  if (!before || !after) return { state: 'unqualified' };
  if (!isDeepStrictEqual(before, after)) return { state: 'changed' };
  const { settled, covered, oldestPendingMs } = row;
  check(
    row.lane === lane &&
      typeof settled === 'boolean' &&
      typeof covered === 'boolean' &&
      (oldestPendingMs === null || (Number.isFinite(oldestPendingMs) && oldestPendingMs >= 0)),
    'invalid publication receipt',
  );
  return {
    state: settled && covered ? 'confirmed' : 'incomplete',
    generation: before.generation,
    targetSha256: sha256(JSON.stringify(before)),
    settled,
    covered,
    oldestPendingMs,
  };
}

export async function publicationRows(db, prefix, { subject: s, discovery: d }, originals) {
  check(originals.length >= 1 && originals.length <= 512, 'invalid publication page');
  const { rows } = await db.query(sql('product-publication'), [
    prefix,
    JSON.stringify(
      originals.map(({ partitionNo, epoch, position, subjectId, route, event, slot }) => ({
        home: partitionNo,
        epoch,
        birth: position,
        id: subjectId,
        route,
        origin: event,
        slot,
      })),
    ),
    s?.indexName,
    s?.uuid,
    s?.consumer,
    d?.generation,
    d?.uuid,
    d?.allocation,
    d?.consumer,
  ]);
  return rows;
}

async function observe(db, { origin, prefix, consumers }, write, request, native, receiptMs) {
  const start = await targets(db, prefix, consumers);
  const [subject, discovery, suggest] = await Promise.all(
    ['subject', 'discovery', 'suggest'].map((lane) => probe(origin, lane, write, request)),
  );
  const from = Date.now();
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const end = await targets(db, prefix, consumers);
  const s = end.subject,
    d = end.discovery;
  const rows = await publicationRows(db, prefix, end, [native]);
  await db.query('COMMIT');
  const to = Date.now();
  check(
    rows.length === 2 && to >= from && from >= (write.acknowledgedAtMs ?? receiptMs),
    'publication cut unavailable',
  );
  const publishers = {
    subject: publisherEvidence(
      'subject',
      start.subject,
      s,
      rows.find((row) => row.lane === 'subject'),
    ),
    discovery: publisherEvidence(
      'discovery',
      start.discovery,
      d,
      rows.find((row) => row.lane === 'discovery'),
    ),
  };
  return {
    publishers,
    sinceReceiptMs: [from - receiptMs, to - receiptMs],
    sinceAckMs:
      write.acknowledgedAtMs === undefined ? null : [from - write.acknowledgedAtMs, to - write.acknowledgedAtMs],
    publicReads: { subject, discovery, suggest },
    complete:
      write.acknowledgedAtMs !== undefined &&
      Object.values(publishers).every((p) => p.state === 'confirmed') &&
      [subject, discovery, suggest].every((p) => p.observedByDeadline),
  };
}

export async function audit(db, before, report, { key, actorId, origin, prefix, consumers }) {
  const censusSql = sql('mixed-publication-births').trimEnd().replace(/;$/, '') + '\nLIMIT 16385';
  const census = await capturePublicationBirths(db, before, undefined, censusSql, Date.now, 4096);
  const { bookBirthCount, birthEvidenceSha256, positionsChecked, eventsChecked } = census;
  check(eventsChecked <= 16384 && bookBirthCount <= 1, 'ambiguous or oversized capture');
  const closingMs = census.after.readStartedMs;
  const write = bookAttempt(report, key, before.readFinishedMs, closingMs);
  const result = {
    complete: false,
    bookBirthCount,
    birthEvidenceSha256,
    positionsChecked,
    eventsChecked,
    attempted: write !== null,
    acknowledged: write?.acknowledgedAtMs !== undefined,
  };
  check(write || bookBirthCount === 0, 'unexpected Book birth');
  if (!write || !bookBirthCount) return { ...result, receipt: write ? 'no birth' : 'unissued' };
  const birth = census.births.find((b) => b.subjectType === 'schema:Book');
  const request = { ordinal: 0, subjectId: birth.subjectId, actorId, expectedLabel: key };
  const { rows } = await db.query(sql('mixed-create-births'), [JSON.stringify([request])]);
  const [native] = rows;
  if (rows.length !== 1 || native.matchedReceiptCount !== 1) return { ...result, receipt: 'unmatched' };
  const receiptMs = bindBookReceipt(write, birth, request, native, closingMs);
  return {
    ...result,
    receipt: 'verified',
    receiptSha256: sha256(JSON.stringify(native)),
    subjectSha256: sha256(birth.subjectId),
    ...(await observe(
      db,
      { origin, prefix, consumers },
      write,
      request,
      { ...native, event: birth.eventId, slot: birth.eventSeq },
      receiptMs,
    )),
  };
}

export async function preparePublicationAudit(beforePath, origin, { blockId, accounts }, commandKey) {
  const prefix = process.env.KERNEL_SEARCH_PREFIX;
  const consumers = await import('../../services/kernel/src/search/consumer-name.ts');
  check(
    /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) &&
      new URL(origin).origin === origin &&
      prefix &&
      consumers.isAdmittedSearchPrefix(prefix),
    'local Kernel and Search prefix required',
  );
  const key = commandKey(blockId, 'create', 0);
  const before = readFileSync(beforePath);
  const cut = JSON.parse(before);
  publicationHeadMap(cut);
  check(cut.readFinishedMs <= Date.now(), 'invalid opening cut');
  const { Client } = createRequire(new URL('../../services/kernel/package.json', import.meta.url))('pg');
  return async (report) => {
    const db = new Client({
      application_name: 'product-publication',
      options: '-c default_transaction_read_only=on',
      statement_timeout: 3000,
      connectionTimeoutMillis: 3000,
    });
    await db.connect();
    try {
      const result = await audit(db, cut, JSON.parse(report), {
        key,
        actorId: accounts[0].id,
        origin,
        prefix,
        consumers,
      });
      return { beforeSha256: sha256(before), reportSha256: sha256(report), ...result };
    } finally {
      await db.end();
    }
  };
}

async function main([beforePath, reportPath, ...extra]) {
  const { PRODUCT_FIXTURE: file, KERNEL_URL: origin } = process.env;
  const { productCommandKey } = await import('./product-journeys.mjs');
  check(beforePath && reportPath && !extra.length, 'use product-publication.mjs before.json report.json');
  check(file && !(statSync(file).mode & 0o077), 'private fixture required');
  const observe = await preparePublicationAudit(
    beforePath,
    origin,
    JSON.parse(readFileSync(file, 'utf8')),
    productCommandKey,
  );
  const result = await observe(readFileSync(reportPath));
  console.log(JSON.stringify(result));
  if (!result.complete) process.exitCode = 1;
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof EvidenceError ? error.message : 'Book publication evidence unavailable');
    process.exitCode = 1;
  });
}
