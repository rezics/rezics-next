import { expect, test } from 'bun:test';
import { libraryCommandReceiptDigest } from '../../src/library/command-receipt-digest.ts';
import { matchesHostedReadingReceipt } from '../../src/library/hosted-reading-history.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import {
  addressFromRow,
  hostedReadingPositionFromRow,
  parseHostedReadingPosition,
  validateHostedReadingClear,
  validateHostedReadingSave,
  validateHostedProgressSource,
  type HostedReadingRow,
} from '../../src/library/hosted-reading-validate.ts';
import {
  HOSTED_READING_CHANGED_EVENT,
  hostedChapterAddress,
  sameHostedChapter,
  matchesHostedReadingTarget,
  HOSTED_READING_POSITION_OFFSET_MAX,
  type HostedReadingPort,
} from '../../src/library/contract/hosted-reading.ts';
import { strict } from '../../src/library/collection-schema-validation.ts';
import { hostedChapterAddressSchema, hostedPassageAddress } from '../../src/library/hosted-reading-schema.ts';
import {
  normalizeHostedBookResumeAddress,
  resolveHostedBookResumeIdentity,
} from '../../src/library/hosted-book-resume-identity.ts';
import {
  hostedChapterShape,
  hostedReadingUnavailable,
  hostedReadingSelectionShape,
} from '../../src/content/hosted-reading-shape.ts';
import { LIBRARY_EVENTS } from '../../src/library/events.ts';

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
    documentPosition: { blockId: 'opening', offset: 0 as const },
    expectedRevision: '0',
    ...overrides,
  };
}

