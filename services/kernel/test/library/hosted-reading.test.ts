import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { ProblemError } from '../../src/http/problem-error.ts';
import {
  addressFromRow,
  hostedReadingPositionFromRow,
  parseHostedReadingPosition,
  validateHostedReadingClear,
  validateHostedReadingSave,
  type HostedReadingRow,
} from '../../src/library/hosted-reading-validate.ts';
import {
  HOSTED_READING_CHANGED_EVENT,
  hostedChapterAddress,
  HOSTED_READING_POSITION_OFFSET_MAX,
  type HostedReadingPort,
} from '../../src/library/contract/hosted-reading.ts';
import { hostedReadingUnavailable } from '../../src/content/hosted-reading-shape.ts';
import { LIBRARY_EVENTS } from '../../src/library/events.ts';

const sql = (name: string) => readFileSync(new URL(`../../src/library/${name}`, import.meta.url), 'utf8');
const eraseSql = sql('erasure-owned-hosted-reading.sql');
const exportSql = sql('hosted-reading-export.sql');

const id = '00000000-0000-7000-8000-000000000001';
const digest = 'ab'.repeat(32);

function saveBody(overrides: Record<string, unknown> = {}) {
  return {
    subjectId: id,
    catalogueId: id,
    publicationRevisionId: id,
    occurrenceId: id,
    targetPostId: id,
    targetRevisionId: id,
    targetSha256: digest,
    documentPosition: { blockId: 'opening', offset: 0 },
    expectedRevision: null,
    ...overrides,
  };
}

test('save input keeps exact identities and optional bounded position', () => {
  const parsed = validateHostedReadingSave(saveBody());
  expect(parsed.documentPosition).toEqual({ blockId: 'opening', offset: 0 });
  expect(parsed.expectedRevision).toBeNull();
  expect(parsed.targetPostId).toBe(id);
  for (const targetPostId of [undefined, null, 'not-a-post'])
    expect(() => validateHostedReadingSave(saveBody({ targetPostId }))).toThrow(ProblemError);
  expect(validateHostedReadingSave(saveBody({ bodyLanguage: 'zh-Hant' })).bodyLanguage).toBe('zh-Hant');
  for (const bodyLanguage of ['', 'zh-hant', 'en_US', 'en\n', 'x'.repeat(64), null])
    expect(() => validateHostedReadingSave(saveBody({ bodyLanguage }))).toThrow(ProblemError);
  expect(() => validateHostedReadingSave(saveBody({ targetSha256: 'zz' }))).toThrow(ProblemError);
  expect(() => validateHostedReadingSave(saveBody({ extra: true }))).toThrow(ProblemError);
  expect(() => parseHostedReadingPosition({ blockId: 'x'.repeat(129), offset: 0 })).toThrow(ProblemError);
  expect(() => parseHostedReadingPosition({ blockId: 'ok', offset: HOSTED_READING_POSITION_OFFSET_MAX + 1 })).toThrow(
    ProblemError,
  );
  expect(parseHostedReadingPosition(null)).toBeNull();
});

test('invalid private positions fail at the Library boundary for saves and stored checkpoints', () => {
  expect(hostedReadingPositionFromRow(null, null)).toBeNull();
  const limit = HOSTED_READING_POSITION_OFFSET_MAX;
  expect(hostedReadingPositionFromRow('end', limit)).toEqual({ blockId: 'end', offset: limit });
  for (const [blockId, offset] of [
    [null, 0],
    ['opening', null],
    ['opening', -1],
    ['opening', limit + 1],
    ['opening', 0.5],
    ['', 0],
    ['x'.repeat(129), 0],
    ['control\n', 0],
    ['\ud800', 0],
  ] as const) {
    expect(() => validateHostedReadingSave(saveBody({ documentPosition: { blockId, offset } }))).toThrow(
      new ProblemError('invalid_request'),
    );
    expect(() => hostedReadingPositionFromRow(blockId, offset)).toThrow(new ProblemError('dependency_unavailable'));
  }
});

test('clear requires the stored revision fence', () => {
  expect(validateHostedReadingClear({ subjectId: id, expectedRevision: '3' })).toEqual({
    subjectId: id,
    expectedRevision: '3',
  });
  expect(() => validateHostedReadingClear({ subjectId: id, expectedRevision: null })).toThrow(ProblemError);
  expect(() => validateHostedReadingClear({ subjectId: id, expectedRevision: '0' })).toThrow(ProblemError);
});

test('stored rows round-trip the exact address without substituting a later publication', () => {
  const row: HostedReadingRow = {
    catalogue_id: id,
    publication_revision_id: '00000000-0000-7000-8000-000000000002',
    occurrence_id: '00000000-0000-7000-8000-000000000003',
    body_language: 'zh-Hant',
    target_post_id: id,
    target_revision_id: '00000000-0000-7000-8000-000000000004',
    target_sha256: digest,
    document_block_id: 'block-9',
    document_offset: 44,
    revision: '2',
  };
  expect(addressFromRow(row)).toEqual({
    catalogueId: id,
    publicationRevisionId: row.publication_revision_id,
    occurrenceId: row.occurrence_id,
    bodyLanguage: 'zh-Hant',
    targetPostId: id,
    targetRevisionId: row.target_revision_id,
    targetSha256: digest,
    documentPosition: { blockId: 'block-9', offset: 44 },
  });
  expect(addressFromRow({ ...row, body_language: null })).not.toHaveProperty('bodyLanguage');
  expect(() => addressFromRow({ ...row, document_offset: -1 })).toThrow(new ProblemError('dependency_unavailable'));
});

test('erasure and export hooks page owner-private checkpoints without granting read access', () => {
  expect(eraseSql).toContain('DELETE FROM library.hosted_reading');
  expect(eraseSql).toContain('LIMIT 100');
  expect(exportSql).toContain('library.hosted_reading');
  expect(exportSql).toContain('ORDER BY subject_id');
  expect(LIBRARY_EVENTS[HOSTED_READING_CHANGED_EVENT]).toBeDefined();
});

test('resume withholds bytes when current Access conceals the saved chapter and keeps the address', async () => {
  const address = addressFromRow({
    catalogue_id: id,
    publication_revision_id: id,
    occurrence_id: id,
    body_language: null,
    target_post_id: id,
    target_revision_id: id,
    target_sha256: digest,
    document_block_id: 'keep-me',
    document_offset: 8,
    revision: '1',
  });
  const port: HostedReadingPort = {
    async validateSelection() {
      return { ok: false, reason: 'unavailable' };
    },
    async readMetadata(_actor, saved) {
      return { availability: 'unavailable', occurrenceId: saved.occurrenceId, kind: 'chapter' };
    },
    async resolveExact(_actor, saved) {
      expect(saved).not.toHaveProperty('documentPosition');
      expect(saved.targetSha256).toBe(digest);
      return hostedReadingUnavailable(saved.occurrenceId, 'chapter');
    },
  };
  const resume = await port.resolveExact({ kind: 'anonymous' }, hostedChapterAddress(address), Date.now() + 1000);
  expect(resume).toEqual({ availability: 'unavailable', occurrenceId: id, kind: 'chapter' });
  expect(address.documentPosition).toEqual({ blockId: 'keep-me', offset: 8 });
});
