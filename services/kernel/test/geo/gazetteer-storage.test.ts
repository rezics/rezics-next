import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { Type } from 'typebox';
import { IdempotencyConflictError } from '../../src/command/command.ts';
import { configureReceiptKeys } from '../../src/command/receipt-key.ts';
import { createPool } from '../../src/database/pool.ts';
import { lookupEventType, registerEventTypes } from '../../src/events/catalogue.ts';
import {
  PLACE_IMPORT_PROPOSED,
  PLACE_SELECTION_CHANGED,
  PlaceConflictError,
  PlaceNotFoundError,
  adoptPlaceImport,
  createPlaceLookupPorts,
  proposePlaceImport,
  readPlaceCandidate,
  retirePlace,
  reversePlaces,
  searchPlaces,
  type PlaceAdoption,
  type PlaceCommand,
  type PlaceReadEvidence,
  type PlaceSnapshot,
  type PlaceSubject,
  type PlaceWriteEvidence,
} from '../../src/geo/gazetteer/index.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const uuid = Type.String({ format: 'uuid' });
const nullableId = Type.Union([uuid, Type.Null()]);
const closed = { additionalProperties: false };
if (!lookupEventType(PLACE_IMPORT_PROPOSED)) {
  registerEventTypes({
    [PLACE_IMPORT_PROPOSED]: Type.Object({ subjectId: uuid, candidateId: uuid }, closed),
  });
}
if (!lookupEventType(PLACE_SELECTION_CHANGED)) {
  registerEventTypes({
    [PLACE_SELECTION_CHANGED]: Type.Object(
      {
        kind: Type.Literal('place'),
        targetId: uuid,
        beforeVersionId: nullableId,
        afterVersionId: nullableId,
      },
      closed,
    ),
  });
}

let database: Awaited<ReturnType<typeof openIsolatedDatabase>>;
let pool: Pool;

beforeAll(async () => {
  database = await openIsolatedDatabase();
  pool = createPool(database.url, { max: 4 });
  configureReceiptKeys(pool, { current: 1, keys: new Map([[1, new Uint8Array(32).fill(81)]]) });
});

afterAll(async () => {
  try {
    await pool?.end();
  } finally {
    await database?.close();
  }
});

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest();
}

function snapshot(
  externalId: string,
  revision: string,
  name: string,
  extra: Partial<Pick<PlaceSnapshot, 'kind' | 'names' | 'parents' | 'address' | 'points'>> = {},
): PlaceSnapshot {
  return {
    source: {
      source: 'wikidata',
      external_id: externalId,
      record_revision: revision,
      digest: digest([externalId, revision, name]).toString('hex'),
      converter_revision: 'wikidata-place@1',
      field_group: 'facts',
    },
    citation: `https://www.wikidata.org/wiki/Special:EntityData/${externalId}.json?revision=${revision}`,
    kind: 'place',
    names: [{ kind: 'primary', language: 'en', value: name }],
    parents: [],
    points: [],
    ...extra,
  };
}

