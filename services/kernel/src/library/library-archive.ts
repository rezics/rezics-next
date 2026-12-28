import { isFicItem } from '@rezics/operations/fic';
import { isReadingFeedback, OwnReadingFeedbackSchema } from '@rezics/operations/reading-signals';
import { isCatalogueTarget, isCollectionTarget, isLibraryCollectionTarget } from '@rezics/operations/resource';
import { Value } from 'typebox/value';
import { memoizedValue } from '../memoized.ts';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { isReadingDay } from '@rezics/operations/reading-day';
import {
  exportSections,
  LIBRARY_EXPORT_FORMAT,
  LIBRARY_EXPORT_LIMITS,
  type LibraryArchiveManifest,
  type LibraryExportSection,
} from './library-export-format.ts';

/** Consumer bounds, fixed before parsing. No upload, permission or effect is admitted here. */
export function LIBRARY_ARCHIVE_LIMITS() {
  return memoizedValue(
    LIBRARY_ARCHIVE_LIMITS,
    () =>
      ({
        ...LIBRARY_EXPORT_LIMITS,
        // Compact producer records plus commas, the final manifest and bounded formatting whitespace.
        uploadBytes: 34 * 1024 * 1024,
        depth: 32,
        sections: exportSections.length,
      }) as const,
  );
}
/** Installed private Collection recovery bounds; these are independent of each native command's own cap. */
export const LIBRARY_ARCHIVE_RECOVERY_LIMITS = {
  retainedUploadsPerOwner: 2,
  lifetimeMs: 24 * 60 * 60 * 1000,
  selectedCollections: 1,
  selectedOccurrences: 1_000,
  previewPage: 50,
  applyCommands: 25,
  cleanupRows: 100,
} as const;
export const archiveMergeSections = [
  'entries',
  'labels',
  'assignments',
  'annotations',
  'journals',
  'provenance',
] as const;
type MergeSection = (typeof archiveMergeSections)[number];
type ObjectValue = Record<string, unknown>;
export type ArchiveRecord = ObjectValue & { section: LibraryExportSection };
export type ArchiveCoverage = {
  section: LibraryExportSection;
  capture: 'present' | 'empty';
  treatment: 'requires-explicit-mapping' | 'retained-unsupported';
  rows: number;
};
export type LibraryArchive = {
  manifest: LibraryArchiveManifest;
  records: ArchiveRecord[];
  coverage: ArchiveCoverage[];
  /** Envelope and record validation never establishes current identity, state or label admission. */
  fullRestoration: false;
};
export type ArchiveValidationCode =
  | 'bounds'
  | 'invalid_json'
  | 'unsupported_version'
  | 'invalid_envelope'
  | 'incomplete_capture'
  | 'inconsistent_manifest'
  | 'invalid_record'
  | 'duplicate_record'
  | 'duplicate_label';

/** Stable reasons contain neither source values nor private names, including JSON parser errors. */
export class ArchiveValidationError extends Error {
  constructor(readonly code: ArchiveValidationCode) {
    super(`Library archive: ${code}`);
    this.name = 'ArchiveValidationError';
  }
}
function fail(code: ArchiveValidationCode): never {
  throw new ArchiveValidationError(code);
}
function object(value: unknown, code: ArchiveValidationCode): ObjectValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(code);
  return value as ObjectValue;
}
function exactKeys(value: ObjectValue, required: readonly string[], optional: readonly string[] = []) {
  return (
    required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
  );
}
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const revision = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 2_147_483_647;
const timestamp = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::?\d\d)?)$/.test(value) &&
  Number.isFinite(Date.parse(value));

/** Bound nesting and reject duplicate object keys before JSON.parse can collapse them. */
function inspectJson(text: string) {
  const stack: ({ kind: '{'; keys: Set<string> } | { kind: '[' })[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i++;
      for (; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      if (i >= text.length) fail('invalid_json');
      let after = i + 1;
      while (after < text.length && /[\t\n\r ]/.test(text[after]!)) after++;
      if (text[after] === ':') {
        const frame = stack.at(-1);
        if (frame?.kind !== '{') fail('invalid_json');
        let key: string;
        try {
          key = JSON.parse(text.slice(start, i + 1)) as string;
        } catch {
          fail('invalid_json');
        }
        if (frame.keys.has(key)) fail('invalid_json');
        frame.keys.add(key);
      }
    } else if (c === '{' || c === '[') {
      stack.push(c === '{' ? { kind: c, keys: new Set() } : { kind: c });
      if (stack.length > LIBRARY_ARCHIVE_LIMITS().depth) fail('bounds');
    } else if (c === '}' || c === ']') {
      if (stack.pop()?.kind !== (c === '}' ? '{' : '[')) fail('invalid_json');
    }
  }
  if (stack.length) fail('invalid_json');
}

