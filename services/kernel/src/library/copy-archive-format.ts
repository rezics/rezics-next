import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { isCopyPurchase, type CopyPurchase } from './contract/index.ts';
import { exportSections, type LibraryArchiveManifest } from './library-export-format.ts';
import { decodeLibraryArchive, type LibraryArchive } from './library-archive.ts';
import { decodeLibraryProfilePin } from './profile-pin.ts';
import type { LibraryProfilePin } from './profile.ts';

/** Admission limits, independent of any eventual native copy command. */
export const COPY_ARCHIVE_LIMITS = {
  bytes: 32 * 1024 * 1024,
  records: 100_000,
  holdings: 4096,
  depth: 16,
  recordBytes: 66_000,
  evidenceBytes: 32 * 1024 * 1024,
  page: 10,
  cleanup: 100,
  lifetimeDays: 7,
} as const;

export type ArchivedHolding = {
  section: 'holdings';
  copy_id: string;
  subject_id: string;
  subject_id_reference: { id: string; href: string };
  kind: string | null;
  status: string;
  purchase: CopyPurchase;
  library_profile_pin: LibraryProfilePin | null;
  kind_profile_pin: LibraryProfilePin | null;
  status_profile_pin: LibraryProfilePin | null;
  platform_id?: string | null;
  external_item_id?: string | null;
  platform_account?: string | null;
  location: string | null;
  source: string | null;
  acquired_on: string | null;
  disposed_on: string | null;
  note: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
};
/** The archive producer and all recovery consumers share one canonical manifest. */
export type CopyArchiveManifest = LibraryArchiveManifest;
export type ArchiveSectionCoverage = {
  section: string;
  records: number;
  recordBytes: number;
  support: 'evidence-only' | 'unsupported';
};
export type ArchivedProgressMeasure = { unit: string; amount: string | null; total: string | null };
export type ArchivedProgressSession = {
  section: 'sessions';
  session_id: string;
  subject_id: string;
  subject_id_reference: { id: string; href: string };
  version_subject_id: string | null;
  version_subject_id_reference?: { id: string; href: string };
  mode: string;
  unit: string;
  total: string | null;
  amount: string | null;
  additional_measures?: ArchivedProgressMeasure[];
  locator: string | null;
  position: string | null;
  completed_unit_count: number;
  episode_completed_count?: number;
  state: string;
  revision: number;
  library_profile_pin: Record<string, unknown> | null;
  started_at: string;
  completed_at: string | null;
  last_changed_at: string;
};
export type ArchivedProgressUnit = {
  section: 'units';
  unit_kind?: 'local' | 'episode';
  session_id: string;
  unit_id: string;
  added_at: string;
};
export type ParsedCopyArchive = {
  manifest: CopyArchiveManifest;
  coverage: ArchiveSectionCoverage[];
  holdings: { ordinal: number; evidence: ArchivedHolding }[];
  progress: {
    ordinal: number;
    evidence: ArchivedProgressSession | ArchivedProgressUnit;
    sourceSessionId: string;
    sourceUnitId: string | null;
  }[];
};

function invalid(): never {
  throw new ProblemError('invalid_request');
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
function exact(value: Record<string, unknown>, keys: readonly string[]) {
  if (Object.keys(value).length !== keys.length || keys.some((k) => !Object.hasOwn(value, k))) invalid();
}
function text(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.length <= max * 2 &&
    value.isWellFormed() &&
    !value.includes('\u0000') &&
    [...value].length <= max
  );
}
function uuid(value: unknown): value is string {
  return typeof value === 'string' && routeOf(value) !== null;
}
function stamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 64 &&
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::\d{2})?)$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

type ArchivedProgressTimes = { startedAt: string; completedAt: string | null; lastChangedAt: string };

function archivedTimeMicros(value: string): bigint | null {
  if (!stamp(value) || !date(value.slice(0, 10))) return null;
  const offset = /[+-](\d{2})(?::\d{2})?$/.exec(value)?.[1];
  if (offset !== undefined && Number(offset) > 15) return null;
  const fraction = /\.(\d+)/.exec(value)?.[1] ?? '';
  return BigInt(Date.parse(value)) * 1000n + BigInt(fraction.padEnd(6, '0').slice(3));
}

