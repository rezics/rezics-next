import { validCoverCrop } from '../../media/cover-crop';
import type { SubjectSummary } from '../../media/summary';
import { hasUuidShape, isRecord } from './reading-values';

export function nativeType(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

export function nativeId(value: unknown): value is string {
  return typeof value === 'string' && hasUuidShape(value);
}

export function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export function nativeLabels(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((label) => typeof label === 'string');
}

function nativeCover(value: unknown): value is NonNullable<Exclude<SubjectSummary, null>['cover']> {
  if (
    !isRecord(value) ||
    !nativeId(value.media) ||
    !validCoverCrop(value) ||
    !positiveInteger(value.width) ||
    !positiveInteger(value.height) ||
    !isRecord(value.placeholder) ||
    typeof value.placeholder.thumbhash !== 'string' ||
    typeof value.placeholder.color !== 'string' ||
    !Array.isArray(value.variants) ||
    !value.variants.every(
      (variant) =>
        isRecord(variant) && (variant.format === 'avif' || variant.format === 'webp') && positiveInteger(variant.width),
    ) ||
    !(
      value.focalPoint === null ||
      (isRecord(value.focalPoint) &&
        typeof value.focalPoint.x === 'number' &&
        Number.isFinite(value.focalPoint.x) &&
        typeof value.focalPoint.y === 'number' &&
        Number.isFinite(value.focalPoint.y))
    ) ||
    !isRecord(value.credit) ||
    typeof value.credit.rightsHolder !== 'string' ||
    !isRecord(value.credit.via) ||
    typeof value.credit.via.name !== 'string' ||
    typeof value.credit.via.url !== 'string' ||
    typeof value.credit.license !== 'string' ||
    !Array.isArray(value.credit.obligations) ||
    !value.credit.obligations.every((obligation) => typeof obligation === 'string')
  )
    return false;
  return true;
}

/** Member rows bind the summary by id. A typed list also checks the row type. */
export function listSummaryForId(value: unknown, id: string): value is Exclude<SubjectSummary, null> {
  return (
    isRecord(value) &&
    nativeId(value.id) &&
    value.id.toLowerCase() === id.toLowerCase() &&
    nativeType(value.type) &&
    Array.isArray(value.types) &&
    value.types.every(nativeType) &&
    value.types.includes(value.type) &&
    (value.label === null ||
      (isRecord(value.label) && typeof value.label.value === 'string' && typeof value.label.language === 'string')) &&
    (value.description === undefined ||
      (isRecord(value.description) &&
        typeof value.description.value === 'string' &&
        typeof value.description.language === 'string')) &&
    typeof value.creativeWork === 'boolean' &&
    (value.cover === null || nativeCover(value.cover))
  );
}