function parse(bytes: Uint8Array): unknown {
  if (bytes.byteLength > LIBRARY_ARCHIVE_LIMITS().uploadBytes) fail('bounds');
  let text: string;
  try {
    // Invalid UTF-8 must not silently acquire replacement characters in private evidence.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    fail('invalid_json');
  }
  inspectJson(text);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    fail('invalid_json');
  }
  // Malformed reflection text is retained only in the original encoded evidence row,
  // so review can explain why it cannot enter a native journal. All other strings stay strict.
  const journalObjects = new WeakSet<object>();
  if (value && typeof value === 'object' && Array.isArray((value as ObjectValue).records))
    for (const row of (value as { records: unknown[] }).records)
      if (row && typeof row === 'object' && (row as ObjectValue).section === 'journals') {
        const journal = (row as ObjectValue).journal;
        if (journal && typeof journal === 'object') journalObjects.add(journal);
      }
  const pending = [{ value, reflection: false }];
  while (pending.length) {
    const { value: next, reflection } = pending.pop()!;
    if (typeof next === 'string' && !next.isWellFormed() && !reflection) fail('invalid_json');
    if (typeof next === 'number' && !Number.isFinite(next)) fail('invalid_json');
    if (next && typeof next === 'object') {
      if (Array.isArray(next)) for (const child of next) pending.push({ value: child, reflection: false });
      else
        for (const [key, child] of Object.entries(next)) {
          if (!key.isWellFormed()) fail('invalid_json');
          pending.push({ value: child, reflection: key === 'reflection' && journalObjects.has(next) });
        }
    }
  }
  return value;
}

function manifestOf(value: unknown): LibraryArchiveManifest {
  if (value === null || value === undefined) fail('incomplete_capture');
  const m = object(value, 'invalid_envelope');
  if (m.format !== LIBRARY_EXPORT_FORMAT || m.version !== 1) fail('unsupported_version');
  const installedSections: readonly string[] = exportSections;
  if (m.rows === undefined || m.recordBytes === undefined || m.sections === undefined) fail('incomplete_capture');
  const required = [
    'format',
    'version',
    'exportId',
    'capturedAt',
    'expiresAt',
    'privacy',
    'completeness',
    'sections',
    'omissions',
    'fullExport',
    'rows',
    'recordBytes',
    'coverage',
    'sectionTotals',
  ];
  if (
    !exactKeys(m, required) ||
    !uuid(m.exportId) ||
    !timestamp(m.capturedAt) ||
    !timestamp(m.expiresAt) ||
    Date.parse(m.expiresAt) - Date.parse(m.capturedAt) !== 15 * 60_000 ||
    m.privacy !== 'private' ||
    m.completeness !== 'supported-native-facts' ||
    m.fullExport !== false ||
    m.coverage !== 'private-library-owner-facts-v1'
  )
    fail('invalid_envelope');
  const sections = m.sections;
  if (
    !Array.isArray(sections) ||
    sections.length !== installedSections.length ||
    installedSections.some((section, index) => sections[index] !== section)
  )
    fail('incomplete_capture');
  const omissions = object(m.omissions, 'invalid_envelope');
  if (
    !exactKeys(omissions, [
      'trash',
      'providerIdentifiers',
      'personalImportEvidence',
      'commerce',
      'publication',
      'reimport',
    ]) ||
    Object.values(omissions).some((text) => typeof text !== 'string' || text.length === 0)
  )
    fail('invalid_envelope');
  if (
    !Number.isSafeInteger(m.rows) ||
    (m.rows as number) < 0 ||
    !Number.isSafeInteger(m.recordBytes) ||
    (m.recordBytes as number) < 0
  )
    fail('inconsistent_manifest');
  if (
    (m.rows as number) > LIBRARY_EXPORT_LIMITS.records ||
    (m.recordBytes as number) > LIBRARY_EXPORT_LIMITS.recordBytes
  )
    fail('bounds');
  {
    const totals = object(m.sectionTotals, 'invalid_envelope');
    if (
      !exactKeys(totals, installedSections) ||
      installedSections.some((section) => {
        const value = object(totals[section], 'invalid_envelope');
        return (
          !exactKeys(value, ['rows', 'recordBytes']) ||
          !Number.isSafeInteger(value.rows) ||
          (value.rows as number) < 0 ||
          !Number.isSafeInteger(value.recordBytes) ||
          (value.recordBytes as number) < 0
        );
      }) ||
      installedSections.reduce((sum, section) => sum + Number((totals[section] as ObjectValue).rows), 0) !== m.rows ||
      installedSections.reduce((sum, section) => sum + Number((totals[section] as ObjectValue).recordBytes), 0) !==
        m.recordBytes
    )
      fail('inconsistent_manifest');
  }
  // Expiry fences the producer's page stream. An already completed file remains readable after expiry.
  return m as LibraryArchiveManifest;
}

