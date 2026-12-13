import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const captureId = /^[A-Za-z0-9_-]{1,64}$/;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const marker = 'Mixed Create ACK ';

function requireEvidence(condition, message) {
  if (!condition) throw new Error(message);
}

// Accept k6 --log-format raw or json. Never return unrelated lines or credential material.
export function readMixedAcks(log, report) {
  const createOnly = report.profile === 'create-only';
  requireEvidence(
    (createOnly || report.profile === 'capacity' || report.profile === 'book-journey') &&
      typeof report.createAckCapture === 'string' &&
      captureId.test(report.createAckCapture),
    'Missing mixed Book ACK capture',
  );
  const start = report.windowStartMs;
  const end = start + report.durationSeconds * 1000;
  requireEvidence(
    Number.isSafeInteger(start) && start > 0 && Number.isSafeInteger(end) && end > start,
    'Invalid scoring window',
  );
  const ordinals = new Set();
  const subjects = new Set();
  const receipts = [];
  let run = report.runIncarnation;
  for (const line of log.split(/\r?\n/)) {
    if (!line.includes(marker)) continue;
    let a;
    try {
      const message = line.startsWith('{') ? JSON.parse(line).msg : line;
      if (typeof message !== 'string' || !message.startsWith(marker)) throw new Error();
      a = JSON.parse(message.slice(marker.length));
    } catch {
      throw new Error('Expected a complete raw or JSON k6 ACK log entry');
    }
    requireEvidence(
      a.capture === report.createAckCapture && a.windowStartMs === start,
      'ACK capture or window mismatch',
    );
    requireEvidence(/^[0-9a-f]{16}$/.test(a.run), 'Invalid input run');
    run ??= a.run;
    requireEvidence(a.run === run, 'Mixed input runs');
    requireEvidence(
      Number.isSafeInteger(a.ordinal) &&
        a.ordinal >= 0 &&
        a.ordinal < report.dispatched &&
        (createOnly || [6, 16].includes(a.ordinal % 20)),
      'Invalid Create ordinal',
    );
    requireEvidence(
      uuid.test(a.subjectId) && uuid.test(a.actorId) && /^[0-9a-f]{64}$/.test(a.responseSha256),
      'Invalid ACK identity',
    );
    requireEvidence(!ordinals.has(a.ordinal) && !subjects.has(a.subjectId), 'Repeated Create ordinal or Subject');
    requireEvidence(
      [a.startedAtMs, a.acknowledgedAtMs, a.scoredAtMs].every(Number.isSafeInteger) &&
        a.startedAtMs >= start &&
        a.acknowledgedAtMs >= a.startedAtMs &&
        a.scoredAtMs >= a.acknowledgedAtMs,
      'Invalid ACK chronology',
    );
    ordinals.add(a.ordinal);
    subjects.add(a.subjectId);
    receipts.push({
      ordinal: a.ordinal,
      actorId: a.actorId,
      subjectId: a.subjectId,
      expectedLabel: 'q' + run + 'w' + a.ordinal.toString(36),
      startedAtMs: a.startedAtMs,
      acknowledgedAtMs: a.acknowledgedAtMs,
      scoredAtMs: a.scoredAtMs,
      responseSha256: a.responseSha256,
      timely: a.scoredAtMs < end,
    });
  }
  receipts.sort((a, b) => a.ordinal - b.ordinal);
  const create = report.operations.create;
  const onTime = receipts.filter((a) => a.timely).length;
  requireEvidence(
    receipts.length === create.successful &&
      onTime === create.successfulInWindow &&
      receipts.length - onTime === create.successfulAfterWindow,
    'ACK ledger disagrees with Create counters',
  );
  return receipts;
}

function headMap(rows) {
  const result = new Map();
  for (const row of rows) {
    requireEvidence(
      Number.isInteger(row.home) &&
        row.home >= 0 &&
        !result.has(row.home) &&
        Number.isSafeInteger(row.epoch) &&
        row.epoch > 0 &&
        typeof row.position === 'string' &&
        /^\d+$/.test(row.position),
      'Invalid native partition head',
    );
    result.set(row.home, row);
  }
  return result;
}

export function requireBookReceipt(a, b) {
  requireEvidence(
    b && a.subjectId === b.subjectId && a.actorId === b.actorId,
    'Native identity mismatch at ordinal ' + a.ordinal,
  );
  requireEvidence(
    uuid.test(b.transactionId) &&
      b.matchedReceiptCount === 1 &&
      b.createdEventCount === 1 &&
      b.matchedCreatePayloadCount === 1 &&
      b.positionCreateEventCount === 1 &&
      typeof b.position === 'string' &&
      /^[1-9]\d*$/.test(b.position),
    'Incomplete native Book birth at ordinal ' + a.ordinal,
  );
}

