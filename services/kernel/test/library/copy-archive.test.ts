import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { isDeepStrictEqual } from 'node:util';
import { compileCatalogue } from '@rezics/definitions/compile';
import {
  LIBRARY_LOCALES,
  fixture,
  libraryLabels,
  libraryProfile,
  unitData,
} from '../../../../packages/definitions/test/support/library-profiles.ts';
import { createLifecycleCommands } from '../../src/access/lifecycle.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import { parseCopyArchive, COPY_ARCHIVE_LIMITS } from '../../src/library/copy-archive-format.ts';
import { createCopyArchive } from '../../src/library/copy-archive.ts';
import { createNativeLibraryWorkClient } from './support/native-library-fixture-binding.ts';
import { purgeOwnedGraphPage } from '../../src/library/erasure-owned-graph.ts';
import { routeOf } from '../../src/route/route.ts';
import { createProfileEntryFixture, entryKey, type NativeProfileFixture } from './support/profile-entry-fixture.ts';
import { testRouteKey } from '../support/test-kernel.ts';

type ArchiveSectionTotal = { rows: number; recordBytes: number; [key: string]: unknown };
type ArchiveTestManifest = {
  format: string;
  version: number;
  exportId: string;
  capturedAt: string;
  expiresAt: string;
  privacy: 'private';
  completeness: 'supported-native-facts';
  sections: string[];
  omissions: Record<string, string>;
  fullExport: false;
  rows: number;
  recordBytes: number;
  coverage?: string;
  sectionTotals?: Record<string, ArchiveSectionTotal>;
  [key: string]: unknown;
};
type ArchiveTestRecord = { section: string; [key: string]: unknown };
type ArchiveTestArtifact = { manifest: ArchiveTestManifest; records: ArchiveTestRecord[] };
type ArchiveInspectionRow = { resolution: string };
type ArchiveOccurrence = { evidence: { subject_id: string; amount: string | null } };
type ArchiveProgressMeasure = { unit: string; amount: string; total: string };
let f: NativeProfileFixture, owner: Awaited<ReturnType<NativeProfileFixture['identity']>>, other: typeof owner;
let artifact: ArchiveTestArtifact;
let subjectId: string;
let sourceSessions: { id: string; unit: string }[] = [];
let currentDigest: string;
let workClient: Awaited<ReturnType<typeof createNativeLibraryWorkClient>> | undefined;
let now = Date.now();
const retainedUploads = new Set<string>();
let terminalOwner = false;
const scopes = [
  'subject:read',
  'subject:create',
  'statement:propose',
  'copy:create',
  'copy:read',
  'copy:list',
  'account:delete',
  'account:read',
  'account:update',
  'library_entry:list',
  'library_entry:read',
  'progress_session:list',
  'progress_session:read',
  'progress_session:create',
  'progress_session:update',
  'collection:read',
];
const path = '/v1/libraryCopyArchives';
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
function refusesArchive(input: Uint8Array, code: 'invalid_request' | 'content_too_large') {
  let failure: unknown;
  try {
    parseCopyArchive(input);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(ProblemError);
  expect(failure).toMatchObject({ code });
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function archiveInspectionRows(value: unknown): ArchiveInspectionRow[] {
  const isInspectionRow = (row: unknown): row is ArchiveInspectionRow =>
    isRecord(row) && typeof row.resolution === 'string';
  if (!Array.isArray(value) || !value.every(isInspectionRow))
    throw new Error('Copy archive inspection rows are invalid');
  return value.filter(isInspectionRow);
}
function archiveOccurrences(value: unknown): ArchiveOccurrence[] {
  const isOccurrence = (row: unknown): row is ArchiveOccurrence =>
    isRecord(row) &&
    isRecord(row.evidence) &&
    typeof row.evidence.subject_id === 'string' &&
    (typeof row.evidence.amount === 'string' || row.evidence.amount === null);
  if (!Array.isArray(value) || !value.every(isOccurrence)) throw new Error('Copy archive occurrences are invalid');
  return value.filter(isOccurrence);
}
function archiveProgressMeasures(value: unknown): ArchiveProgressMeasure[] {
  const isProgressMeasure = (measure: unknown): measure is ArchiveProgressMeasure =>
    isRecord(measure) &&
    typeof measure.unit === 'string' &&
    typeof measure.amount === 'string' &&
    typeof measure.total === 'string';
  if (!Array.isArray(value) || !value.every(isProgressMeasure))
    throw new Error('Copy archive progress measures are invalid');
  return value.filter(isProgressMeasure);
}
function isArchiveTestRecord(value: unknown): value is ArchiveTestRecord {
  return isRecord(value) && typeof value.section === 'string';
}
function isArchiveSectionTotal(value: unknown): value is ArchiveSectionTotal {
  return isRecord(value) && typeof value.rows === 'number' && typeof value.recordBytes === 'number';
}
function isArchiveTestManifest(value: unknown): value is ArchiveTestManifest {
  if (
    !isRecord(value) ||
    typeof value.format !== 'string' ||
    typeof value.version !== 'number' ||
    typeof value.exportId !== 'string' ||
    typeof value.capturedAt !== 'string' ||
    typeof value.expiresAt !== 'string' ||
    value.privacy !== 'private' ||
    value.completeness !== 'supported-native-facts' ||
    !Array.isArray(value.sections) ||
    !value.sections.every((section) => typeof section === 'string') ||
    !isRecord(value.omissions) ||
    !Object.values(value.omissions).every((omission) => typeof omission === 'string') ||
    value.fullExport !== false ||
    typeof value.rows !== 'number' ||
    typeof value.recordBytes !== 'number'
  )
    return false;
  if (Object.hasOwn(value, 'coverage') && typeof value.coverage !== 'string') return false;
  if (
    Object.hasOwn(value, 'sectionTotals') &&
    (!isRecord(value.sectionTotals) || !Object.values(value.sectionTotals).every(isArchiveSectionTotal))
  )
    return false;
  return true;
}
function archiveExportPage(value: unknown): {
  manifest: ArchiveTestManifest | null;
  records: ArchiveTestRecord[];
  next: string | null;
} {
  if (!isRecord(value)) throw new Error('Library export page has an invalid record shape');
  const records = value.records;
  if (!Array.isArray(records) || !records.every(isArchiveTestRecord))
    throw new Error('Library export page has an invalid record shape');
  const manifest = value.manifest;
  if (manifest !== null && !isArchiveTestManifest(manifest))
    throw new Error('Library export page has an invalid manifest shape');
  const next = value.next;
  if (next !== null && typeof next !== 'string') throw new Error('Library export page has an invalid cursor');
  return {
    manifest,
    records: records.filter(isArchiveTestRecord),
    next,
  };
}
function archiveSectionTotal(manifest: ArchiveTestManifest, section: string): ArchiveSectionTotal {
  const total = manifest.sectionTotals?.[section];
  if (!total) throw new Error(`Library export is missing ${section} totals`);
  return total;
}
const additionalUnits = ['volume', 'page', 'minute', 'episode', 'percent', 'plot-key.v2', 'edition.v1'];
let archivedUnits: { sessionId: string; memberId: string; detachedId: string };
const statement = (property: string, content: string) => ({
  property: { id: property },
  value: { type: 'value', content },
});
function archiveRelease(statuses: string[], legacyUnit = false, changedProfile = false) {
  const profile = libraryProfile('fixture.archive', changedProfile ? 'volume' : 'chapter');
  profile.progress.allowed[0]!.units.push(
    ...additionalUnits
      .filter((unit) => unit !== profile.progress.allowed[0]!.units[0]!.id)
      .map((unit) => unitData(unit)),
  );
  profile.progress.allowed.push({ mode: 'completed_units', units: [unitData('episode', 'completed_units')] });
  if (legacyUnit) profile.progress.allowed[0]!.units.push(unitData('old.chapter.v1'));
  profile.copies.kinds = [
    { id: 'physical', statuses: statuses.map((id) => ({ id })) },
    { id: 'digital', statuses: [{ id: 'licensed' }] },
  ];
  const sources = fixture(profile);
  const schema = JSON.parse(sources.schemas['fixture.yaml']!);
  schema.prefixes.schema = 'http://schema.org/';
  schema.classes.Child.slots = ['isPartOf'];
  schema.classes.Episode = { class_uri: 'schema:Episode', slots: ['isPartOf'] };
  schema.slots = {
    isPartOf: {
      slot_uri: 'schema:isPartOf',
      range: 'Child',
      annotations: { datatype: 'wikibase-item', relation_group: 'membership', inverse: 'none' },
    },
  };
  sources.schemas['fixture.yaml'] = JSON.stringify(schema);
  for (const [key, source] of Object.entries(sources.presentation)) {
    const labels = JSON.parse(source);
    const locale = LIBRARY_LOCALES.find((candidate) => key === `fixture/${candidate}`);
    if (!locale) throw new Error(`Unsupported fixture presentation locale: ${key}`);
    labels.types['schema:Episode'] = 'episode';
    labels.properties = { ...(labels.properties ?? {}), 'schema:isPartOf': 'part of' };
    labels.libraryProfiles[profile.id] = libraryLabels(profile, locale);
    sources.presentation[key] = JSON.stringify(labels);
  }
  return compileCatalogue(sources);
}
async function json(response: Response, status = 200) {
  if (response.status !== status) throw new Error(`${response.status}: ${await response.text()}`);
  expect(response.headers.get('cache-control')).toContain('no-store');
  return response.json();
}
async function send(method: string, suffix = '', body?: unknown, key?: string) {
  const response = await f.send(owner.bearer, method, path + suffix, body, key);
  if (method === 'POST' && suffix === '' && response.ok) {
    const uploaded = await response.clone().json();
    retainedUploads.add(uploaded.uploadId);
  }
  return response;
}
afterEach(async () => {
  if (!terminalOwner)
    for (const id of retainedUploads) {
      const response = await f.send(owner.bearer, 'POST', `${path}/${id}/trash`);
      if (response.status !== 404) expect(await json(response)).toMatchObject({ trashed: true });
    }
  retainedUploads.clear();
});
beforeAll(async () => {
  f = await createProfileEntryFixture({ openLibraryPortability: true, clock: () => new Date(now) });
  owner = await f.identity(scopes);
  other = await f.identity(scopes);
  await f.grantLibraryGate(owner.actor.accountId);
  await f.activate(await f.publish(await archiveRelease(['owned', 'lent'], true)));
  for (const group of ['personal_library', 'reading_progress', 'collections'])
    expect((await f.send('steward', 'POST', `/v1/platform/exposure/${group}:open`)).status).toBe(200);
  subjectId = await f.createSubject('game');
  // Distinct native commands create legitimate identical-text siblings; no row-list fixture format.
  for (let i = 0; i < 12; i++)
    expect(
      (
        await f.send(owner.bearer, 'POST', '/v1/copies', {
          subjectId,
          kind: 'physical',
          status: 'owned',
          note: '📚'.repeat(1000),
          source: 'gift',
          ...(i < 2 && { purchase: i === 0 ? 'purchased' : 'other' }),
          acquiredOn: i === 0 ? '2020-02-29' : null,
          disposedOn: null,
        })
      ).status,
    ).toBe(201);
  const createSession = async (unit: string) => {
    const additionalMeasures =
      unit === 'old.chapter.v1' ? [] : additionalUnits.map((measureUnit) => ({ unit: measureUnit, total: '5.000001' }));
    const started = await json(
      await f.send(
        owner.bearer,
        'POST',
        '/v1/progressSessions',
        {
          subjectId,
          mode: 'scalar_amount',
          unit,
          total: '999999999999.999999',
          ...(additionalMeasures.length ? { additionalMeasures } : {}),
        },
        entryKey(),
      ),
      201,
    );
    const session = started.progressSession;
    await json(
      await f.send(owner.bearer, 'POST', `/v1/progressSessions/${session.id}:record`, {
        revision: 1,
        amount: '0',
      }),
    );
    let revision = 2;
    for (const measure of additionalMeasures) {
      await json(
        await f.send(owner.bearer, 'POST', `/v1/progressSessions/${session.id}:record`, {
          revision,
          measureId: measure.unit,
          amount: '4.125000',
        }),
      );
      revision++;
    }
    await json(
      await f.send(owner.bearer, 'POST', `/v1/progressSessions/${session.id}:complete`, {
        revision,
      }),
    );
    return { id: session.id, unit };
  };
  sourceSessions = [
    await createSession('chapter'),
    await createSession('chapter'),
    await createSession('old.chapter.v1'),
  ];
  const createEpisode = async (label: string) => {
    const response = await f.send(owner.bearer, 'POST', '/v1/subjects', {
      type: 'schema:Episode',
      labels: { en: label },
      statements: { 'schema:isPartOf': [statement('schema:isPartOf', subjectId)] },
    });
    if (response.status !== 201) throw new Error(`${response.status}: ${await response.text()}`);
    const body: unknown = await response.json();
    if (
      !isRecord(body) ||
      !isRecord(body.subject) ||
      typeof body.subject.id !== 'string' ||
      !isRecord(body.subject.statements) ||
      !Array.isArray(body.subject.statements['schema:isPartOf'])
    )
      throw new Error('Episode response is missing its subject');
    const relation = body.subject.statements['schema:isPartOf'][0];
    if (!isRecord(relation) || typeof relation.id !== 'string')
      throw new Error('Episode response is missing its membership statement');
    await f.awaitCurrentIdentity(body.subject.id);
    return { id: body.subject.id, relationId: relation.id };
  };
  const member = await createEpisode('Archive member'),
    detached = await createEpisode('Archive detached member');
  const unitStart = await json(
    await f.send(owner.bearer, 'POST', '/v1/progressSessions', {
      subjectId,
      mode: 'completed_units',
      unit: 'episode',
    }),
    201,
  );
  const unitSession = unitStart.progressSession;
  await json(
    await f.send(owner.bearer, 'POST', `/v1/progressSessions/${unitSession.id}:recordEpisodes`, {
      revision: 1,
      add: [member.id, detached.id],
    }),
  );
  await json(await f.send(owner.bearer, 'POST', `/v1/progressSessions/${unitSession.id}:complete`, { revision: 2 }));
  const relation = detached.relationId;
  const hidden = await f.send('steward', 'POST', `/v1/subjects/${detached.id}/candidates/${relation}:hide`, {
    reason: 'Archive fixture removes current membership',
  });
  expect(hidden.status).toBe(200);
  archivedUnits = { sessionId: unitSession.id, memberId: member.id, detachedId: detached.id };
  await json(
    await f.send(owner.bearer, 'PATCH', `/v1/progressSessions/${sourceSessions[0]!.id}/journal`, {
      revision: 0,
      startDate: { year: 1999 },
      reflection: 'unsupported private reflection',
    }),
  );
  currentDigest = await f.publish(await archiveRelease(['lent']));
  await f.activate(currentDigest); // Current profile drops the old progress vocabulary.
  const status = await json(await f.send(owner.bearer, 'POST', '/v1/libraryExports'));
  const records: ArchiveTestRecord[] = [];
  let cursor = status.first,
    manifest: ArchiveTestManifest | null = null;
  for (let n = 0; cursor && n < 100; n++) {
    const page = archiveExportPage(
      await json(
        await f.send(
          owner.bearer,
          'GET',
          `/v1/libraryExports/${status.exportId}/pages?cursor=${encodeURIComponent(cursor)}`,
        ),
      ),
    );
    records.push(...page.records);
    cursor = page.next;
    manifest = page.manifest;
  }
  expect(cursor).toBeNull();
  if (!manifest) throw new Error('Completed library export is missing its final manifest');
  artifact = { manifest, records };
}, 120000);
afterAll(async () => {
  await workClient?.close();
  await f?.close();
});

test('actual installed export retains independent holdings, all pins and exact dates without implying restoration', async () => {
  const parsed = parseCopyArchive(bytes(artifact));
  expect(parsed.holdings).toHaveLength(12);
  expect(new Set(parsed.holdings.map((r) => r.evidence.copy_id)).size).toBe(12);
  expect(new Set(parsed.holdings.map((r) => r.evidence.subject_id)).size).toBe(1);
  expect(parsed.holdings.every((r) => r.evidence.status === 'owned' && r.evidence.note === '📚'.repeat(1000))).toBe(
    true,
  );
  expect(
    parsed.holdings.every(
      (r) => r.evidence.kind_profile_pin && r.evidence.status_profile_pin && r.evidence.library_profile_pin,
    ),
  ).toBe(true);
  const holdings = parsed.holdings.map(({ evidence }) => evidence);
  expect(holdings.find((copy) => copy.acquired_on === '2020-02-29')?.purchase).toBe('purchased');
  expect(holdings.some((copy) => copy.acquired_on === null && copy.purchase === 'other')).toBe(true);
  expect(holdings.filter((copy) => copy.purchase === null)).toHaveLength(10);
  expect(parsed.progress).toHaveLength(6);
  expect(parsed.progress.filter((r) => r.evidence.section === 'sessions')).toHaveLength(4);
  expect(parsed.progress.every((r) => r.evidence.section !== 'sessions' || r.evidence.subject_id === subjectId)).toBe(
    true,
  );
  const primary = parsed.progress.find(
    (row) => row.evidence.section === 'sessions' && row.sourceSessionId === sourceSessions[0]!.id,
  );
  expect(primary).toMatchObject({ evidence: { amount: '0', total: '999999999999.999999' } });
  if (!primary || primary.evidence.section !== 'sessions') throw new Error('Missing exported primary measure');
  expect(primary.evidence.additional_measures).toHaveLength(7);
  expect(new Set(primary.evidence.additional_measures?.map((measure) => measure.unit))).toEqual(
    new Set(additionalUnits),
  );
  expect(primary.evidence.additional_measures?.every((measure) => measure.amount === '4.125000')).toBe(true);
  const units = parsed.progress.filter((row) => row.evidence.section === 'units');
  expect(units.every((row) => row.evidence.section === 'units' && row.evidence.unit_kind === 'episode')).toBe(true);
  expect(
    parsed.progress.find(
      (row) => row.sourceSessionId === archivedUnits.sessionId && row.evidence.section === 'sessions',
    ),
  ).toMatchObject({ evidence: { completed_unit_count: 0, episode_completed_count: 2 } });
  expect(units.map((row) => row.evidence.section === 'units' && row.evidence.unit_id).sort()).toEqual(
    [archivedUnits.detachedId, archivedUnits.memberId].sort(),
  );
  expect(
    parsed.progress.find((r) => r.evidence.section === 'sessions' && r.sourceSessionId === sourceSessions[2]!.id),
  ).toMatchObject({ evidence: { unit: 'old.chapter.v1' } });
  expect(parsed.coverage.find((c) => c.section === 'entries')).toEqual({
    section: 'entries',
    records: 0,
    recordBytes: 0,
    support: 'unsupported',
  });
});

test('installed final manifest, counts, envelopes and admission bounds are mandatory', () => {
  const holding = (a: ArchiveTestArtifact) => {
    const row = a.records.find((record) => record.section === 'holdings');
    if (!row) throw new Error('Missing exported holding');
    return row;
  };
  const reject = (change: (a: ArchiveTestArtifact) => void, recount = false) => {
    const a = structuredClone(artifact);
    change(a);
    if (recount) {
      a.manifest.rows = a.records.length;
      a.manifest.recordBytes = a.records.reduce((n, r) => n + bytes(r).length, 0);
      a.manifest.sectionTotals = Object.fromEntries(
        a.manifest.sections.map((section) => {
          const rows = a.records.filter((row) => row.section === section);
          return [section, { rows: rows.length, recordBytes: rows.reduce((n, row) => n + bytes(row).length, 0) }];
        }),
      );
    }
    refusesArchive(bytes(a), 'invalid_request');
  };
  reject((a) => {
    a.manifest.version = 4;
  });
  refusesArchive(bytes({ manifest: null, records: artifact.records }), 'invalid_request');
  reject((a) => {
    a.manifest.rows++;
  });
  reject((a) => {
    a.manifest.recordBytes++;
  });
  reject((a) => {
    a.manifest.sections = a.manifest.sections.filter((section) => section !== 'holdings');
  });
  reject((a) => {
    holding(a).acquired_on = '2020-02';
  }, true);
  reject((a) => {
    holding(a).acquired_on = '2021-02-29';
  }, true);
  reject((a) => {
    delete holding(a).disposed_on;
  }, true);
  reject((a) => {
    holding(a).purchase = 'owned';
  }, true);
  reject((a) => {
    delete holding(a).purchase;
  }, true);
  reject((a) => {
    holding(a).note = 'x'.repeat(1001);
  }, true);
  reject((a) => {
    const session = a.records.find((record) => record.section === 'sessions');
    if (!session) throw new Error('Missing exported progress session');
    session.amount = '1.0000000';
  }, true);
  reject((a) => {
    a.records.push(a.records[0]!);
  }, true);
  refusesArchive(new Uint8Array(COPY_ARCHIVE_LIMITS.bytes + 1), 'content_too_large');
  refusesArchive(new TextEncoder().encode('{"manifest":1,"manifest":2,"records":[]}'), 'invalid_request');
  refusesArchive(new TextEncoder().encode('['.repeat(17) + ']'.repeat(17)), 'invalid_request');
});

function artifactWithUnsupportedEvidence() {
  const a = structuredClone(artifact);
  a.records.push({
    section: 'bangumiEvidence',
    upload_id: a.manifest.exportId,
    ordinal: 0,
    evidence: { private_note: 'unsupported provider evidence' },
  });
  a.records.push({
    section: 'vndbEvidence',
    upload_id: a.manifest.exportId,
    ordinal: 0,
    evidence: { score: '0', progress: 'unknown' },
  });
  a.records.sort((aRow, bRow) => a.manifest.sections.indexOf(aRow.section) - a.manifest.sections.indexOf(bRow.section));
  a.manifest.sectionTotals = Object.fromEntries(
    a.manifest.sections.map((section) => {
      const rows = a.records.filter((row) => row.section === section);
      return [section, { rows: rows.length, recordBytes: rows.reduce((n, row) => n + bytes(row).length, 0) }];
    }),
  );
  a.manifest.rows = a.records.length;
  a.manifest.recordBytes = a.records.reduce((n, row) => n + bytes(row).length, 0);
  return a;
}

test('canonical export preserves exact accounting and unsupported facts stay unretained', () => {
  expect(artifact.manifest.version).toBe(1); // Actual installed producer, not a synthetic upload format.
  {
    const a = artifactWithUnsupportedEvidence();
    const parsed = parseCopyArchive(bytes(a));
    expect(parsed.coverage.reduce((n, section) => n + section.recordBytes, 0)).toBe(a.manifest.recordBytes);
    expect(parsed.holdings).toHaveLength(12);
    expect(parsed.progress).toHaveLength(6);
    if (parsed.manifest === null) throw new Error('A complete archive parse is missing its manifest');
    expect(isDeepStrictEqual(parsed.manifest, a.manifest)).toBe(true);
    const firstHolding = parsed.holdings[0];
    const capturedHolding = a.records.find((row) => row.section === 'holdings');
    if (!firstHolding || !capturedHolding) throw new Error('The expected holding record is missing');
    expect(isDeepStrictEqual(firstHolding.evidence, capturedHolding)).toBe(true);
    {
      expect(parsed.coverage.find((row) => row.section === 'journals')).toMatchObject({
        records: 1,
        support: 'unsupported',
      });
      expect(parsed.coverage.find((row) => row.section === 'annotations')).toMatchObject({
        records: 0,
        support: 'unsupported',
      });
      const mutations: ((manifest: ArchiveTestManifest) => void)[] = [
        (manifest) => {
          archiveSectionTotal(manifest, 'journals').recordBytes++;
        },
        (manifest) => {
          if (!manifest.sectionTotals) throw new Error('Versioned manifest has no section totals');
          delete manifest.sectionTotals.annotations;
        },
        (manifest) => {
          archiveSectionTotal(manifest, 'journals').extra = 1;
        },
        (manifest) => {
          manifest.coverage = 'unsupported-coverage';
        },
        (manifest) => {
          manifest.sections.reverse();
        },
      ];
      for (const mutate of mutations) {
        const malformed = structuredClone(a);
        mutate(malformed.manifest);
        refusesArchive(bytes(malformed), 'invalid_request');
      }
      const journal = a.records.find((row) => row.section === 'journals');
      if (!journal || !isRecord(journal.journal)) throw new Error('Missing exported journal record');
      const before = bytes(journal).length;
      journal.journal.extra = true;
      const delta = bytes(journal).length - before;
      a.manifest.recordBytes += delta;
      archiveSectionTotal(a.manifest, 'journals').recordBytes += delta;
      refusesArchive(bytes(a), 'invalid_request');
    }
  }
});

test('private paged inspection, original upload replay, cancellation, expiry and removal', async () => {
  expect((await f.send('anonymous', 'POST', path, artifact)).status).toBe(401);
  const key = entryKey(),
    uploaded = await json(await send('POST', '', artifact, key));
  expect(await json(await send('POST', '', artifact, key))).toEqual(uploaded);
  expect((await send('POST', '', artifact)).status).toBe(409);
  const suffix = `/${uploaded.uploadId}`;
  const denied = await f.send(other.bearer, 'GET', path + suffix);
  expect(denied.status).toBe(404);
  expect(await denied.text()).not.toContain('gift');
  const first = await json(await send('GET', suffix));
  expect(first).toMatchObject({ holdings: 12, fullRestoration: false, effectsSupported: false, state: 'inspecting' });
  const firstRows = archiveInspectionRows(first.rows);
  expect(firstRows).toHaveLength(10);
  expect(firstRows.every((row) => row.resolution === 'unresolved')).toBe(true);
  const last = await json(await send('GET', `${suffix}?after=${first.next}`));
  expect(last.rows).toHaveLength(2);
  expect([...firstRows, ...archiveInspectionRows(last.rows)]).toMatchObject(
    artifact.records
      .filter((row) => row.section === 'holdings')
      .map(({ copy_id, purchase }) => ({ evidence: { copy_id, purchase } })),
  );
  expect(last.next).toBeNull();
  expect(await json(await send('POST', suffix + ':cancel'))).toMatchObject({ cancelled: true });
  expect(await json(await send('GET', suffix))).toMatchObject({ state: 'cancelled', holdings: 12 });
  now += 8 * 86_400_000;
  expect((await send('GET', suffix)).status).toBe(404);
  // An expired upload releases its slot on the next upload, even after the old tab was closed.
  const current = await json(await send('POST', '', artifact, entryKey()));
  expect((await send('POST', suffix + '/trash')).status).toBe(404);
  expect((await send('POST', '', artifact, key)).status).toBe(404); // Receipt never reopens a withdrawn upload.
  const trash = '/v1/accounts/' + owner.actor.accountId + '/trash';
  const list = await json(await f.send(owner.bearer, 'GET', trash));
  const original = list.items.find((row: { kind: string }) => row.kind === 'copy_archive');
  expect(Date.parse(original.deletedAt)).toBe(Date.parse(uploaded.expiresAt));
  expect(Date.parse(original.restoreUntil)).toBe(Date.parse(uploaded.expiresAt) + 30 * 86400000);
  const ticket = original.ticket;
  expect((await f.send(owner.bearer, 'POST', trash + '/' + ticket + '/restore', undefined, entryKey())).status).toBe(
    409,
  );
  await json(await send('POST', '/' + current.uploadId + '/trash'));
  await json(await f.send(owner.bearer, 'POST', trash + '/' + ticket + '/restore', undefined, entryKey()));
  expect(await json(await send('GET', suffix))).toMatchObject({ state: 'cancelled', holdings: 12 });
  now = Date.now();
}, 120000);

test('recovery selects one equal-measure occurrence, reviews current meanings and reopens exact native facts', async () => {
  const uploaded = await json(await send('POST', '', artifact, entryKey()));
  expect(uploaded.progressRecords).toBe(6);
  const suffix = `/${uploaded.uploadId}`;
  const page = await json(await send('GET', `${suffix}/progress`));
  const occurrences = archiveOccurrences(page.occurrences);
  expect(occurrences).toHaveLength(4);
  expect(new Set(occurrences.map((row) => row.evidence.subject_id)).size).toBe(1);
  expect(occurrences.filter((row) => row.evidence.amount === '0')).toHaveLength(3);
  const source = sourceSessions[0]!;
  now += 60_000;
  const reviewBody = {
    sessionId: source.id,
    subjectId,
    mode: 'scalar_amount',
    unit: 'chapter',
    additionalMeasures: additionalUnits.map((unit) => ({ sourceUnit: unit, unit })),
    unitIds: [],
  };
  const review = await json(await send('POST', `${suffix}/progressReviews`, reviewBody, entryKey()));
  expect(review).toMatchObject({ applicable: true, recovery: 'complete', historical: { sourceRevision: 10 } });
  expect(review.unsupportedHistoricalDates).toEqual(['started_at', 'completed_at', 'last_changed_at']);
  const oldVocabularyReview = await json(
    await send(
      'POST',
      `${suffix}/progressReviews`,
      { ...reviewBody, sessionId: sourceSessions[2]!.id, additionalMeasures: [] },
      entryKey(),
    ),
  );
  expect(oldVocabularyReview).toMatchObject({
    applicable: true,
    historical: { unit: 'old.chapter.v1' },
    current: { unit: 'chapter' },
  });
  const applyKey = entryKey();
  const applied = await json(
    await send('POST', `${suffix}/progressReviews/${review.reviewId}:apply`, undefined, applyKey),
  );
  expect(applied).toMatchObject({ state: 'applied', acceptedSteps: 10, totalSteps: 10 });
  expect(
    await json(await send('POST', `${suffix}/progressReviews/${review.reviewId}:apply`, undefined, applyKey)),
  ).toEqual(applied);
  const result = await json(await send('GET', `${suffix}/progressReviews/${review.reviewId}`));
  expect(result.application).toMatchObject({ state: 'applied', sessionId: applied.sessionId, acceptedSteps: 10 });
  expect(result.progressSession).toMatchObject({
    id: applied.sessionId,
    subjectId,
    state: 'completed',
    amount: '0',
    total: '999999999999.999999',
  });
  const measures = archiveProgressMeasures(result.progressSession.measures);
  expect(measures).toHaveLength(8);
  expect(measures.find((measure) => measure.unit === 'chapter')).toMatchObject({
    amount: '0',
    total: '999999999999.999999',
  });
  expect(new Set(measures.map((measure) => measure.unit))).toEqual(new Set(['chapter', ...additionalUnits]));
  expect(
    measures
      .filter((measure) => additionalUnits.includes(measure.unit))
      .every((measure) => measure.amount === '4.125000' && measure.total === '5.000001'),
  ).toBe(true);
  expect(applied.sessionId).not.toBe(source.id);
  expect(new Date(result.progressSession.startedAt).getTime()).toBeGreaterThanOrEqual(now);
  const changed = await json(
    await send(
      'POST',
      `${suffix}/progressReviews`,
      { ...reviewBody, unit: 'volume', additionalMeasures: [{ sourceUnit: 'volume', unit: 'chapter' }] },
      entryKey(),
    ),
  );
  expect(changed.reviewId).not.toBe(review.reviewId);
  expect((await send('POST', `${suffix}/progressReviews/${changed.reviewId}:apply`, undefined, applyKey)).status).toBe(
    422,
  );

  expect(
    (
      await f.send(
        other.bearer,
        'POST',
        `${path}/${uploaded.uploadId}/progressReviews/${review.reviewId}:apply`,
        undefined,
        entryKey(),
      )
    ).status,
  ).toBe(404);

  const unitReview = await json(
    await send(
      'POST',
      `${suffix}/progressReviews`,
      {
        sessionId: archivedUnits.sessionId,
        subjectId,
        mode: 'completed_units',
        unit: 'episode',
        additionalMeasures: [],
        unitIds: [archivedUnits.memberId, archivedUnits.detachedId],
      },
      entryKey(),
    ),
  );
  expect(unitReview).toMatchObject({
    applicable: true,
    recovery: 'partial',
    completedUnits: [
      { unitId: archivedUnits.memberId, admission: 'member' },
      { unitId: archivedUnits.detachedId, admission: 'detached' },
    ],
  });
  const unitApply = await json(
    await send('POST', `${suffix}/progressReviews/${unitReview.reviewId}:apply`, undefined, entryKey()),
  );
  const unitResult = await json(await send('GET', `${suffix}/progressReviews/${unitReview.reviewId}`));
  expect(unitResult.progressSession).toMatchObject({
    id: unitApply.sessionId,
    state: 'completed',
    completedUnitCount: 0,
  });
  expect(
    unitResult.completedEpisodes.episodes.filter((episode: { completed: boolean | null }) => episode.completed),
  ).toHaveLength(1);
  const reopenedUnits = await json(
    await f.send(
      owner.bearer,
      'GET',
      `/v1/progressSessions/${unitApply.sessionId}/episodes?ids=${archivedUnits.memberId},${archivedUnits.detachedId}`,
    ),
  );
  expect(reopenedUnits.episodes).toMatchObject([
    { episodeSubjectId: archivedUnits.memberId, completed: true, membership: 'member' },
    { episodeSubjectId: archivedUnits.detachedId, completed: false, membership: 'detached' },
  ]);

  const staleReview = await json(await send('POST', `${suffix}/progressReviews`, reviewBody, entryKey()));
  await f.activate(await f.publish(await archiveRelease(['lent'], false, true)));
  const stale = await json(
    await send('POST', `${suffix}/progressReviews/${staleReview.reviewId}:apply`, undefined, entryKey()),
  );
  expect(stale).toMatchObject({ state: 'stale', acceptedSteps: 0, sessionId: null });
  await f.activate(currentDigest);

  const partialReview = await json(
    await send(
      'POST',
      `${suffix}/progressReviews`,
      { ...reviewBody, sessionId: sourceSessions[2]!.id, additionalMeasures: [] },
      entryKey(),
    ),
  );
  workClient ??= await createNativeLibraryWorkClient(f.pool);
  const service = createCopyArchive({
      pool: f.pool,
      access: f.access,
      workClient,
      tokens: f.tokens,
      routeKey: testRouteKey(),
      clock: () => new Date(now),
    }),
    partialKey = entryKey(),
    abort = new AbortController();
  const acknowledgementLost = new Error('Native command acknowledgement lost');
  await expect(
    service.applyProgress(owner.actor, uploaded.uploadId, partialReview.reviewId, partialKey, abort.signal, () =>
      abort.abort(acknowledgementLost),
    ),
  ).rejects.toBe(acknowledgementLost);
  await service.cancel(owner.actor, uploaded.uploadId);
  const partial = await service.applyProgress(owner.actor, uploaded.uploadId, partialReview.reviewId, partialKey);
  expect(partial).toMatchObject({ state: 'partial', acceptedSteps: 1, totalSteps: 3 });
  expect(partial.sessionId).not.toBeNull();
  const partialResult = await json(await send('GET', `${suffix}/progressReviews/${partialReview.reviewId}`));
  expect(partialResult.progressSession).toMatchObject({ id: partial.sessionId, state: 'active' });
  const disclosureAbort = new AbortController();
  const disclosureInterrupted = new Error('Native result disclosure interrupted');
  const throwIfNotAborted = disclosureAbort.signal.throwIfAborted.bind(disclosureAbort.signal);
  let disclosureGates = 0;
  disclosureAbort.signal.throwIfAborted = () => {
    if (++disclosureGates === 4) disclosureAbort.abort(disclosureInterrupted);
    throwIfNotAborted();
  };
  await expect(
    service.progressResult(owner.actor, uploaded.uploadId, unitReview.reviewId, disclosureAbort.signal),
  ).rejects.toBe(disclosureInterrupted);
  expect(await json(await send('POST', suffix + '/trash'))).toMatchObject({ trashed: true });
}, 120000);

test('checkpoint replay preserves the original create and revision-sensitive measure commands', async () => {
  const service = createCopyArchive({
    pool: f.pool,
    access: f.access,
    workClient: (workClient ??= await createNativeLibraryWorkClient(f.pool)),
    tokens: f.tokens,
    routeKey: testRouteKey(),
    clock: () => new Date(now),
  });
  const sessionCount = async () =>
    (
      await f.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM library.progress_session WHERE route=$1 AND account_id=$2 AND subject_id=$3',
        [routeOf(owner.actor.accountId), owner.actor.accountId, subjectId],
      )
    ).rows[0]!.count;
  const createUpload = await json(await send('POST', '', artifact, entryKey()));
  const createReview = await json(
    await send(
      'POST',
      `/${createUpload.uploadId}/progressReviews`,
      {
        sessionId: sourceSessions[2]!.id,
        subjectId,
        mode: 'scalar_amount',
        unit: 'chapter',
        additionalMeasures: [],
        unitIds: [],
      },
      entryKey(),
    ),
  );
  const createKey = entryKey(),
    beforeCreate = await sessionCount(),
    createAbort = new AbortController();
  const createAcknowledgementLost = new Error('Native create acknowledgement lost');
  await expect(
    service.applyProgress(
      owner.actor,
      createUpload.uploadId,
      createReview.reviewId,
      createKey,
      createAbort.signal,
      () => createAbort.abort(createAcknowledgementLost),
    ),
  ).rejects.toBe(createAcknowledgementLost);
  const createPending = await json(
    await send('GET', `/${createUpload.uploadId}/progressReviews/${createReview.reviewId}`),
  );
  expect(createPending).toMatchObject({
    application: { state: 'recoverable', sessionId: null, acceptedSteps: 0 },
    progressSession: null,
  });
  expect(await sessionCount()).toBe(beforeCreate + 1);
  const created = await service.applyProgress(owner.actor, createUpload.uploadId, createReview.reviewId, createKey);
  expect(created).toMatchObject({ state: 'applied', acceptedSteps: 3, totalSteps: 3 });
  expect(await sessionCount()).toBe(beforeCreate + 1);
  expect(await service.applyProgress(owner.actor, createUpload.uploadId, createReview.reviewId, createKey)).toEqual(
    created,
  );
  expect(await json(await send('POST', `/${createUpload.uploadId}/trash`))).toMatchObject({ trashed: true });

  const measureUpload = await json(await send('POST', '', artifact, entryKey()));
  const measureReview = await json(
    await send(
      'POST',
      `/${measureUpload.uploadId}/progressReviews`,
      {
        sessionId: sourceSessions[0]!.id,
        subjectId,
        mode: 'scalar_amount',
        unit: 'chapter',
        additionalMeasures: additionalUnits.map((unit) => ({ sourceUnit: unit, unit })),
        unitIds: [],
      },
      entryKey(),
    ),
  );
  const measureKey = entryKey(),
    beforeMeasure = await sessionCount(),
    measureAbort = new AbortController();
  const measureAcknowledgementLost = new Error('Native measure acknowledgement lost');
  let commands = 0;
  await expect(
    service.applyProgress(
      owner.actor,
      measureUpload.uploadId,
      measureReview.reviewId,
      measureKey,
      measureAbort.signal,
      () => {
        if (++commands === 2) measureAbort.abort(measureAcknowledgementLost);
      },
    ),
  ).rejects.toBe(measureAcknowledgementLost);
  const measurePending = await json(
    await send('GET', `/${measureUpload.uploadId}/progressReviews/${measureReview.reviewId}`),
  );
  expect(measurePending).toMatchObject({
    application: { state: 'recoverable', acceptedSteps: 1, error: null },
    progressSession: null,
    completedEpisodes: null,
  });
  const measured = await service.applyProgress(owner.actor, measureUpload.uploadId, measureReview.reviewId, measureKey);
  expect(measured).toMatchObject({ state: 'applied', acceptedSteps: 10, totalSteps: 10 });
  expect(await service.applyProgress(owner.actor, measureUpload.uploadId, measureReview.reviewId, measureKey)).toEqual(
    measured,
  );
  expect(await sessionCount()).toBe(beforeMeasure + 1);
  const native = await f.pool.query<{ revision: number }>(
    'SELECT revision FROM library.progress_session WHERE route=$1 AND account_id=$2 AND session_id=$3',
    [routeOf(owner.actor.accountId), owner.actor.accountId, measured.sessionId],
  );
  expect(native.rows[0]?.revision).toBe(10);
  const result = await json(await send('GET', `/${measureUpload.uploadId}/progressReviews/${measureReview.reviewId}`));
  expect(result.progressSession).toMatchObject({ id: measured.sessionId, state: 'completed' });
  expect(result.progressSession.measures).toHaveLength(8);
  expect(await json(await send('POST', `/${measureUpload.uploadId}/trash`))).toMatchObject({ trashed: true });
}, 120000);

test('canonical archives use the existing native upload/review/apply/result journey', async () => {
  {
    const a = artifactWithUnsupportedEvidence();
    a.manifest.capturedAt = '2000-01-01T00:00:00.000001Z';
    a.manifest.expiresAt = '2000-01-01T00:15:00.000001Z'; // A completed local file outlives capture delivery.
    const uploaded = await json(await send('POST', '', a, entryKey()));
    const suffix = `/${uploaded.uploadId}`;
    const page = await json(await send('GET', suffix));
    expect(page).toMatchObject({ effectsSupported: false, fullRestoration: false, manifest: { version: 1 } });
    const review = await json(
      await send(
        'POST',
        `${suffix}/progressReviews`,
        {
          sessionId: sourceSessions[0]!.id,
          subjectId,
          mode: 'scalar_amount',
          unit: 'chapter',
          additionalMeasures: [],
          unitIds: [],
        },
        entryKey(),
      ),
    );
    const applied = await json(
      await send('POST', `${suffix}/progressReviews/${review.reviewId}:apply`, undefined, entryKey()),
    );
    expect(applied).toMatchObject({ state: 'applied', acceptedSteps: 3 });
    expect(applied.sessionId).not.toBe(sourceSessions[0]!.id);
    const result = await json(await send('GET', `${suffix}/progressReviews/${review.reviewId}`));
    expect(result.progressSession).toMatchObject({
      id: applied.sessionId,
      amount: '0',
      total: '999999999999.999999',
      state: 'completed',
    });
    const journal = await json(await f.send(owner.bearer, 'GET', `/v1/progressSessions/${applied.sessionId}/journal`));
    expect(journal.journal).toMatchObject({ revision: 0, startDate: null, finishDate: null, reflection: null });
    const retained = await f.pool.query(
      'SELECT DISTINCT section FROM library.copy_archive_row WHERE route=$1 AND account_id=$2',
      [routeOf(owner.actor.accountId), owner.actor.accountId],
    );
    expect(retained.rows.map((row) => row.section).sort()).toEqual(['holdings', 'sessions', 'units']);
    expect(await json(await send('POST', suffix + '/trash'))).toMatchObject({ trashed: true });
  }
}, 120000);

test('terminal account fencing denies inspection and bounded owner erasure removes retained command operands', async () => {
  const uploaded = await json(await send('POST', '', artifact));
  const review = await json(
    await send(
      'POST',
      `/${uploaded.uploadId}/progressReviews`,
      {
        sessionId: sourceSessions[2]!.id,
        subjectId,
        mode: 'scalar_amount',
        unit: 'chapter',
        additionalMeasures: [],
        unitIds: [],
      },
      entryKey(),
    ),
  );
  const service = createCopyArchive({
    pool: f.pool,
    access: f.access,
    workClient: (workClient ??= await createNativeLibraryWorkClient(f.pool)),
    tokens: f.tokens,
    routeKey: testRouteKey(),
    clock: () => new Date(now),
  });
  const abort = new AbortController();
  const acknowledgementLost = new Error('Native command acknowledgement lost');
  await expect(
    service.applyProgress(owner.actor, uploaded.uploadId, review.reviewId, entryKey(), abort.signal, () =>
      abort.abort(acknowledgementLost),
    ),
  ).rejects.toBe(acknowledgementLost);
  const retained = await f.pool.query<{ active_command: unknown }>(
    'SELECT active_command FROM library.copy_archive_progress_apply WHERE route=$1 AND account_id=$2 AND upload_id=$3',
    [routeOf(owner.actor.accountId), owner.actor.accountId, uploaded.uploadId],
  );
  expect(retained.rows[0]?.active_command).not.toBeNull();
  const nativeSessions = await f.pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM library.progress_session WHERE route=$1 AND account_id=$2 AND subject_id=$3',
    [routeOf(owner.actor.accountId), owner.actor.accountId, subjectId],
  );
  await createLifecycleCommands({ pool: f.pool, access: f.access }).tombstone(
    { actor: owner.actor, deadline: Date.now() + 30000 },
    { accountId: owner.actor.accountId, key: entryKey() },
  );
  terminalOwner = true;
  expect([401, 403]).toContain((await send('GET', `/${uploaded.uploadId}`)).status);
  let removed = 0;
  for (let segment = 0; segment < 100; segment++) {
    const purged = await purgeOwnedGraphPage(f.pool, {
      accountId: owner.actor.accountId,
      kind: 'copy_archive',
      parent: null,
      after: null,
      ordinal: 0,
      segment,
    });
    expect(purged.removed).toBeLessThanOrEqual(COPY_ARCHIVE_LIMITS.cleanup + 1);
    removed += purged.removed;
    if (!purged.hasMore) break;
  }
  expect(removed).toBeGreaterThan(20);
  const count = await f.pool.query('SELECT 1 FROM library.copy_archive_row WHERE route=$1 AND account_id=$2', [
    routeOf(owner.actor.accountId),
    owner.actor.accountId,
  ]);
  expect(count.rowCount).toBe(0);
  const commands = await f.pool.query(
    'SELECT 1 FROM library.copy_archive_progress_apply WHERE route=$1 AND account_id=$2',
    [routeOf(owner.actor.accountId), owner.actor.accountId],
  );
  expect(commands.rowCount).toBe(0);
  const nativeSessionsAfter = await f.pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM library.progress_session WHERE route=$1 AND account_id=$2 AND subject_id=$3',
    [routeOf(owner.actor.accountId), owner.actor.accountId, subjectId],
  );
  expect(nativeSessionsAfter.rows[0]?.count).toBe(nativeSessions.rows[0]?.count);
}, 120000);
