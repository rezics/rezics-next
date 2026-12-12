import type {
  HostedChapterAddress,
  HostedReadingAddress,
  HostedReadingResume,
} from '../library/contract/hosted-reading.ts';
import { routeOf } from '../route/route.ts';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import {
  HOSTED_READING_POSITION_BLOCK_MAX,
  HOSTED_READING_POSITION_OFFSET_MAX,
} from '../library/contract/hosted-reading.ts';

function digest(value: string): boolean {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

export function hostedReadingUnavailable(
  occurrenceId: string,
  kind: HostedReadingResume['kind'] = 'unknown',
): HostedReadingResume {
  return { availability: 'unavailable', occurrenceId, kind };
}

export function hostedReadingPositionIsBounded(position: HostedReadingAddress['documentPosition']): boolean {
  if (position === null) return true;
  return (
    typeof position === 'object' &&
    typeof position.blockId === 'string' &&
    position.blockId.length >= 1 &&
    position.blockId.length <= HOSTED_READING_POSITION_BLOCK_MAX &&
    position.blockId.isWellFormed() &&
    !/[\u0000-\u001f\u007f]/.test(position.blockId) &&
    Number.isInteger(position.offset) &&
    position.offset >= 0 &&
    position.offset <= HOSTED_READING_POSITION_OFFSET_MAX
  );
}

export function hostedChapterShape(selection: HostedChapterAddress): boolean {
  const route = routeOf(selection.catalogueId);
  return (
    route !== null &&
    routeOf(selection.publicationRevisionId) === route &&
    routeOf(selection.occurrenceId) === route &&
    ('targetDocumentId' in selection
      ? !('targetPostId' in selection) &&
        selection.targetDocumentId !== selection.catalogueId &&
        routeOf(selection.targetDocumentId) === route &&
        routeOf(selection.targetRevisionId) === route
      : routeOf(selection.targetPostId) !== null &&
        routeOf(selection.targetRevisionId) === routeOf(selection.targetPostId)) &&
    (selection.bodyLanguage === undefined ||
      (typeof selection.bodyLanguage === 'string' &&
        canonicalLanguageKey(selection.bodyLanguage) === selection.bodyLanguage)) &&
    digest(selection.targetSha256)
  );
}

export function hostedReadingSelectionShape(selection: HostedReadingAddress): boolean {
  return hostedChapterShape(selection) && hostedReadingPositionIsBounded(selection.documentPosition);
}