export function archivedProgressTimes(source: ArchivedProgressSession, now: number): ArchivedProgressTimes | null {
  const started = archivedTimeMicros(source.started_at);
  const completed = source.completed_at === null ? null : archivedTimeMicros(source.completed_at);
  const changed = archivedTimeMicros(source.last_changed_at);
  if (
    started === null ||
    changed === null ||
    changed < started ||
    changed > BigInt(now) * 1000n ||
    (source.state === 'completed') !== (source.completed_at !== null) ||
    (source.completed_at !== null && (completed === null || completed < started || completed > changed))
  )
    return null;
  return { startedAt: source.started_at, completedAt: source.completed_at, lastChangedAt: source.last_changed_at };
}
function decimal(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 19 && /^(0|[1-9][0-9]{0,11})(?:\.[0-9]{1,6})?$/.test(value);
}
function date(value: unknown): boolean {
  if (value === null) return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Reject excessive nesting before native parsing allocates an object graph. */
function boundedDepth(text: string) {
  let depth = 0,
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') {
      if (++depth > COPY_ARCHIVE_LIMITS.depth) invalid();
    } else if (c === '}' || c === ']') depth--;
  }
}

function holding(value: Record<string, unknown>): ArchivedHolding {
  exact(value, [
    'section',
    'copy_id',
    'subject_id',
    'subject_id_reference',
    'kind',
    'status',
    'purchase',
    'library_profile_pin',
    'kind_profile_pin',
    'status_profile_pin',
    ...['platform_id', 'external_item_id', 'platform_account'].filter((key) => Object.hasOwn(value, key)),
    'location',
    'source',
    'acquired_on',
    'disposed_on',
    'note',
    'revision',
    'created_at',
    'updated_at',
  ]);
  if (
    !uuid(value.copy_id) ||
    (value.platform_id != null && !uuid(value.platform_id)) ||
    !uuid(value.subject_id) ||
    !(value.kind === null || text(value.kind, 200)) ||
    !text(value.status, 200) ||
    !isCopyPurchase(value.purchase) ||
    !Number.isInteger(value.revision) ||
    Number(value.revision) < 1 ||
    Number(value.revision) > 2_147_483_647 ||
    !stamp(value.created_at) ||
    !stamp(value.updated_at) ||
    !date(value.acquired_on) ||
    !date(value.disposed_on)
  )
    invalid();
  for (const [key, limit] of [
    ['note', 1000],
    ['location', 200],
    ['source', 200],
  ] as const)
    if (value[key] !== null && !text(value[key], limit)) invalid();
  for (const field of ['external_item_id', 'platform_account'] as const) {
    const item = value[field];
    if (item != null && (!value.platform_id || !text(item, 200) || !item.trim() || /\p{Cc}/u.test(item))) invalid();
  }
  const reference = object(value.subject_id_reference);
  exact(reference, ['id', 'href']);
  if (reference.id !== value.subject_id || reference.href !== `https://rezics.com/subjects/${value.subject_id}`)
    invalid();
  for (const field of ['library_profile_pin', 'kind_profile_pin', 'status_profile_pin'] as const) {
    // Uploaded evidence may lack original meaning. It never authorizes a native write.
    if (value[field] === null) continue;
    try {
      decodeLibraryProfilePin(value[field]);
    } catch {
      invalid();
    }
    if (
      Object.values(object(value[field])).some(
        (v) => typeof v === 'string' && (!v.isWellFormed() || v.includes('\u0000')),
      )
    )
      invalid();
  }
  // Evidence only: no UUID, pin, revision or timestamp here is a command operand.
  return value as ArchivedHolding;
}

function subjectReference(value: Record<string, unknown>, key: string) {
  const id = value[key],
    reference = value[`${key}_reference`];
  if (id === null) return reference === undefined;
  if (!uuid(id)) return false;
  if (!reference || typeof reference !== 'object' || Array.isArray(reference)) return false;
  const ref = reference as Record<string, unknown>;
  return Object.keys(ref).length === 2 && ref.id === id && ref.href === `https://rezics.com/subjects/${id}`;
}