test('save input keeps exact identities and optional bounded position', () => {
  const parsed = validateHostedReadingSave(saveBody());
  expect(parsed.documentPosition).toEqual({ blockId: 'opening', offset: 0 });
  expect(parsed.expectedRevision).toBe('0');
  for (const expectedRevision of [null, undefined, 0, '00', '-1', '9223372036854775808'])
    expect(() => validateHostedReadingSave(saveBody({ expectedRevision }))).toThrow(ProblemError);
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

test('hosted reading history binds a delegated save and the exact consumed restore episode', () => {
  const actorId = '00000000-0000-7000-8000-000000000002';
  const principal = { kind: 'account' as const, id: actorId };
  const mobile = { clientId: 'reader-mobile', requestedBy: null };
  const delegated = { ...mobile, requestedBy: `urn:rezics:request:${id}:${crypto.randomUUID()}` };
  const save = 'library.hosted_reading.save';
  const input = validateHostedReadingSave(saveBody({ expectedRevision: '9007199254740992' }));
  const { subjectId, expectedRevision, ...address } = input;
  const revision = (BigInt(expectedRevision) + 1n).toString();
  const saved = { subjectId, revision, address };
  const digest = libraryCommandReceiptDigest({ principal, basis: delegated }, save, input);
  expect(matchesHostedReadingReceipt(save, actorId, delegated, subjectId, revision, saved, digest)).toBeTrue();
  expect(matchesHostedReadingReceipt(save, actorId, mobile, subjectId, revision, saved, digest)).toBeFalse();
  expect(matchesHostedReadingReceipt(save, actorId, delegated, subjectId, expectedRevision, saved, digest)).toBeFalse();

  const restore = 'library.hosted_reading.restore';
  const deletionId = crypto.randomUUID();
  const receipt = { restored: true, deletionId };
  const original = libraryCommandReceiptDigest(
    { principal, basis: mobile },
    restore,
    { kind: 'library_hosted_reading', id: subjectId, deletionId },
  );
  expect(matchesHostedReadingReceipt(restore, actorId, mobile, subjectId, '3', receipt, original)).toBeTrue();
  const wrongEpisode = { ...receipt, deletionId: crypto.randomUUID() };
  expect(matchesHostedReadingReceipt(restore, actorId, mobile, subjectId, '3', wrongEpisode, original)).toBeFalse();
});

test('stored rows round-trip the exact address without substituting a later publication', () => {
  const row: HostedReadingRow = {
    catalogue_id: id,
    publication_revision_id: '00000000-0000-7000-8000-000000000002',
    occurrence_id: '00000000-0000-7000-8000-000000000003',
    body_language: 'zh-Hant',
    target_post_id: id,
    target_document_id: null,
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
  const target_document_id = '00000000-0000-7000-8000-000000000005';
  const manuscript = { ...row, target_post_id: null, target_document_id };
  const address = addressFromRow(manuscript);
  expect(address.targetDocumentId).toBe(target_document_id);
  expect(address).not.toHaveProperty('targetPostId');
  expect(address.documentPosition).toEqual({ blockId: 'block-9', offset: 44 });
  for (const corrupt of [
    { ...row, target_document_id },
    { ...row, target_post_id: null },
    { ...manuscript, target_document_id: id },
    { ...manuscript, target_sha256: '' },
  ])
    expect(() => addressFromRow(corrupt)).toThrow(new ProblemError('dependency_unavailable'));
  expect(addressFromRow({ ...row, body_language: null })).not.toHaveProperty('bodyLanguage');
  expect(() => addressFromRow({ ...row, document_offset: -1 })).toThrow(new ProblemError('dependency_unavailable'));
});

test('Library registers checkpoint changes', () => {
  expect(LIBRARY_EVENTS[HOSTED_READING_CHANGED_EVENT]).toBeDefined();
});

test('resume withholds bytes when current Access conceals the saved chapter and keeps the address', async () => {
  const address = addressFromRow({
    catalogue_id: id,
    publication_revision_id: id,
    occurrence_id: id,
    body_language: null,
    target_post_id: id,
    target_document_id: null,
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

test('checkpoint, Progress and passage addresses require exactly one complete chapter identity', () => {
  const sourceId = '00000000-0000-7000-8000-000000000006';
  const { subjectId, documentPosition, expectedRevision, targetPostId: _post, ...base } = saveBody();
  const document = { ...base, targetDocumentId: sourceId };
  const post = { ...base, targetPostId: sourceId };
  const chapterSchema = strict(hostedChapterAddressSchema({}))['~standard'];
  const passageSchema = strict(hostedPassageAddress())['~standard'];
  for (const source of [document, post]) {
    const address = { ...source, documentPosition };
    const save = { ...address, subjectId, expectedRevision };
    expect(chapterSchema.validate(source)).toEqual({ value: source });
    expect(passageSchema.validate(address)).toEqual({ value: address });
    expect(hostedChapterAddress(validateHostedReadingSave(save))).toStrictEqual(source);
    expect(validateHostedProgressSource(source)).toStrictEqual(source);
    expect(hostedChapterShape(source)).toBe(true);
    expect(hostedReadingSelectionShape(address)).toBe(true);
    expect(() => validateHostedProgressSource(address)).toThrow(ProblemError);
  }
  expect(sameHostedChapter(document, post)).toBe(false);
  const { targetSha256: _digest, ...withoutDigest } = document;
  const { targetRevisionId: _revision, ...withoutRevision } = document;
  for (const source of [
    base,
    { ...post, ...document },
    { ...document, targetPostId: null },
    withoutDigest,
    withoutRevision,
  ]) {
    const address = { ...source, documentPosition };
    expect(chapterSchema.validate(source)).toHaveProperty('issues');
    expect(passageSchema.validate(address)).toHaveProperty('issues');
    expect(() => validateHostedProgressSource(source)).toThrow(ProblemError);
    expect(() => validateHostedReadingSave({ ...address, expectedRevision, subjectId })).toThrow(ProblemError);
  }
  for (const targetDocumentId of [id, '00000000-0000-7000-8000-000100000001']) {
    const bad = { ...document, targetDocumentId };
    expect(() => validateHostedProgressSource(bad)).toThrow(ProblemError);
    expect(hostedReadingSelectionShape({ ...bad, documentPosition })).toBe(false);
  }
});

test('the same document, revision and digest in a different catalogue cannot disclose a chapter', () => {
  const documentId = '00000000-0000-7000-8000-000000000007';
  const other = '00000000-0000-7000-8000-000000000008';
  const { targetPostId: _post, ...base } = saveBody();
  const chapter = { ...base, targetDocumentId: documentId };
  const target = { catalogueId: id, documentId, revisionId: id, sha256: digest };
  expect(matchesHostedReadingTarget(chapter, target)).toBe(true);
  expect(matchesHostedReadingTarget(chapter, { ...target, catalogueId: other })).toBe(false);
  expect(matchesHostedReadingTarget(chapter, { ...target, documentId: other })).toBe(false);
  expect(matchesHostedReadingTarget(chapter, { ...target, threadId: id, postId: documentId })).toBe(false);
  expect(
    matchesHostedReadingTarget(chapter, { threadId: id, postId: documentId, revisionId: id, sha256: digest }),
  ).toBe(false);

  const { catalogueId, ...body } = target;
  const publication = { id: catalogueId, structureRevisionId: other, releaseRevisionId: id };
  const selection = { occurrenceId: id, body };
  const expected = { kind: 'chapter' as const, publication, selection };
  expect(normalizeHostedBookResumeAddress(expected)).toEqual(expected);
  expect(
    normalizeHostedBookResumeAddress({
      ...expected,
      selection: { ...selection, body: { ...body, postId: documentId } },
    }),
  ).toBeNull();
  const resolve = (selected: unknown) =>
    resolveHostedBookResumeIdentity(expected, {
      kind: 'publication',
      catalogueId,
      revisionId: id,
      sourceRevisionId: other,
      occurrence: { occurrenceId: id, availability: 'available', kind: 'chapter', target: selected },
      document: { encoding: 'base64', sha256: digest },
    });
  expect(resolve(target)).toEqual({ state: 'available', address: expected });
  expect(resolve({ ...target, catalogueId: other })).toEqual({ state: 'changed' });
  expect(resolve({ ...target, threadId: id })).toEqual({ state: 'changed' });
  expect(resolve({ threadId: id, postId: documentId, revisionId: id, sha256: digest })).toEqual({ state: 'changed' });
});
