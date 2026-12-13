import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const homeCount = 4096;
const decimal = /^(0|[1-9]\d*)$/;
const captureId = /^[A-Za-z0-9_-]{1,64}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const subjectType = /^[a-z][a-z0-9_]*:[A-Za-z][A-Za-z0-9_]*$/;
const identityFields = ['database', 'databaseOid', 'systemId', 'postmasterStart'];
const sha256 = (payload) => createHash('sha256').update(payload).digest('hex');
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);

function requireEvidence(condition, message) {
  if (!condition) throw new Error(message);
}

export function publicationHeadMap(snapshot) {
  requireEvidence(
    matches(captureId, snapshot?.capture) &&
      identityFields.every((field) => typeof snapshot[field] === 'string' && snapshot[field].length) &&
      matches(decimal, snapshot.databaseOid) &&
      matches(decimal, snapshot.systemId) &&
      Number.isSafeInteger(snapshot.readStartedMs) &&
      Number.isSafeInteger(snapshot.readFinishedMs) &&
      snapshot.readStartedMs > 0 &&
      snapshot.readFinishedMs >= snapshot.readStartedMs &&
      Array.isArray(snapshot.heads) &&
      snapshot.heads.length === homeCount,
    'Invalid or incomplete native cut',
  );
  const homes = new Map();
  for (const head of snapshot.heads) {
    requireEvidence(
      Number.isInteger(head?.home) &&
        head.home >= 0 &&
        head.home < homeCount &&
        !homes.has(head.home) &&
        Number.isInteger(head.epoch) &&
        head.epoch > 0 &&
        head.epoch <= 2_147_483_647 &&
        matches(decimal, head.position) &&
        head.position.length <= 19 &&
        BigInt(head.position) <= 9_223_372_036_854_775_807n,
      'Invalid or duplicate native home head',
    );
    homes.set(head.home, head);
  }
  return homes;
}

export function changedRanges(before, after) {
  const lower = publicationHeadMap(before);
  const upper = publicationHeadMap(after);
  requireEvidence(
    before.capture === after.capture && identityFields.every((field) => before[field] === after[field]),
    'Native capture or database identity changed',
  );
  requireEvidence(before.readFinishedMs < after.readStartedMs, 'Native cut timestamps overlap');
  const ranges = [];
  for (let home = 0; home < homeCount; home++) {
    const lo = lower.get(home);
    const hi = upper.get(home);
    requireEvidence(
      lo.epoch === hi.epoch && BigInt(lo.position) <= BigInt(hi.position),
      'Reset or regressed home ' + home,
    );
    if (lo.position !== hi.position) ranges.push({ home, epoch: lo.epoch, lo: lo.position, hi: hi.position });
  }
  return ranges;
}

/** Results are ordered by the native outbox key and include every event, not just births. */
export function gradePublicationBirths(ranges, rows) {
  let offset = 0;
  let envelopes = 0;
  const ids = new Set();
  const subjects = new Set();
  const births = [];

  for (const { home, epoch, lo, hi } of ranges) {
    let position = BigInt(lo) + 1n;
    let eventSeq = 0;
    let eventCount = 0;
    while (rows[offset]?.home === home) {
      const row = rows[offset++];
      const at = home + '/' + position + '/' + eventSeq;
      requireEvidence(
        position <= BigInt(hi) &&
          row.position === position.toString() &&
          row.epoch === epoch &&
          row.eventSeq === eventSeq &&
          Number.isInteger(row.eventCount) &&
          row.eventCount > eventSeq &&
          (eventSeq === 0 || eventCount === row.eventCount) &&
          typeof row.isBirth === 'boolean',
        'Gap or malformed native event envelope at ' + at,
      );
      if (row.isBirth) {
        requireEvidence(
          matches(uuid, row.eventId) &&
            !ids.has(row.eventId) &&
            matches(uuid, row.subjectId) &&
            !subjects.has(row.subjectId) &&
            matches(subjectType, row.birthType) &&
            matches(uuid, row.transactionId),
          'Missing, minimized, duplicate or unclassifiable Subject birth at ' + at,
        );
        ids.add(row.eventId);
        subjects.add(row.subjectId);
        births.push({
          partitionNo: home,
          epoch,
          position: row.position,
          eventSeq,
          eventId: row.eventId,
          subjectId: row.subjectId,
          subjectType: row.birthType,
          transactionId: row.transactionId,
        });
      }
      eventCount = row.eventCount;
      eventSeq++;
      if (eventSeq === eventCount) {
        envelopes++;
        eventSeq = 0;
        position++;
      }
    }
    requireEvidence(eventSeq === 0 && position === BigInt(hi) + 1n, 'Incomplete native event range for home ' + home);
  }
  requireEvidence(offset === rows.length, 'Native row outside the declared home ranges');

  const bookIds = births.filter((birth) => birth.subjectType === 'schema:Book').map((birth) => birth.subjectId);
  return {
    positionsChecked: envelopes,
    eventsChecked: rows.length,
    subjectBirthCount: births.length,
    bookBirthCount: bookIds.length,
    otherBirthCount: births.length - bookIds.length,
    bookCohortSha256: sha256(
      bookIds
        .sort()
        .map((id) => id + '\n')
        .join(''),
    ),
    birthEvidenceSha256: sha256(JSON.stringify(births)),
    births,
  };
}