type ArchivedProgressSessionEvidence = Omit<ArchivedProgressSession, 'last_changed_at'> & {
  last_changed_at: string | null;
};

export function parseArchivedProgressSession(value: Record<string, unknown>): ArchivedProgressSession;
export function parseArchivedProgressSession(
  value: Record<string, unknown>,
  options: { allowUnknownLastChange: true },
): ArchivedProgressSessionEvidence;
export function parseArchivedProgressSession(
  value: Record<string, unknown>,
  options?: { allowUnknownLastChange: true },
): ArchivedProgressSessionEvidence {
  const required = [
    'section',
    'session_id',
    'subject_id',
    'subject_id_reference',
    'version_subject_id',
    'mode',
    'unit',
    'total',
    'amount',
    'locator',
    'position',
    'completed_unit_count',
    'state',
    'revision',
    'library_profile_pin',
    'started_at',
    'completed_at',
    'last_changed_at',
  ];
  const optional = ['version_subject_id_reference', 'additional_measures', 'episode_completed_count'];
  if (
    !required.every((key) => Object.hasOwn(value, key)) ||
    Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key)) ||
    !uuid(value.session_id) ||
    !uuid(value.subject_id) ||
    !subjectReference(value, 'subject_id') ||
    !subjectReference(value, 'version_subject_id') ||
    !(value.version_subject_id === null || uuid(value.version_subject_id)) ||
    !text(value.mode, 200) ||
    !text(value.unit, 200) ||
    !(value.total === null || decimal(value.total)) ||
    !(value.amount === null || decimal(value.amount)) ||
    !(value.locator === null || text(value.locator, 4096)) ||
    !(value.position === null || decimal(value.position)) ||
    !Number.isInteger(value.completed_unit_count) ||
    Number(value.completed_unit_count) < 0 ||
    Number(value.completed_unit_count) > 20_000 ||
    !text(value.state, 64) ||
    !Number.isInteger(value.revision) ||
    Number(value.revision) < 1 ||
    Number(value.revision) > 2_147_483_647 ||
    !(
      value.library_profile_pin === null ||
      (!!value.library_profile_pin &&
        typeof value.library_profile_pin === 'object' &&
        !Array.isArray(value.library_profile_pin))
    ) ||
    !stamp(value.started_at) ||
    !(value.completed_at === null || stamp(value.completed_at)) ||
    !(stamp(value.last_changed_at) || (options?.allowUnknownLastChange && value.last_changed_at === null))
  )
    invalid();
  if (Object.hasOwn(value, 'version_subject_id_reference') !== (value.version_subject_id !== null)) invalid();
  if (
    Object.hasOwn(value, 'episode_completed_count') &&
    (!Number.isInteger(value.episode_completed_count) ||
      Number(value.episode_completed_count) < 0 ||
      Number(value.episode_completed_count) > 20_000)
  )
    invalid();
  if (Object.hasOwn(value, 'additional_measures')) {
    const measures = value.additional_measures;
    if (!Array.isArray(measures) || measures.length > 7) invalid();
    const seen = new Set<string>();
    for (const candidate of measures as unknown[]) {
      const measure = object(candidate);
      exact(measure, ['unit', 'amount', 'total']);
      const unit = measure.unit;
      if (typeof unit !== 'string' || !text(unit, 200)) invalid();
      const admittedUnit = unit as string;
      if (
        !(measure.amount === null || decimal(measure.amount)) ||
        !(measure.total === null || decimal(measure.total)) ||
        seen.has(admittedUnit)
      )
        invalid();
      seen.add(admittedUnit);
    }
  }
  // Archived IDs, revisions and pins remain evidence; native commands create a new occurrence.
  return value as ArchivedProgressSessionEvidence;
}

function progressUnit(value: Record<string, unknown>): ArchivedProgressUnit {
  const required = ['section', 'session_id', 'unit_id', 'added_at'];
  if (
    !required.every((key) => Object.hasOwn(value, key)) ||
    Object.keys(value).some((key) => !required.includes(key) && key !== 'unit_kind') ||
    !uuid(value.session_id) ||
    !text(value.unit_id, 128) ||
    !stamp(value.added_at) ||
    (value.unit_kind !== undefined && value.unit_kind !== 'local' && value.unit_kind !== 'episode') ||
    (value.unit_kind === 'episode' && !uuid(value.unit_id))
  )
    invalid();
  return value as ArchivedProgressUnit;
}

