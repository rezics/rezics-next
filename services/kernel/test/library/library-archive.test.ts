import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import {
  ArchiveValidationError,
  decodeLibraryArchive,
  LIBRARY_ARCHIVE_LIMITS,
  type ArchiveRecord,
  type ArchiveValidationCode,
} from '../../src/library/library-archive.ts';
import { exportSections, libraryExportManifest } from '../../src/library/library-export-format.ts';
import { newId } from '../../src/route/route.ts';

const first = randomUUID(),
  second = randomUUID(),
  label = randomUUID();
const at = '2026-01-01 00:00:00.123456+00';
const reference = (id: string) => ({ id, href: `https://rezics.com/subjects/${id}` });
function entry(subject: string, state = 'retired-vocabulary') {
  return {
    section: 'entries' as const,
    subject_id: subject,
    requested_subject_id: null,
    incarnation_id: null,
    state,
    revision: 7,
    library_profile_pin: null,
    created_at: at,
    updated_at: at,
    activity_at: null,
    finished_at: null,
    subject_id_reference: reference(subject),
  };
}
function named(id = label, name = 'weekend') {
  return {
    section: 'labels' as const,
    label_id: id,
    normalized_name: name,
    revision: 2,
    created_at: at,
    updated_at: at,
  };
}
function assignment() {
  return {
    section: 'assignments' as const,
    subject_id: first,
    label_id: label,
    assignment_id: null,
    revision: 1,
    created_at: at,
    updated_at: at,
    subject_id_reference: reference(first),
  };
}
function archiveFacts(records: ArchiveRecord[]) {
  return {
    manifest: {
      ...libraryExportManifest({
        export_id: randomUUID(),
        created_at: at,
        expires_at: '2026-01-01 00:15:00.123456+00',
      }),
      fullExport: false,
      rows: records.length,
      recordBytes: records.reduce((bytes, row) => bytes + Buffer.byteLength(JSON.stringify(row)), 0),
      sectionTotals: Object.fromEntries(
        exportSections.map((section) => {
          const rows = records.filter((row) => row.section === section);
          return [
            section,
            {
              rows: rows.length,
              recordBytes: rows.reduce((bytes, row) => bytes + Buffer.byteLength(JSON.stringify(row)), 0),
            },
          ];
        }),
      ),
    },
    records,
  };
}
const archive = (records: ArchiveRecord[] = [entry(first), entry(second, 'planned'), named(), assignment()]) =>
  archiveFacts(records);
const decode = (value: unknown) => decodeLibraryArchive(Buffer.from(JSON.stringify(value)));
function refuses(value: unknown, code: ArchiveValidationCode) {
  expect(() => decode(value)).toThrow(new ArchiveValidationError(code));
}

test('check-ins retain exact days for private review without accepting duplicate dates or revisions', () => {
  const checkin = { section: 'readingDays' as const, day: '2024-02-29', revision: randomUUID() };
  const result = decode(archive([checkin]));
  expect(result.records).toEqual([checkin]);
  expect(result.coverage.find(({ section }) => section === 'readingDays')?.treatment).toBe('retained-unsupported');
  refuses(archive([{ ...checkin, day: '2023-02-29' }]), 'invalid_record');
  refuses(archive([{ ...checkin, day: '2024-02' }]), 'invalid_record');
  refuses(archive([{ ...checkin, revision: '1' }]), 'invalid_record');
  refuses(archive([{ ...checkin, accountId: first }]), 'invalid_record');
  refuses(archive([checkin, { ...checkin, revision: randomUUID() }]), 'duplicate_record');
  refuses(archive([checkin, { ...checkin, day: '2024-03-01' }]), 'duplicate_record');
});

test('completed installed manifest preserves old meanings, explicit emptiness and unsupported evidence', () => {
  const file = archive([
    entry(first),
    entry(second),
    named(),
    assignment(),
    { section: 'sessions', session_id: randomUUID(), amount: '12.50', state: 'completed' },
  ]);
  const decoded = decode(file);
  expect<unknown>(decoded.records).toEqual(file.records);
  expect(decoded.manifest.omissions).toEqual(file.manifest.omissions);
  expect(decoded.fullRestoration).toBe(false);
  expect(decoded.coverage.find((s) => s.section === 'entries')).toEqual({
    section: 'entries',
    rows: 2,
    capture: 'present',
    treatment: 'requires-explicit-mapping',
  });
  expect(decoded.coverage.find((s) => s.section === 'sessions')).toMatchObject({
    capture: 'present',
    treatment: 'retained-unsupported',
    rows: 1,
  });
  expect(decoded.coverage.find((s) => s.section === 'holdings')).toMatchObject({
    capture: 'empty',
    treatment: 'retained-unsupported',
    rows: 0,
  });
  expect(decode(archive([])).coverage.every((s) => s.capture === 'empty')).toBe(true);
  // Expiry belongs to the original capture stream, never to completed archive evidence.
  expect(Date.parse(decoded.manifest.expiresAt)).toBeLessThan(Date.now());
});