function reference(row: ObjectValue, key: string) {
  const value = row[key],
    ref = row[`${key}_reference`];
  if (value === null) {
    if (ref !== undefined) fail('invalid_record');
    return;
  }
  if (!uuid(value)) fail('invalid_record');
  const r = object(ref, 'invalid_record');
  if (!exactKeys(r, ['id', 'href']) || r.id !== value || r.href !== `https://rezics.com/subjects/${value}`)
    fail('invalid_record');
}

function validJournalDate(value: unknown): boolean {
  if (value === null) return true;
  const date = object(value, 'invalid_record');
  if (
    !exactKeys(date, ['year'], ['month', 'day']) ||
    !Number.isInteger(date.year) ||
    (date.year as number) < 1 ||
    (date.year as number) > 9_999 ||
    (Object.hasOwn(date, 'month') &&
      (!Number.isInteger(date.month) || (date.month as number) < 1 || (date.month as number) > 12)) ||
    (Object.hasOwn(date, 'day') &&
      (!Object.hasOwn(date, 'month') || !Number.isInteger(date.day) || (date.day as number) < 1))
  )
    return false;
  if (!Object.hasOwn(date, 'day')) return true;
  const year = date.year as number;
  const month = date.month as number;
  const day = date.day as number;
  const leap = year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
  const days = month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day <= days;
}

