import { routeOf } from '../route/route.ts';
import { ProblemError } from '../http/problem-error.ts';
import { isHostedReadingBodyLanguage } from './hosted-reading-language.ts';
import {
  HOSTED_READING_POSITION_BLOCK_MAX,
  HOSTED_READING_POSITION_OFFSET_MAX,
  type HostedReadingAddress,
  type HostedProgressSource,
  type HostedReadingClearInput,
  type HostedReadingDocumentPosition,
  type HostedReadingSaveInput,
} from './contract/hosted-reading.ts';

const MAX_REVISION = 9_223_372_036_854_775_807n;
export const HOSTED_READING_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const HOSTED_READING_REVISION = /^(0|[1-9][0-9]{0,18})$/;
const DIGEST = /^[0-9a-f]{64}$/;

export type HostedReadingRow = Readonly<{
  catalogue_id: string;
  publication_revision_id: string;
  occurrence_id: string;
  body_language: string | null;
  target_post_id: string | null;
  target_document_id: string | null;
  target_revision_id: string;
  target_sha256: string;
  document_block_id: string | null;
  document_offset: number | null;
  revision: string;
}>;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function hostedReadingUuid(value: unknown): value is string {
  return typeof value === 'string' && HOSTED_READING_UUID.test(value);
}

function boundedPosition(value: Record<string, unknown>): value is HostedReadingDocumentPosition {
  return (
    typeof value.blockId === 'string' &&
    value.blockId.length >= 1 &&
    value.blockId.length <= HOSTED_READING_POSITION_BLOCK_MAX &&
    value.blockId.isWellFormed() &&
    !/[\u0000-\u001f\u007f]/.test(value.blockId) &&
    typeof value.offset === 'number' &&
    Number.isInteger(value.offset) &&
    value.offset >= 0 &&
    value.offset <= HOSTED_READING_POSITION_OFFSET_MAX
  );
}

export function hostedReadingPositionFromRow(
  blockId: string | null,
  offset: number | null,
): HostedReadingDocumentPosition | null {
  if (blockId === null && offset === null) return null;
  const position = { blockId, offset };
  if (!boundedPosition(position)) throw new ProblemError('dependency_unavailable');
  return position;
}

// A point read joins the optional saved address to its durable fence.
export function addressFromRow(
  row: { [K in keyof HostedReadingRow]: HostedReadingRow[K] | null },
): HostedReadingAddress {
  const chapter = validateHostedProgressSource(
    {
      catalogueId: row.catalogue_id,
      publicationRevisionId: row.publication_revision_id,
      occurrenceId: row.occurrence_id,
      ...(row.body_language === null ? {} : { bodyLanguage: row.body_language }),
      ...(row.target_post_id === null ? {} : { targetPostId: row.target_post_id }),
      ...(row.target_document_id === null ? {} : { targetDocumentId: row.target_document_id }),
      targetRevisionId: row.target_revision_id,
      targetSha256: row.target_sha256,
    },
    'dependency_unavailable',
  );
  return {
    ...chapter,
    documentPosition: hostedReadingPositionFromRow(row.document_block_id, row.document_offset),
  };
}

export function parseHostedReadingPosition(value: unknown): HostedReadingDocumentPosition | null {
  if (value === null || value === undefined) return null;
  if (!record(value)) throw new ProblemError('invalid_request');
  const keys = Object.keys(value);
  if (keys.length !== 2 || !keys.includes('blockId') || !keys.includes('offset') || !boundedPosition(value))
    throw new ProblemError('invalid_request');
  return { blockId: value.blockId, offset: value.offset };
}

export function validHostedDocumentAddress(
  address: Extract<HostedProgressSource, { targetDocumentId: string }>,
): boolean {
  const route = routeOf(address.catalogueId);
  return (
    route !== null &&
    address.targetDocumentId !== address.catalogueId &&
    routeOf(address.targetDocumentId) === route &&
    routeOf(address.targetRevisionId) === route &&
    routeOf(address.publicationRevisionId) === route &&
    routeOf(address.occurrenceId) === route
  );
}

export function validateHostedProgressSource(
  value: unknown,
  failure: 'invalid_request' | 'dependency_unavailable' = 'invalid_request',
): HostedProgressSource {
  if (!record(value)) throw new ProblemError(failure);
  const { catalogueId, publicationRevisionId, occurrenceId, bodyLanguage, targetRevisionId, targetSha256, ...source } =
    value;
  if (
    Object.keys(source).length !== 1 ||
    !hostedReadingUuid(catalogueId) ||
    !hostedReadingUuid(publicationRevisionId) ||
    !hostedReadingUuid(occurrenceId) ||
    (bodyLanguage !== undefined && !isHostedReadingBodyLanguage(bodyLanguage)) ||
    !hostedReadingUuid(targetRevisionId) ||
    typeof targetSha256 !== 'string' ||
    !DIGEST.test(targetSha256)
  )
    throw new ProblemError(failure);
  const common = {
    catalogueId,
    publicationRevisionId,
    occurrenceId,
    ...(bodyLanguage === undefined ? {} : { bodyLanguage }),
    targetRevisionId,
    targetSha256,
  };
  if (hostedReadingUuid(source.targetPostId)) return { ...common, targetPostId: source.targetPostId };
  const { targetDocumentId } = source;
  if (!hostedReadingUuid(targetDocumentId)) throw new ProblemError(failure);
  const document = { ...common, targetDocumentId };
  if (!validHostedDocumentAddress(document)) throw new ProblemError(failure);
  return document;
}

export function validateHostedReadingSave(value: unknown): HostedReadingSaveInput {
  if (!record(value)) throw new ProblemError('invalid_request');
  const { subjectId, documentPosition, expectedRevision, ...chapter } = value;
  if (
    !hostedReadingUuid(subjectId) ||
    typeof expectedRevision !== 'string' ||
    !HOSTED_READING_REVISION.test(expectedRevision) ||
    BigInt(expectedRevision) > MAX_REVISION
  )
    throw new ProblemError('invalid_request');
  return {
    subjectId,
    ...validateHostedProgressSource(chapter),
    documentPosition: parseHostedReadingPosition(documentPosition),
    expectedRevision,
  };
}

export function validateHostedReadingClear(value: unknown): HostedReadingClearInput {
  if (!record(value)) throw new ProblemError('invalid_request');
  const keys = Object.keys(value);
  if (
    keys.length !== 2 ||
    !hostedReadingUuid(value.subjectId) ||
    typeof value.expectedRevision !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(value.expectedRevision)
  )
    throw new ProblemError('invalid_request');
  if (BigInt(value.expectedRevision) > MAX_REVISION) throw new ProblemError('invalid_request');
  return { subjectId: value.subjectId, expectedRevision: value.expectedRevision };
}