test('unsupported versions, unfinished captures and inconsistent final counts are refused', () => {
  const file = archive();
  refuses({ ...file, manifest: { ...file.manifest, version: 2 } }, 'unsupported_version');
  refuses({ ...file, manifest: { ...file.manifest, version: 5 } }, 'unsupported_version');
  refuses({ ...file, manifest: { ...file.manifest, format: 'other' } }, 'unsupported_version');
  refuses({ records: file.records }, 'incomplete_capture');
  refuses({ ...file, manifest: null }, 'incomplete_capture');
  refuses({ ...file, manifest: { ...file.manifest, rows: undefined } }, 'incomplete_capture');
  refuses({ ...file, manifest: { ...file.manifest, sections: file.manifest.sections.slice(1) } }, 'incomplete_capture');
  refuses({ ...file, manifest: { ...file.manifest, rows: 3 } }, 'inconsistent_manifest');
  refuses(
    { ...file, manifest: { ...file.manifest, recordBytes: file.manifest.recordBytes + 1 } },
    'inconsistent_manifest',
  );
  refuses({ ...file, manifest: { ...file.manifest, fullExport: true } }, 'invalid_envelope');
  refuses({ ...file, manifest: { ...file.manifest, state: 'collecting' } }, 'invalid_envelope');
});

test('canonical archive retains exact annotation presence, partial journal dates and reviewable provenance', () => {
  const annotation = {
    section: 'annotations',
    accountId: first,
    subjectId: second,
    entryIncarnationId: first,
    libraryProfilePin: { provenance: 'profile' },
    annotationRevision: 4,
    annotationUpdatedAt: at,
    priority: null,
  } as ArchiveRecord;
  const provenance = {
    section: 'provenance',
    accountId: first,
    entryIncarnationId: null,
    libraryProfilePin: null,
    subjectId: second,
    observation: { provider: 'source', recordId: 'row-4' },
  } as ArchiveRecord;
  const journal = {
    section: 'journals',
    accountId: first,
    sessionId: label,
    subjectId: second,
    versionSubjectId: null,
    state: 'active',
    progressRevision: 2,
    libraryProfilePin: { provenance: 'profile' },
    startedAt: at,
    completedAt: null,
    lastChangedAt: null,
    journal: {
      sessionId: label,
      revision: 3,
      startDate: { year: 2004, month: 2 },
      finishDate: null,
      reflection: 'evidence only',
      assessment: { meaningRevision: 1, units: null },
    },
  } as ArchiveRecord;
  const file = archiveFacts([annotation, provenance, journal]);
  const decoded = decode(file);
  expect(decoded.records).toEqual(file.records);
  const absentJournal = { ...(journal.journal as Record<string, unknown>) };
  for (const field of ['startDate', 'finishDate', 'reflection']) delete absentJournal[field];
  const absent = archiveFacts([{ ...journal, journal: absentJournal }]);
  expect(decode(absent).records).toEqual(absent.records);
  const incompleteJournal = { ...(journal.journal as Record<string, unknown>) };
  delete incompleteJournal.assessment;
  refuses(archiveFacts([{ ...journal, journal: incompleteJournal }]), 'invalid_record');
  expect(decoded.coverage.find((row) => row.section === 'annotations')).toMatchObject({
    capture: 'present',
    treatment: 'requires-explicit-mapping',
    rows: 1,
  });
  expect(decoded.coverage.find((row) => row.section === 'provenance')).toMatchObject({
    capture: 'present',
    treatment: 'requires-explicit-mapping',
    rows: 1,
  });
  const empty = decode(archive([]));
  expect(empty.coverage.find((row) => row.section === 'journals')).toMatchObject({
    capture: 'empty',
    treatment: 'requires-explicit-mapping',
  });
});

test('invalid archived calendar dates and empty notes are rejected without normalization', () => {
  const journal = {
    section: 'journals',
    accountId: first,
    sessionId: label,
    subjectId: second,
    versionSubjectId: null,
    state: 'active',
    progressRevision: 2,
    libraryProfilePin: null,
    startedAt: at,
    completedAt: null,
    lastChangedAt: null,
    journal: {
      sessionId: label,
      revision: 3,
      startDate: { year: 2023, month: 2, day: 29 },
      finishDate: null,
      reflection: null,
    },
  } as ArchiveRecord;
  refuses(archiveFacts([journal]), 'invalid_record');
  const annotation = {
    section: 'annotations',
    accountId: first,
    subjectId: second,
    entryIncarnationId: first,
    libraryProfilePin: null,
    annotationRevision: 4,
    note: '',
    priority: null,
    annotationUpdatedAt: at,
  } as ArchiveRecord;
  refuses(archiveFacts([annotation]), 'invalid_record');
});