function supportedRecord(row: ObjectValue, section: MergeSection) {
  if (section === 'provenance') {
    if (
      !exactKeys(row, [
        'section',
        'accountId',
        'subjectId',
        'entryIncarnationId',
        'libraryProfilePin',
        'observation',
      ]) ||
      !uuid(row.accountId) ||
      !uuid(row.subjectId) ||
      (row.entryIncarnationId !== null && !uuid(row.entryIncarnationId)) ||
      (row.libraryProfilePin !== null &&
        (!row.libraryProfilePin || typeof row.libraryProfilePin !== 'object' || Array.isArray(row.libraryProfilePin)))
    )
      fail('invalid_record');
    // Source field meanings are inert evidence here. The observation owner decides supported review.
    object(row.observation, 'invalid_record');
    return;
  }
  if (section === 'annotations') {
    if (
      !exactKeys(
        row,
        [
          'section',
          'accountId',
          'subjectId',
          'entryIncarnationId',
          'libraryProfilePin',
          'annotationRevision',
          'annotationUpdatedAt',
        ],
        ['note', 'priority'],
      ) ||
      !uuid(row.accountId) ||
      !uuid(row.subjectId) ||
      (row.entryIncarnationId !== null && !uuid(row.entryIncarnationId)) ||
      (row.libraryProfilePin !== null &&
        (!row.libraryProfilePin ||
          typeof row.libraryProfilePin !== 'object' ||
          Array.isArray(row.libraryProfilePin))) ||
      !revision(row.annotationRevision) ||
      (Object.hasOwn(row, 'note') &&
        row.note !== null &&
        (typeof row.note !== 'string' ||
          row.note.length === 0 ||
          row.note.includes('\u0000') ||
          Buffer.byteLength(row.note, 'utf8') > 4_096)) ||
      (Object.hasOwn(row, 'priority') &&
        row.priority !== null &&
        (!Number.isInteger(row.priority) || (row.priority as number) < 1 || (row.priority as number) > 100)) ||
      (row.annotationUpdatedAt !== null && !timestamp(row.annotationUpdatedAt))
    )
      fail('invalid_record');
    return;
  }
  if (section === 'journals') {
    const journal = object(row.journal, 'invalid_record');
    const assessment = object(journal.assessment, 'invalid_record');
    if (
      !exactKeys(row, [
        'section',
        'accountId',
        'sessionId',
        'subjectId',
        'versionSubjectId',
        'state',
        'progressRevision',
        'libraryProfilePin',
        'startedAt',
        'completedAt',
        'lastChangedAt',
        'journal',
      ]) ||
      !exactKeys(journal, ['sessionId', 'revision', 'assessment'], ['startDate', 'finishDate', 'reflection']) ||
      !uuid(row.accountId) ||
      !uuid(row.sessionId) ||
      !uuid(row.subjectId) ||
      (row.versionSubjectId !== null && !uuid(row.versionSubjectId)) ||
      typeof row.state !== 'string' ||
      !revision(row.progressRevision) ||
      (row.libraryProfilePin !== null &&
        (!row.libraryProfilePin ||
          typeof row.libraryProfilePin !== 'object' ||
          Array.isArray(row.libraryProfilePin))) ||
      !timestamp(row.startedAt) ||
      (row.completedAt !== null && !timestamp(row.completedAt)) ||
      (row.lastChangedAt !== null && !timestamp(row.lastChangedAt)) ||
      journal.sessionId !== row.sessionId ||
      !Number.isSafeInteger(journal.revision) ||
      (journal.revision as number) < 0 ||
      (Object.hasOwn(journal, 'startDate') && journal.startDate !== null && !validJournalDate(journal.startDate)) ||
      (Object.hasOwn(journal, 'finishDate') && journal.finishDate !== null && !validJournalDate(journal.finishDate)) ||
      (Object.hasOwn(journal, 'reflection') && journal.reflection !== null && typeof journal.reflection !== 'string')
    )
      fail('invalid_record');
    if (
      !assessment ||
      !exactKeys(assessment, ['meaningRevision', 'units']) ||
      !Number.isSafeInteger(assessment.meaningRevision) ||
      (assessment.meaningRevision as number) < 1 ||
      (assessment.units !== null &&
        (typeof assessment.units !== 'number' ||
          !Number.isFinite(assessment.units) ||
          Math.abs(assessment.units) > Number.MAX_SAFE_INTEGER))
    )
      fail('invalid_record');
    return;
  }
  const common = ['section', 'revision', 'created_at', 'updated_at'];
  const fields =
    section === 'entries'
      ? [
          'subject_id',
          'requested_subject_id',
          'incarnation_id',
          'state',
          'library_profile_pin',
          'activity_at',
          'finished_at',
          'subject_id_reference',
        ]
      : section === 'labels'
        ? ['label_id', 'normalized_name']
        : ['subject_id', 'label_id', 'assignment_id', 'subject_id_reference'];
  if (
    !exactKeys(row, [...common, ...fields], section === 'entries' ? ['requested_subject_id_reference'] : []) ||
    !revision(row.revision) ||
    !timestamp(row.created_at) ||
    !timestamp(row.updated_at)
  )
    fail('invalid_record');
  if (section === 'labels') {
    if (!uuid(row.label_id) || typeof row.normalized_name !== 'string' || !row.normalized_name.length)
      fail('invalid_record');
    return;
  }
  reference(row, 'subject_id');
  if (section === 'assignments') {
    if (!uuid(row.label_id) || (row.assignment_id !== null && !uuid(row.assignment_id))) fail('invalid_record');
    return;
  }
  reference(row, 'requested_subject_id');
  if (
    (row.incarnation_id !== null && !uuid(row.incarnation_id)) ||
    typeof row.state !== 'string' ||
    (row.library_profile_pin !== null &&
      (!row.library_profile_pin ||
        typeof row.library_profile_pin !== 'object' ||
        Array.isArray(row.library_profile_pin))) ||
    (row.activity_at !== null && !timestamp(row.activity_at)) ||
    (row.finished_at !== null && !timestamp(row.finished_at))
  )
    fail('invalid_record');
}