function fixture() {
  const subjects = new Map<string, PlaceSubject>();
  const fenced = new Set<string>();
  const nearby: Awaited<ReturnType<PlaceReadEvidence['findNearby']>>['items'][number][] = [];
  const actor: AccountActor = {
    kind: 'account',
    accountId: newId(11),
    clientId: 'gazetteer-fixture',
    scopes: ['geo:import', 'geo:manage'],
    requestedBy: null,
    authnEpoch: 1,
  };
  const write: PlaceWriteEvidence = {
    inspectSubject: async (_tx, id) => subjects.get(id) ?? null,
    isSourceCurrent: async (_tx, source) => !fenced.has(source.digest),
  };
  const read: PlaceReadEvidence = {
    canReadSubject: async (id) => subjects.get(id)?.redirect === null,
    isSourceCurrent: async (source) => !fenced.has(source.digest),
    findNearby: async () => ({ items: nearby, partial: false }),
  };
  function subject(type = 'schema:Place') {
    const id = newId(subjects.size + 131);
    subjects.set(id, { type, redirect: null });
    return id;
  }
  function command(action: 'geo:import' | 'geo:manage', subjectId: string, input: unknown): PlaceCommand {
    return {
      actor,
      authorization: {
        action,
        resource: { route: routeOf(subjectId)!, id: subjectId },
        authorize: async () => 'execute',
        denied: () => new Error('denied'),
      },
      idempotencyKey: crypto.randomUUID(),
      digest: digest(input),
    };
  }
  function propose(subjectId: string, provider: PlaceSnapshot) {
    const input = { subjectId, snapshot: provider };
    return proposePlaceImport(pool, input, command('geo:import', subjectId, input), write);
  }
  function adopt(
    candidate: Pick<PlaceAdoption, 'subjectId' | 'candidateId'>,
    expectedVersionId: string | null = null,
    selection: Partial<Pick<PlaceAdoption, 'previousSourceSubjectId' | 'parents' | 'geometry'>> = {},
  ) {
    const input = { ...candidate, expectedVersionId, parents: [], geometry: null, ...selection };
    return adoptPlaceImport(pool, input, command('geo:manage', input.subjectId, input), write);
  }
  function search(input: Parameters<typeof searchPlaces>[1]) {
    return searchPlaces(createPlaceLookupPorts(pool, read), input);
  }
  return { subjects, fenced, nearby, subject, command, write, read, propose, adopt, search };
}

test('only adoption exposes names, postal addresses and geometry of the selected cited version', async () => {
  const f = fixture();
  const venue = f.subject('schema:MusicVenue');
  const parent = f.subject('schema:AdministrativeArea');
  const incorrectParent = f.subject('schema:AdministrativeArea');
  await f.adopt(await f.propose(parent, snapshot('Q830001', '700', 'Kōraku', { kind: 'administrativeArea' })));
  await f.adopt(
    await f.propose(incorrectParent, snapshot('Q830002', '700', 'Shinjuku', { kind: 'administrativeArea' })),
  );
  const parentClaim = 'Q830003$00000000-0000-4000-8000-000000000001';
  const pointClaim = 'Q830003$00000000-0000-4000-8000-000000000002';
  const provider = snapshot('Q830003', '700', 'Tokyo Dome', {
    kind: 'venue',
    names: [
      { kind: 'primary', language: 'en', value: 'Tokyo Dome' },
      { kind: 'primary', language: 'ja', value: '東京ドーム' },
      { kind: 'alias', language: 'en', value: 'Big Egg' },
    ],
    parents: [{ claimId: parentClaim, externalId: 'Q830001' }],
    points: [{ claimId: pointClaim, coordinates: [139.75, 35.7], accuracyMeters: 31 }],
    address: { lines: [{ language: 'ja', value: '東京都文京区後楽1-3-61' }], postalCode: '112-0004' },
  });
  const geometry = { claimId: pointClaim };
  const input = { subjectId: venue, snapshot: provider };
  const command = f.command('geo:import', venue, input);
  const candidate = await proposePlaceImport(pool, input, command, f.write);
  expect(await readPlaceCandidate(pool, candidate, f.read)).toMatchObject({
    snapshot: provider,
    currentVersionId: null,
  });
  const reverse = () =>
    reversePlaces(createPlaceLookupPorts(pool, f.read), {
      coordinate: [139.75, 35.7],
      radiusMeters: 250,
    });
  expect((await f.search({ query: 'Tokyo Dome' })).status).toBe('none');
  f.nearby.push({ subjectId: venue, geometryVersionId: newId(177), distanceMeters: 12 });
  expect((await reverse()).items).toEqual([]);
  f.fenced.add(provider.source.digest);
  expect(await proposePlaceImport(pool, input, command, f.write)).toEqual(candidate);
  await expect(
    proposePlaceImport(pool, input, { ...command, digest: digest('other request') }, f.write),
  ).rejects.toBeInstanceOf(IdempotencyConflictError);
  expect(await readPlaceCandidate(pool, candidate, f.read)).toBeNull();
  f.fenced.delete(provider.source.digest);

  const parents = [{ claimId: parentClaim, subjectId: parent }];
  await expect(
    f.adopt(candidate, null, { parents: [{ claimId: parentClaim, subjectId: incorrectParent }], geometry }),
  ).rejects.toBeInstanceOf(PlaceConflictError);
  await expect(f.adopt(candidate, null, { parents, geometry: { claimId: parentClaim } })).rejects.toBeInstanceOf(
    PLACE_IMPORT_PROPOSED,
    PLACE_SELECTION_CHANGED,
    PlaceConflictError,
  );
  const adoption = { ...candidate, expectedVersionId: null, parents, geometry };
  const manage = f.command('geo:manage', venue, adoption);
  const selected = await adoptPlaceImport(pool, adoption, manage, f.write);
  expect(await adoptPlaceImport(pool, adoption, manage, f.write)).toEqual(selected);
  expect((await f.search({ query: 'Tokyo Dome' })).items).toMatchObject([{ ...selected, name: 'Tokyo Dome' }]);
  expect((await f.search({ query: 'ＢＩＧ　ＥＧＧ' })).items).toMatchObject([{ ...selected, name: 'Tokyo Dome' }]);
  expect((await f.search({ query: '', postalCode: '１１２-０００４' })).items).toMatchObject([selected]);
  expect(
    (
      await f.search({
        query: '東京都文京区後楽１-３-６１',
        postalCode: '112-0004',
        parentSubjectId: parent,
        language: 'ja',
      })
    ).items,
  ).toMatchObject([{ ...selected, name: '東京ドーム', parents: [parent], address: provider.address }]);
  expect((await reverse()).items).toEqual([]);
  f.nearby.push({ subjectId: venue, geometryVersionId: selected.versionId, distanceMeters: 12 });
  expect((await reverse()).items).toMatchObject([{ ...selected, distanceMeters: 12 }]);
  f.fenced.add(provider.source.digest);
  expect((await f.search({ query: 'Tokyo Dome' })).status).toBe('none');
  expect((await reverse()).items).toEqual([]);
  const { rows } = await pool.query('SELECT type FROM core.outbox WHERE subject = $1 ORDER BY position', [venue]);
  expect(rows).toEqual([{ type: PLACE_IMPORT_PROPOSED }, { type: PLACE_SELECTION_CHANGED }]);
});