test('duplicate native rows and names cannot select repeated effects or guess label equivalence', () => {
  refuses(archive([entry(first), entry(first)]), 'duplicate_record');
  refuses(archive([named(), named(randomUUID())]), 'duplicate_label');
  refuses(archive([named(), assignment(), assignment()]), 'duplicate_record');
  refuses(archive([assignment()]), 'incomplete_capture');
  const futureSection = archive([entry(first), named()]);
  futureSection.records[1] = { ...named(), section: 'future-section' } as unknown as ArchiveRecord;
  refuses(futureSection, 'invalid_record');
  refuses(archive([named(), entry(first)]), 'invalid_record');
  expect(decode(archive([named(label, 'Weekend'), named(randomUUID(), 'weekend')])).records).toHaveLength(2);
});

test('equal unit ID text stays independent across native fact families', () => {
  const sessionId = randomUUID(),
    unitId = randomUUID();
  const local = {
    section: 'units',
    session_id: sessionId,
    unit_id: unitId,
    unit_kind: 'local',
    added_at: at,
  } as ArchiveRecord;
  const episode = { ...local, unit_kind: 'episode' } as ArchiveRecord;
  expect(decode(archiveFacts([local, episode])).records).toEqual([local, episode]);
  refuses(archiveFacts([local, { ...local }]), 'duplicate_record');
  refuses(archiveFacts([{ ...episode, unit_id: 'opaque-unit' }]), 'invalid_record');
});

test('native references and required shapes are validated without admitting stored authority', () => {
  refuses(archive([{ ...entry(first), subject_id_reference: reference(second) }]), 'invalid_record');
  refuses(archive([{ ...entry(first), revision: '7' }]), 'invalid_record');
  refuses(archive([{ ...entry(first), account_id: randomUUID() }]), 'invalid_record');
  refuses(archive([{ ...entry(first), requested_subject_id: second }]), 'invalid_record');
  const evidence = entry(first, 'unavailable-old-state');
  evidence.library_profile_pin = null;
  expect(decode(archive([evidence])).records[0]?.state).toBe('unavailable-old-state');
});

test('hosted checkpoint evidence keeps default or selected body language beside the exact body address', () => {
  const checkpoint = {
    section: 'hostedReading' as const,
    subject_id: first,
    subject_id_reference: reference(first),
    catalogue_id: first,
    publication_revision_id: second,
    occurrence_id: label,
    target_post_id: first,
    target_revision_id: second,
    target_sha256: 'a'.repeat(64),
    document_block_id: 'paragraph-1',
    document_offset: 17,
    revision: '9',
    changed_at: at,
  };
  for (const language of [{}, { bodyLanguage: null }, { bodyLanguage: 'zh-Hant' }]) {
    const row = { ...checkpoint, ...language };
    const decoded = decode(archive([row]));
    expect(decoded.records).toEqual([row]);
    expect(decoded.coverage.find((coverage) => coverage.section === 'hostedReading')).toMatchObject({
      rows: 1,
      treatment: 'retained-unsupported',
    });
  }
  const { target_post_id: _post, ...withoutPost } = checkpoint;
  const manuscript = { ...withoutPost, target_document_id: second };
  expect(decode(archive([manuscript])).records).toEqual([manuscript]);
  refuses(archive([withoutPost]), 'invalid_record');
  refuses(archive([{ ...checkpoint, target_document_id: second }]), 'invalid_record');
  refuses(archive([{ ...manuscript, target_document_id: first }]), 'invalid_record');
  refuses(archive([{ ...checkpoint, bodyLanguage: 'en-us' }]), 'invalid_record');
  refuses(archive([{ ...checkpoint, target_sha256: 'other-body' }]), 'invalid_record');
});

test('reading feedback keeps unknown and explicit absence distinct and rejects invalid declarations', () => {
  const item = {
    section: 'readingFeedback' as const,
    subjectId: newId(8),
    revision: newId(9),
    feedback: { pace: 'fast' },
    shared: false,
  };
  const declaration = {
    ...item,
    subjectId: newId(8),
    revision: newId(9),
    feedback: { warnings: [] },
    shared: true,
    creatorCreditId: newId(8),
  };
  const rows = [item, declaration];
  expect(decode(archive(rows)).records).toEqual(rows);
  refuses(archive([item, { ...item, revision: newId(9) }]), 'duplicate_record');
  refuses(archive([{ ...declaration, shared: false }]), 'invalid_record');
  refuses(archive([{ ...declaration, feedback: item.feedback }]), 'invalid_record');
  const warnings = ['mention', 'graphic'].map((intensity) => ({ warning: 'violence', intensity }));
  refuses(archive([{ ...item, feedback: { warnings } }]), 'invalid_record');
});