/** A saved address is private evidence, never current Content admission or a checkpoint command. */
function hostedReadingRecord(row: ObjectValue) {
  const source = Object.hasOwn(row, 'target_document_id') ? 'target_document_id' : 'target_post_id';
  if (
    !exactKeys(
      row,
      [
        'section',
        'subject_id',
        'subject_id_reference',
        'catalogue_id',
        'publication_revision_id',
        'occurrence_id',
        source,
        'target_revision_id',
        'target_sha256',
        'document_block_id',
        'document_offset',
        'revision',
        'changed_at',
      ],
      ['bodyLanguage'],
    ) ||
    !uuid(row.catalogue_id) ||
    !uuid(row.publication_revision_id) ||
    !uuid(row.occurrence_id) ||
    !uuid(row[source]) ||
    row.target_document_id === row.catalogue_id ||
    !uuid(row.target_revision_id) ||
    typeof row.target_sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(row.target_sha256) ||
    typeof row.revision !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(row.revision) ||
    BigInt(row.revision) > 9223372036854775807n ||
    !timestamp(row.changed_at)
  )
    fail('invalid_record');
  reference(row, 'subject_id');
  const block = row.document_block_id,
    offset = row.document_offset;
  if (
    (block === null) !== (offset === null) ||
    (block !== null && (typeof block !== 'string' || block.length < 1 || block.length > 128)) ||
    (offset !== null && (!Number.isSafeInteger(offset) || Number(offset) < 0 || Number(offset) > 2097152))
  )
    fail('invalid_record');
  if (
    Object.hasOwn(row, 'bodyLanguage') &&
    row.bodyLanguage !== null &&
    canonicalLanguageKey(row.bodyLanguage) !== row.bodyLanguage
  )
    fail('invalid_record');
}

const identityFields: Record<LibraryExportSection, readonly string[]> = {
  entries: ['subject_id'],
  labels: ['label_id'],
  assignments: ['subject_id', 'label_id'],
  sessions: ['session_id'],
  holdings: ['copy_id'],
  collections: ['collection_id'],
  collectionPins: [],
  bangumiUploads: ['upload_id'],
  bangumiEvidence: ['upload_id', 'ordinal'],
  malImports: ['upload_id'],
  units: ['session_id', 'unit_id'],
  history: ['session_id', 'change_no'],
  occurrences: ['member_id'],
  malEvidence: ['upload_id', 'ordinal'],
  annotations: ['subjectId'],
  provenance: ['subjectId'],
  journals: ['sessionId'],
  vndbUploads: ['upload_id'],
  vndbEvidence: ['upload_id', 'ordinal'],
  anilistUploads: ['upload_id'],
  anilistEvidence: ['upload_id', 'ordinal'],
  hostedReading: ['subject_id'],
  fic: ['id'],
  readingFeedback: ['subjectId'],
  readingDays: ['day'],
};
function recordKey(row: ObjectValue, section: LibraryExportSection) {
  if (section === 'occurrences') {
    const target = row.target;
    if (
      !isCollectionTarget(target) ||
      Object.keys(target).length !== (isLibraryCollectionTarget(target) ? 3 : 2) ||
      row.subject_id !== (isCatalogueTarget(target) ? target.id : null)
    )
      fail('invalid_record');
  }
  const values = identityFields[section].map((key) => {
    const value = row[key];
    if (key === 'ordinal' || key === 'change_no') {
      if (!Number.isSafeInteger(value) || (value as number) < (key === 'ordinal' ? 0 : 1)) fail('invalid_record');
    } else if (key === 'day') {
      if (!isReadingDay(value)) fail('invalid_record');
    } else if (key === 'unit_id') {
      if (typeof value !== 'string') fail('invalid_record');
    } else if (!uuid(value)) fail('invalid_record');
    return value;
  });
  if (section === 'units') {
    if (row.unit_kind !== undefined && row.unit_kind !== 'local' && row.unit_kind !== 'episode') fail('invalid_record');
    if (row.unit_kind === 'episode' && !uuid(row.unit_id)) fail('invalid_record');
    values.push(row.unit_kind ?? null);
  }
  if (section === 'provenance') {
    const observation = object(row.observation, 'invalid_record');
    if (typeof observation.provider !== 'string' || typeof observation.recordId !== 'string') fail('invalid_record');
    values.push(observation.provider, observation.recordId);
  }
  return JSON.stringify([section, ...values]);
}