export function proveFreshBirths(acks, nativeRows, before, after, report) {
  requireEvidence(
    before.capture === report.createAckCapture &&
      after.capture === before.capture &&
      before.database === after.database &&
      before.databaseOid === after.databaseOid &&
      before.systemId === after.systemId &&
      before.postmasterStart === after.postmasterStart,
    'Native capture or database identity changed',
  );
  requireEvidence(
    Number.isSafeInteger(before.readFinishedMs) &&
      Number.isSafeInteger(after.readStartedMs) &&
      before.readFinishedMs < report.windowStartMs &&
      after.readStartedMs >= report.windowStartMs + report.durationSeconds * 1000 &&
      acks.every((a) => a.scoredAtMs <= after.readStartedMs),
    'Native cuts do not enclose the scored and drained ACKs',
  );
  const lower = headMap(before.heads),
    upper = headMap(after.heads);
  const byOrdinal = new Map(nativeRows.map((row) => [row.ordinal, row]));
  requireEvidence(
    nativeRows.length === acks.length && byOrdinal.size === acks.length,
    'Native evidence cardinality mismatch',
  );
  const births = acks.map((a) => {
    const b = byOrdinal.get(a.ordinal);
    requireBookReceipt(a, b);
    const lo = lower.get(b.partitionNo),
      hi = upper.get(b.partitionNo);
    requireEvidence(
      lo &&
        hi &&
        lo.epoch === b.epoch &&
        hi.epoch === b.epoch &&
        BigInt(lo.position) < BigInt(b.position) &&
        BigInt(b.position) <= BigInt(hi.position),
      'Birth outside the native cuts, replay or changed epoch at ordinal ' + a.ordinal,
    );
    requireEvidence(
      typeof b.receiptCreatedUs === 'string' &&
        /^\d+$/.test(b.receiptCreatedUs) &&
        BigInt(a.startedAtMs) * 1000n <= BigInt(b.receiptCreatedUs) &&
        BigInt(b.receiptCreatedUs) < (BigInt(a.acknowledgedAtMs) + 1n) * 1000n,
      'Native receipt outside the original request at ordinal ' + a.ordinal,
    );
    return {
      ordinal: a.ordinal,
      subjectId: a.subjectId,
      actorId: a.actorId,
      startedAtMs: a.startedAtMs,
      acknowledgedAtMs: a.acknowledgedAtMs,
      receiptCreatedUs: b.receiptCreatedUs,
      scoredAtMs: a.scoredAtMs,
      responseSha256: a.responseSha256,
      partitionNo: b.partitionNo,
      epoch: b.epoch,
      position: b.position,
      transactionId: b.transactionId,
      timely: a.timely,
    };
  });
  requireEvidence(
    new Set(births.map((b) => b.transactionId)).size === births.length &&
      new Set(births.map((b) => [b.partitionNo, b.epoch, b.position].join('/'))).size === births.length,
    'Reused native birth coordinates',
  );
  const timely = births.filter((b) => b.timely);
  const subjectIds = timely
    .map((b) => b.subjectId)
    .sort()
    .map((id) => id + '\n')
    .join('');
  const checkedHomes = [...new Set(births.map((b) => b.partitionNo))].sort((a, b) => a - b);
  return {
    capture: before.capture,
    nativeCuts: {
      database: before.database,
      databaseOid: before.databaseOid,
      systemId: before.systemId,
      postmasterStart: before.postmasterStart,
      beforeReadFinishedMs: before.readFinishedMs,
      afterReadStartedMs: after.readStartedMs,
      heads: checkedHomes.map((home) => ({
        home,
        epoch: lower.get(home).epoch,
        beforePosition: lower.get(home).position,
        afterPosition: upper.get(home).position,
      })),
    },
    durableAckCount: timely.length,
    durableAckCohortSha256: sha256(subjectIds),
    birthEvidenceSha256: sha256(JSON.stringify(births)),
    totalSuccessfulThroughDrain: births.length,
    births,
  };
}

export async function cut(db, capture) {
  const readStartedMs = Date.now();
  const {
    rows: [identity],
  } = await db.query(`SELECT current_database() AS database,
    (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS "databaseOid",
    (SELECT system_identifier::text FROM pg_control_system()) AS "systemId", extract(epoch FROM pg_postmaster_start_time())::text AS "postmasterStart"`);
  const { rows: heads } = await db.query(
    'SELECT partition_no AS home,epoch,position::text FROM core.partition ORDER BY partition_no',
  );
  return { capture, ...identity, heads, readStartedMs, readFinishedMs: Date.now() };
}

async function main([action, first, reportPath, logPath, ...extra]) {
  const beforeBytes = action === 'after' && first ? readFileSync(first) : null;
  const before = beforeBytes && JSON.parse(beforeBytes);
  const capture = before ? before.capture : first;
  requireEvidence(
    typeof capture === 'string' &&
      captureId.test(capture) &&
      !extra.length &&
      ((action === 'before' && !reportPath && !logPath) || (action === 'after' && reportPath && logPath)),
    'Use before <capture-id> or after <before.json> <result.json> <raw-or-json-k6.log>',
  );
  const reportBytes = before && readFileSync(reportPath);
  const report = before && JSON.parse(reportBytes);
  const acks = before && readMixedAcks(readFileSync(logPath, 'utf8'), report);
  const { Client } = createRequire(new URL('../../services/kernel/package.json', import.meta.url))('pg');
  const db = new Client({ application_name: 'mixed-create-audit' });
  await db.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const snapshot = await cut(db, capture);
    let output = snapshot;
    if (before) {
      const sql = readFileSync(new URL('./mixed-create-births.sql', import.meta.url), 'utf8');
      const addresses = acks.map(({ ordinal, subjectId, actorId, expectedLabel }) => ({
        ordinal,
        subjectId,
        actorId,
        expectedLabel,
      }));
      const { rows } = await db.query(sql, [JSON.stringify(addresses)]);
      output = {
        ...proveFreshBirths(acks, rows, before, snapshot, report),
        resultSha256: sha256(reportBytes),
        beforeSha256: sha256(beforeBytes),
        auditSqlSha256: sha256(sql),
      };
    }
    await db.query('COMMIT');
    console.log(JSON.stringify(output));
  } finally {
    await db.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