function verifyExpectedClosingCut(expected, native) {
  const expectedHomes = publicationHeadMap(expected);
  const nativeHomes = publicationHeadMap(native);
  requireEvidence(
    expected.capture === native.capture &&
      identityFields.every((field) => expected[field] === native[field]) &&
      expected.readFinishedMs <= native.readStartedMs &&
      [...nativeHomes].every(([home, actual]) => {
        const pinned = expectedHomes.get(home);
        return pinned.epoch === actual.epoch && pinned.position === actual.position;
      }),
    'Supplied closing heads differ from the native census snapshot',
  );
}

// The identity, closing heads and event rows are all read after BEGIN on the same client.
export async function capturePublicationBirths(db, before, expected, sql, clock = Date.now, maxPositions) {
  publicationHeadMap(before);
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const readStartedMs = clock();
    const {
      rows: [identity],
    } = await db.query(`SELECT current_database() AS database,
      (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS "databaseOid",
      (SELECT system_identifier::text FROM pg_control_system()) AS "systemId",
      extract(epoch FROM pg_postmaster_start_time())::text AS "postmasterStart"`);
    const { rows: heads } = await db.query(
      'SELECT partition_no AS home,epoch,position::text FROM core.partition ORDER BY partition_no',
    );
    const after = { capture: before.capture, ...identity, heads, readStartedMs, readFinishedMs: clock() };
    const ranges = changedRanges(before, after);
    if (maxPositions !== undefined) {
      const positions = ranges.reduce((n, { lo, hi }) => n + BigInt(hi) - BigInt(lo), 0n);
      requireEvidence(positions <= BigInt(maxPositions), 'Native event range exceeds the diagnostic budget');
    }
    if (expected) verifyExpectedClosingCut(expected, after);
    const { rows } = ranges.length ? await db.query(sql, [JSON.stringify(ranges)]) : { rows: [] };
    const census = gradePublicationBirths(ranges, rows);
    await db.query('COMMIT');
    return { after, ranges, ...census };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function main([action, beforePath, afterPath, ...extra]) {
  requireEvidence(
    action === 'close' && beforePath && !extra.length,
    'Use close <before-heads.json> [<expected-after-heads.json>]',
  );
  const beforeBytes = readFileSync(beforePath);
  const expectedBytes = afterPath && readFileSync(afterPath);
  const before = JSON.parse(beforeBytes);
  const expected = expectedBytes && JSON.parse(expectedBytes);
  const sql = readFileSync(new URL('./mixed-publication-births.sql', import.meta.url), 'utf8');
  const { Client } = createRequire(new URL('../../services/kernel/package.json', import.meta.url))('pg');
  const db = new Client({ application_name: 'mixed-publication-birth-audit' });
  await db.connect();
  try {
    const census = await capturePublicationBirths(db, before, expected, sql);
    console.log(
      JSON.stringify({
        capture: before.capture,
        beforeSha256: sha256(beforeBytes),
        expectedAfterSha256: expectedBytes ? sha256(expectedBytes) : null,
        auditSqlSha256: sha256(sql),
        ...census,
      }),
    );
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