/** Decode the producer's completed {manifest,records} file into inert, loss-aware private evidence.
 * All native IDs, revisions, names, state vocabulary and accepting pins remain evidence only.
 */
export function decodeLibraryArchive(bytes: Uint8Array): LibraryArchive {
  const envelope = object(parse(bytes), 'invalid_envelope');
  const manifest = manifestOf(envelope.manifest);
  if (!exactKeys(envelope, ['manifest', 'records'])) fail('invalid_envelope');
  if (!Array.isArray(envelope.records)) fail('invalid_envelope');
  if (envelope.records.length > LIBRARY_ARCHIVE_LIMITS().records) fail('bounds');
  if (envelope.records.length !== manifest.rows) fail('inconsistent_manifest');
  const manifestSections: readonly string[] = exportSections;
  const counts = new Map<LibraryExportSection, number>(exportSections.map((s) => [s, 0]));
  const totals = new Map<LibraryExportSection, { rows: number; recordBytes: number }>(
    exportSections.map((s) => [s, { rows: 0, recordBytes: 0 }]),
  );
  const seen = new Set<string>(),
    dayRevisions = new Set<string>(),
    labelIds = new Set<string>(),
    names = new Set<string>();
  let recordBytes = 0,
    previousSection = 0;
  for (const value of envelope.records) {
    const row = object(value, 'invalid_record'),
      section = row.section as LibraryExportSection;
    const index = manifestSections.indexOf(section);
    if (index < previousSection || index === -1) fail('invalid_record');
    previousSection = index;
    const size = Buffer.byteLength(JSON.stringify(row));
    if (size > LIBRARY_ARCHIVE_LIMITS().pageBytes) fail('bounds');
    recordBytes += size;
    if (recordBytes > LIBRARY_ARCHIVE_LIMITS().recordBytes) fail('bounds');
    if ((archiveMergeSections as readonly string[]).includes(section)) supportedRecord(row, section as MergeSection);
    if (section === 'hostedReading') hostedReadingRecord(row);
    if (section === 'readingDays') {
      if (!exactKeys(row, ['section', 'day', 'revision']) || !uuid(row.revision)) fail('invalid_record');
      if (dayRevisions.has(row.revision)) fail('duplicate_record');
      dayRevisions.add(row.revision);
    }
    if (section === 'fic') {
      const { section: _section, ...item } = row;
      if (!isFicItem(item)) fail('invalid_record');
    }
    if (section === 'readingFeedback') {
      const { section: _section, ...item } = row;
      if (
        !Value.Check(OwnReadingFeedbackSchema, item) ||
        !isReadingFeedback(item.feedback) ||
        (item.creatorCreditId !== undefined && (!item.shared || item.feedback.warnings === undefined))
      )
        fail('invalid_record');
    }
    const key = recordKey(row, section);
    if (seen.has(key)) fail('duplicate_record');
    seen.add(key);
    counts.set(section, counts.get(section)! + 1);
    const sectionTotal = totals.get(section)!;
    sectionTotal.rows++;
    sectionTotal.recordBytes += size;
    if (section === 'labels') {
      if (names.has(row.normalized_name as string)) fail('duplicate_label');
      names.add(row.normalized_name as string);
      labelIds.add(row.label_id as string);
    }
    // The installed export includes only assignments with a live owner label parent.
    if (section === 'assignments' && !labelIds.has(row.label_id as string)) fail('incomplete_capture');
  }
  if (recordBytes !== manifest.recordBytes) fail('inconsistent_manifest');
  {
    const sectionTotals = manifest.sectionTotals as Record<string, { rows: number; recordBytes: number }>;
    for (const section of exportSections) {
      const expected = sectionTotals[section]!;
      const actual = totals.get(section)!;
      if (expected.rows !== actual.rows || expected.recordBytes !== actual.recordBytes) fail('inconsistent_manifest');
    }
  }
  return {
    manifest,
    records: envelope.records as ArchiveRecord[],
    fullRestoration: false,
    coverage: exportSections.map((section) => ({
      section,
      rows: counts.get(section)!,
      capture: counts.get(section) ? 'present' : 'empty',
      treatment:
        manifestSections.includes(section) && (archiveMergeSections as readonly string[]).includes(section)
          ? 'requires-explicit-mapping'
          : 'retained-unsupported',
    })),
  };
}