/** Parse the installed Web artifact, never a synthetic row-list or an unfinished page. */
export function parseCopyArchive(bytes: Uint8Array): ParsedCopyArchive {
  if (bytes.byteLength > COPY_ARCHIVE_LIMITS.bytes) throw new ProblemError('content_too_large');
  let archive: LibraryArchive;
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    boundedDepth(source);
    archive = decodeLibraryArchive(bytes);
  } catch {
    return invalid();
  }
  const m = archive.manifest;
  const installedSections = exportSections;
  const totals = object(m.sectionTotals);
  const records = archive.records;
  if (!Array.isArray(records) || records.length !== m.rows) invalid();
  const archiveRecords = records as unknown[];
  const coverage = new Map<string, { records: number; recordBytes: number }>(
    installedSections.map((section) => [section, { records: 0, recordBytes: 0 }]),
  );
  const holdings: ParsedCopyArchive['holdings'] = [];
  const progress: ParsedCopyArchive['progress'] = [];
  const sessions = new Set<string>();
  const unitKeys = new Set<string>();
  const ids = new Set<string>();
  let recordBytes = 0,
    retainedBytes = Buffer.byteLength(JSON.stringify(m), 'utf8');
  for (let ordinal = 0; ordinal < archiveRecords.length; ordinal++) {
    const record = object(archiveRecords[ordinal]);
    const section = record.section;
    if (typeof section !== 'string' || !coverage.has(section)) invalid();
    const typedSection = section as string;
    const size = Buffer.byteLength(JSON.stringify(record), 'utf8');
    if (size > COPY_ARCHIVE_LIMITS.recordBytes) invalid();
    recordBytes += size;
    const sectionCoverage = coverage.get(typedSection)!;
    sectionCoverage.records++;
    sectionCoverage.recordBytes += size;
    if (typedSection === 'holdings') {
      const evidence = holding(record);
      if (ids.has(evidence.copy_id) || holdings.length >= COPY_ARCHIVE_LIMITS.holdings) invalid();
      ids.add(evidence.copy_id);
      retainedBytes += size;
      if (retainedBytes > COPY_ARCHIVE_LIMITS.evidenceBytes) invalid();
      holdings.push({ ordinal, evidence });
    } else if (typedSection === 'sessions') {
      const evidence = parseArchivedProgressSession(record);
      if (sessions.has(evidence.session_id)) invalid();
      sessions.add(evidence.session_id);
      retainedBytes += size;
      if (retainedBytes > COPY_ARCHIVE_LIMITS.evidenceBytes) invalid();
      progress.push({ ordinal, evidence, sourceSessionId: evidence.session_id, sourceUnitId: null });
    } else if (typedSection === 'units') {
      const evidence = progressUnit(record);
      const key = JSON.stringify([evidence.session_id, evidence.unit_kind ?? null, evidence.unit_id]);
      if (unitKeys.has(key)) invalid();
      unitKeys.add(key);
      retainedBytes += size;
      if (retainedBytes > COPY_ARCHIVE_LIMITS.evidenceBytes) invalid();
      progress.push({ ordinal, evidence, sourceSessionId: evidence.session_id, sourceUnitId: evidence.unit_id });
    }
  }
  if (progress.some((row) => row.evidence.section === 'units' && !sessions.has(row.sourceSessionId))) invalid();
  if (recordBytes !== m.recordBytes) invalid();
  if (totals)
    for (const [section, actual] of coverage) {
      const expected = object(totals[section]);
      if (actual.records !== expected.rows || actual.recordBytes !== expected.recordBytes) invalid();
    }
  return {
    manifest: m,
    coverage: [...coverage].map(([section, counts]) => ({
      section,
      ...counts,
      support:
        section === 'holdings' || section === 'sessions' || section === 'units' ? 'evidence-only' : 'unsupported',
    })),
    holdings,
    progress,
  };
}
