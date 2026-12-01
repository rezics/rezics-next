import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const digest = (data) => createHash('sha256').update(data).digest('hex');
const canonical = (v) => Array.isArray(v) ? v.map(canonical) :
  v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function bindOpening(dir, arm, releases) {
  assert.ok(['00-control', '10-search', '01-book', '11-both'].includes(arm));
  const bytes = (name) => readFileSync(join(dir, name));
  const read = (name) => JSON.parse(bytes(name));
  const source = read(arm + '-source-start.json');
  const intended = releases[arm];
  const publishedBytes = bytes(arm + '-published.json');
  const published = JSON.parse(publishedBytes);
  assert.deepEqual(source, { arm, commit: intended.pin, tree: intended.tree, publishedReceiptSha256: digest(publishedBytes) });
  const locations = read('physical-pair.json');
  const armNames = Object.keys(locations).filter(key => key !== 'archive').sort();
  const allowed = armNames.length === 2 ? ['00-control','11-both'] : ['00-control','01-book','10-search','11-both'];
  assert.deepEqual(armNames, allowed);
  assert.equal(new Set(Object.values(locations)).size, armNames.length + 1);
  assert.equal(published.arm, arm);
  assert.equal(published.intendedRelease, intended.pin);
  assert.equal(published.clone, locations[arm]);
  assert.equal(published.archive, locations.archive);
  const seal = read('sealed-cut.json');
  const cutBytes = bytes('preliminary-cut.json');
  const cut = JSON.parse(cutBytes);
  assert.equal(seal.status, 'sealed-awaiting-reopen');
  assert.equal(seal.archive, locations.archive);
  assert.equal(cut.version, 'natural-two-layout-source/v1');
  assert.equal(digest(cutBytes), seal.preliminarySha256);
  assert.equal(published.publicCutSha256, seal.preliminarySha256);
  assert.equal(published.sealedManifest, digest(readFileSync(join(locations.archive,'pair.json'))));
  assert.equal(published.sealedManifest, seal.pairManifestSha256);
  for (const role of ['database', 'search']) {
    const mount = published.mounts[role];
    assert.equal(mount.source, join(published.clone, role));
    assert.match(mount.container, /^[0-9a-f]{64}$/);
  }
  assert.notEqual(published.mounts.database.container, published.mounts.search.container);
  const seed = read('public-seed.json');
  assert.equal(cut.nativeCut.fixture, seed.fixtureIncarnation);
  assert.equal(cut.nativeCut.cohort, digest(JSON.stringify(canonical(seed))));
  assert.equal(seed.persons.length, 220);
  const actors = seed.persons.map(({slot, handle, accountId}, i) => {
    assert.equal(slot, i);
    assert.equal(handle, 'cataloguepilot' + String(i).padStart(3, '0'));
    assert.match(accountId, uuid);
    return accountId;
  });
  assert.equal(new Set(actors).size, actors.length);
  const subjects = cut.catalogue.subjects;
  assert.equal(subjects.length, 72);
  assert.equal(new Set(subjects.map(s => s.id)).size, subjects.length);
  const typed = subjects.map(({id, kind, text}) => {
    assert.match(id, uuid);
    assert.ok(typeof kind === 'string' && kind.length && typeof text === 'string' && text.length);
    return [id, kind, text];
  });
  return { cutSha256: seal.preliminarySha256,
    armSource: {arm, commit: source.commit, tree: source.tree, archiveManifestSha256: published.sealedManifest},
    actorAndSubjectSha256: digest(JSON.stringify([actors, typed.map(([id, , text]) => [id, text])])),
    publicCorpusSha256: digest(JSON.stringify(typed)) };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const [directory, arm, releaseIndex] = process.argv.slice(2);
  assert.ok(directory && arm && releaseIndex && process.argv.length === 5, 'Usage: node bind-open-arm.mjs OPEN_FIXTURE ARM RELEASE_INDEX');
  const bytes = readFileSync(resolve(releaseIndex));
  assert.equal(digest(bytes), '54f9eb352330bbae654df82044338c13693a340e467a2998dab57aa6aec05515');
  console.log(JSON.stringify(bindOpening(resolve(directory), arm, JSON.parse(bytes).releases)));
}
