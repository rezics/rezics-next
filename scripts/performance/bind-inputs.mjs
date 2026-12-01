import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const json = (file) => JSON.parse(readFileSync(file));
const sha = (value) => createHash('sha256').update(value).digest('hex');
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const canonical = (value) => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
    : value;

// public-seed.json comes from the ordinary seed, independently of the k6 input.
// Bind both to the cut that the physical-store observer actually reopened.
export function bindInputs(seed, cutBytes, reopened, catalogue) {
  const cut = JSON.parse(cutBytes);
  assert.equal(reopened.status, 'three-reopened-public-observations-match');
  assert.equal(reopened.cutSha256, sha(cutBytes));
  assert.equal(cut.cohort, sha(JSON.stringify(canonical(seed))));
  assert.equal(cut.fixture, seed.fixtureIncarnation);
  assert.ok(typeof cut.fixture === 'string' && cut.fixture.length > 0);
  assert.equal(seed.persons.length, 220);
  const ids = seed.persons.map((person, i) => {
    assert.equal(person.slot, i, 'Public seed pilot slot differs');
    assert.equal(person.handle, 'cataloguepilot' + String(i).padStart(3, '0'));
    assert.ok(uuid.test(person.accountId));
    return person.accountId;
  });
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(catalogue.subjects.length, 72);
  const subjects = catalogue.subjects.map(({ id, text, kind }) => {
    assert.ok(uuid.test(id) && typeof text === 'string' && text.length > 0 && typeof kind === 'string' && kind.length > 0);
    return [id, text];
  });
  assert.equal(new Set(subjects.map(([id]) => id)).size, subjects.length);
  return { ids, fixture: cut.fixture, cutSha256: reopened.cutSha256,
    actorAndSubjectSha256: sha(JSON.stringify([ids, subjects])),
    publicCorpusSha256: sha(JSON.stringify(catalogue.subjects.map(({ id, kind, text }) => [id, kind, text]))) };
}

export function verifyRun(bound, reportBytes, births) {
  const report = JSON.parse(reportBytes);
  assert.equal(report.profile, 'capacity');
  assert.equal(report.accounts, 220);
  assert.equal(report.fixtureSubjects, 72);
  assert.deepEqual(report.mixPer20Arrivals, { subject: 15, search: 3, create: 2 });
  assert.equal(report.actorAndSubjectSha256, bound.actorAndSubjectSha256, 'Issuer actor/title rotation differs from the sealed input');
  assert.equal(report.publicCorpusSha256, bound.publicCorpusSha256, 'Issuer public catalogue differs');
  assert.ok(typeof report.createAckCapture === 'string' && report.createAckCapture.length > 0);
  assert.equal(births.capture, report.createAckCapture);
  assert.equal(births.resultSha256, sha(reportBytes));
  assert.equal(births.birthEvidenceSha256, sha(JSON.stringify(births.births)));
  assert.ok(Number.isSafeInteger(report.dispatched) && report.dispatched >= 0);
  assert.equal(births.births.length, report.operations.create.successful);
  const seen = new Set();
  for (const row of births.births) {
    const slot = row.ordinal % 20;
    assert.ok(Number.isSafeInteger(row.ordinal) && row.ordinal >= 0 && row.ordinal < report.dispatched &&
      (slot === 6 || slot === 16) && !seen.has(row.ordinal), 'Invalid or repeated Book ordinal');
    seen.add(row.ordinal);
    const occurrence = 2 * Math.floor(row.ordinal / 20) + Number(slot === 16);
    assert.ok(row.actorId === bound.ids[occurrence % bound.ids.length], 'Durable Book actor differs from its scheduled pilot');
  }
  return { comparedBirths: seen.size, offeredActorSlots: bound.ids.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, catalogue, ...rest] = process.argv.slice(2);
  const pairPath = rest[0] === '--pair' ? rest.splice(0, 2)[1] : undefined;
  const [result, births] = rest;
  assert.ok(dir && catalogue && [0, 2].includes(rest.length) && (!process.argv.includes('--pair') || pairPath),
    'Usage: node bind-inputs.mjs PUBLISHED_DIR DESTINATION_CATALOGUE [--pair FOLDED_PAIR] [RESULT NATIVE_BIRTHS]');
  const bound = bindInputs(json(resolve(dir, 'public-seed.json')), readFileSync(resolve(dir, 'preliminary-cut.json')),
    json(pairPath ?? resolve(dir, 'published-pair.json')), json(catalogue));
  const { ids, ...publicFields } = bound;
  const grade = result ? verifyRun(bound, readFileSync(result), json(births)) : {};
  console.log(JSON.stringify({ ...publicFields, ...grade }));
}