test('updates compare source and selection versions and require explicit correspondence correction', async () => {
  const f = fixture();
  const original = f.subject();
  const corrected = f.subject();
  const first = snapshot('Q830004', '710', 'Original Location');
  const candidate = await f.propose(original, first);
  const selected = await f.adopt(candidate);
  const update = await f.propose(original, snapshot('Q830004', '711', 'Revised Location'));
  await expect(f.adopt(update)).rejects.toBeInstanceOf(PlaceConflictError);
  await expect(f.adopt({ ...update, subjectId: corrected })).rejects.toBeInstanceOf(PlaceNotFoundError);
  const revised = await f.adopt(update, selected.versionId);
  expect((await f.search({ query: 'Original Location' })).status).toBe('none');
  expect((await f.search({ query: 'Revised Location' })).items).toMatchObject([revised]);
  await expect(f.adopt(candidate, revised.versionId)).rejects.toBeInstanceOf(PlaceConflictError);
  const conflicting = await f.propose(original, snapshot('Q830004', '711', 'Conflicting same revision'));
  await expect(f.adopt(conflicting, revised.versionId)).rejects.toBeInstanceOf(PlaceConflictError);
  const correction = await f.propose(corrected, snapshot('Q830004', '712', 'Corrected Location'));
  await expect(f.adopt(correction, null, { previousSourceSubjectId: original })).rejects.toBeInstanceOf(
    PLACE_IMPORT_PROPOSED,
    PLACE_SELECTION_CHANGED,
    PlaceConflictError,
  );
  const retirement = {
    subjectId: original,
    expectedVersionId: revised.versionId,
    transition: { kind: 'correction' },
  } as const;
  await retirePlace(pool, retirement, f.command('geo:manage', original, retirement), f.write);
  await expect(f.adopt(correction)).rejects.toBeInstanceOf(PlaceConflictError);
  const replacement = await f.adopt(correction, null, { previousSourceSubjectId: original });
  expect((await f.search({ query: 'Revised Location' })).status).toBe('none');
  expect((await f.search({ query: 'Corrected Location' })).items).toMatchObject([replacement]);
  expect(await readPlaceCandidate(pool, candidate, f.read)).toMatchObject({ snapshot: first });
  const { rows } = await pool.query('SELECT previous_version_id FROM geo.gazetteer_version WHERE version_id = $1', [
    revised.versionId,
  ]);
  expect(rows).toEqual([{ previous_version_id: selected.versionId }]);
});