test('raw upload, nesting, rows and record bytes are bounded before native admission', () => {
  expect(() => decodeLibraryArchive(new Uint8Array(LIBRARY_ARCHIVE_LIMITS().uploadBytes + 1))).toThrow(
    new ArchiveValidationError('bounds'),
  );
  const nested = '['.repeat(LIBRARY_ARCHIVE_LIMITS().depth + 1) + '0' + ']'.repeat(LIBRARY_ARCHIVE_LIMITS().depth + 1);
  expect(() => decodeLibraryArchive(Buffer.from(nested))).toThrow(new ArchiveValidationError('bounds'));
  refuses(archive([{ ...entry(first), state: 'x'.repeat(LIBRARY_ARCHIVE_LIMITS().pageBytes) }]), 'bounds');
  const file = archive();
  refuses({ ...file, manifest: { ...file.manifest, rows: LIBRARY_ARCHIVE_LIMITS().records + 1 } }, 'bounds');
  refuses({ ...file, manifest: { ...file.manifest, recordBytes: LIBRARY_ARCHIVE_LIMITS().recordBytes + 1 } }, 'bounds');
});

test('malformed, duplicate-key and non-Unicode inputs never reflect private source text in errors', () => {
  for (const raw of ['{"private-name":', '{"manifest":null,"manife\\u0073t":null}', '"\\ud800"', '1e999']) {
    try {
      decodeLibraryArchive(Buffer.from(raw));
      throw new Error('Unexpected valid archive');
    } catch (error) {
      expect(error).toBeInstanceOf(ArchiveValidationError);
      expect((error as Error).message).not.toContain('private-name');
      expect((error as ArchiveValidationError).code).toBe('invalid_json');
    }
  }
  expect(() => decodeLibraryArchive(new Uint8Array([0xff]))).toThrow(new ArchiveValidationError('invalid_json'));
});

test('canonical archive validates the original complete manifest and retains provider evidence without admitting it', () => {
  const provider = {
    section: 'vndbEvidence' as const,
    upload_id: randomUUID(),
    ordinal: 0,
    evidence: { fields: { progress: { raw: 'unknown' }, score: { raw: '0' } } },
  };
  const records: ArchiveRecord[] = [entry(first), provider];
  const sectionTotals = Object.fromEntries(
    exportSections.map((section) => {
      const rows = records.filter((row) => row.section === section);
      return [
        section,
        { rows: rows.length, recordBytes: rows.reduce((n, row) => n + Buffer.byteLength(JSON.stringify(row)), 0) },
      ];
    }),
  );
  const file = {
    records,
    manifest: {
      ...libraryExportManifest({
        export_id: randomUUID(),
        created_at: at,
        expires_at: '2026-01-01 00:15:00.123456+00',
      }),
      fullExport: false,
      rows: records.length,
      recordBytes: records.reduce((n, row) => n + Buffer.byteLength(JSON.stringify(row)), 0),
      sectionTotals,
    },
  };
  const decoded = decode(file);
  expect<unknown>(decoded.manifest).toEqual(file.manifest);
  expect(decoded.records).toEqual(records);
  expect(decoded.coverage.find((row) => row.section === 'vndbEvidence')).toMatchObject({
    rows: 1,
    treatment: 'retained-unsupported',
  });
  expect(decoded.coverage.find((row) => row.section === 'entries')?.treatment).toBe('requires-explicit-mapping');
  refuses({ ...file, manifest: { ...file.manifest, sectionTotals: undefined } }, 'invalid_envelope');
  refuses({ ...file, records: records.slice(0, 1) }, 'inconsistent_manifest');
  refuses({ ...file, manifest: { ...file.manifest, rows: 1 } }, 'inconsistent_manifest');
  refuses(
    {
      ...file,
      manifest: { ...file.manifest, sectionTotals: { ...sectionTotals, vndbEvidence: { rows: 1, recordBytes: 0 } } },
    },
    'inconsistent_manifest',
  );
  refuses({ ...file, manifest: { ...file.manifest, sections: exportSections.slice(0, -1) } }, 'incomplete_capture');
  const raw = JSON.stringify(file).replace('"version":1', '"version":1,"version":1');
  expect(() => decodeLibraryArchive(Buffer.from(raw))).toThrow(new ArchiveValidationError('invalid_json'));
});