test('merge, split and withdrawal remove current matches and retain retired evidence', async () => {
  const f = fixture();
  const original = f.subject();
  const survivor = f.subject();
  const east = f.subject();
  const west = f.subject();
  const source = snapshot('Q830005', '720', 'Harbor Hall');
  const originalVersion = await f.adopt(await f.propose(original, source));
  const merge = {
    subjectId: original,
    expectedVersionId: originalVersion.versionId,
    transition: { kind: 'merge', successorId: survivor },
  } as const;
  await expect(retirePlace(pool, merge, f.command('geo:manage', original, merge), f.write)).rejects.toBeInstanceOf(
    PLACE_IMPORT_PROPOSED,
    PLACE_SELECTION_CHANGED,
    PlaceConflictError,
  );
  f.subjects.set(original, { type: 'schema:Place', redirect: survivor });
  const mergeCommand = f.command('geo:manage', original, merge);
  const merged = await retirePlace(pool, merge, mergeCommand, f.write);
  expect(await retirePlace(pool, merge, mergeCommand, f.write)).toEqual(merged);
  const survivorVersion = await f.adopt(await f.propose(survivor, source), null, { previousSourceSubjectId: original });
  expect((await f.search({ query: 'Harbor Hall' })).items).toMatchObject([survivorVersion]);
  const split = {
    subjectId: survivor,
    expectedVersionId: survivorVersion.versionId,
    transition: { kind: 'split', successorIds: [east, west] },
  } satisfies Parameters<typeof retirePlace>[1];
  await retirePlace(pool, split, f.command('geo:manage', survivor, split), f.write);
  const splitSource = snapshot('Q830005', '721', 'Harbor Hall East');
  const eastVersion = await f.adopt(await f.propose(east, splitSource), null, { previousSourceSubjectId: survivor });
  const westVersion = await f.adopt(await f.propose(west, snapshot('Q830006', '721', 'Harbor Hall West')));
  const harbor = await f.search({ query: 'Harbor Hall' });
  expect(harbor.status).toBe('ambiguous');
  expect(harbor.items.map(({ subjectId, versionId }) => ({ subjectId, versionId }))).toEqual(
    [eastVersion, westVersion].sort((a, b) => a.subjectId.localeCompare(b.subjectId)),
  );
  const withdrawal = {
    subjectId: east,
    expectedVersionId: eastVersion.versionId,
    transition: { kind: 'withdrawal' },
  } as const;
  await retirePlace(pool, withdrawal, f.command('geo:manage', east, withdrawal), f.write);
  expect((await f.search({ query: 'Harbor Hall East' })).status).toBe('none');
  const { rows } = await pool.query(
    'SELECT subject_id, version_id, transition FROM geo.gazetteer_retirement WHERE subject_id = ANY($1)',
    [[original, survivor, east]],
  );
  expect(rows).toHaveLength(3);
  expect(rows).toContainEqual({
    subject_id: original,
    version_id: originalVersion.versionId,
    transition: merge.transition,
  });
  expect(rows).toContainEqual({
    subject_id: survivor,
    version_id: survivorVersion.versionId,
    transition: split.transition,
  });
  expect(rows).toContainEqual({
    subject_id: east,
    version_id: eastVersion.versionId,
    transition: withdrawal.transition,
  });
});
