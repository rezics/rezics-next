import { artworkRoles, type ArtworkRole } from '@rezics/composition/display';
import type { Release } from '@rezics/definitions';
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { CoverSummary } from './contract/summaries.ts';
import type { Statement } from './item.ts';

export { artworkRoles };
export type SubjectArtwork = { role: ArtworkRole; cover: CoverSummary & { statement: string } };
export type SubjectPreviewDetails = { typeLabel: string; artwork: SubjectArtwork[] };
/** An editor addresses an existing statement. A proposal contains only the proposed value. */
export type ArtworkTarget = { statement: string } | { media: string };

export type ArtworkChoice = {
  property: string;
  id: string;
  statement: Pick<Statement, 'rank' | 'value'> & {
    qualifiers?: { property: string; value: Statement['value'] }[];
  };
};

const image = 'schema:image';
const gallery = 'rezics:galleryImage';

export function isArtworkProperty(property: unknown): boolean {
  return property === image || property === gallery;
}

const purpose = 'rezics:imageRole';
const aspectRatio = 'rezics:imageAspectRatio';
const focusX = 'rezics:imageFocusX';
const focusY = 'rezics:imageFocusY';
const percentage = /^(100|[1-9]?[0-9])$/;

// Keep all adopted image crops addressable even when a gallery is much larger.
// Content and candidate provenance are checked in native batches of at most 256 keys.
export const previewSubjectsLimit = 32;
const imageLimit = 32;
const galleryLimit = 7;
export const artworkLimit = imageLimit + galleryLimit;

function qualifier(choice: ArtworkChoice, property: string) {
  const matches = choice.statement.qualifiers?.filter((part) => part.property === property);
  if (!matches?.length) return undefined;
  const value = matches.length === 1 ? matches[0]!.value : null;
  return value?.type === 'value' && typeof value.content === 'string' ? value.content : null;
}

function visible({ statement }: ArtworkChoice) {
  return (
    statement.rank !== 'deprecated' &&
    !statement.qualifiers?.some(
      (part) =>
        part.property === 'rezics:spoilerLevel' &&
        (part.value.type !== 'value' || readNativeSpoilerLevel(part.value.content) !== '0'),
    )
  );
}

/** A tagged avatar or banner cannot accidentally replace the catalogue cover. */
export function coverChoices(choices: readonly ArtworkChoice[]) {
  return choices.filter((choice) => {
    if (choice.property !== image || !visible(choice) || choice.statement.value.type !== 'value') return false;
    const role = qualifier(choice, purpose);
    return (role === undefined || role === 'cover') && typeof choice.statement.value.content === 'string';
  });
}

function focus(choice: ArtworkChoice, key: string) {
  const value = qualifier(choice, key);
  return value && percentage.test(value) ? Number(value) / 100 : undefined;
}

export function imageRatio(value: string | undefined | null) {
  if (!value || !/^([1-9]|[1-5][0-9]|6[0-4]):([1-9]|[1-5][0-9]|6[0-4])$/.test(value)) return;
  const [width, height] = value.split(':').map(Number);
  return width! / height!;
}

/** Only Global selections enter this function. A separate source and media check still applies. */
export function artworkChoices(
  release: Pick<Release, 'types' | 'properties'>,
  type: string,
  choices: readonly ArtworkChoice[],
  target?: ArtworkTarget,
) {
  const candidates = choices.flatMap((choice) => {
    const { property, statement, id } = choice;
    if (!isArtworkProperty(property)) return [];
    const definition = release.properties[property];
    if (
      !release.types[type]?.properties.includes(property) ||
      definition?.datatype !== 'media' ||
      definition.disclosure ||
      !visible(choice) ||
      statement.value.type !== 'value' ||
      typeof statement.value.content !== 'string' ||
      (target && 'media' in target && statement.value.content !== target.media)
    )
      return [];
    const selected = qualifier(choice, purpose);
    if (
      selected !== undefined &&
      (!definition.qualifiers.includes(purpose) || !artworkRoles.some((role) => role === selected))
    )
      return [];
    const role = (selected ?? (property === image ? 'cover' : 'gallery')) as ArtworkRole;
    const ratio = definition.qualifiers.includes(aspectRatio) ? imageRatio(qualifier(choice, aspectRatio)) : undefined;
    const x = definition.qualifiers.includes(focusX) ? focus(choice, focusX) : undefined;
    const y = definition.qualifiers.includes(focusY) ? focus(choice, focusY) : undefined;
    const magnification = definition.qualifiers.includes('rezics:imageZoom')
      ? qualifier(choice, 'rezics:imageZoom')
      : undefined;
    const zoom = magnification && /^(300|[12][0-9]{2})$/.test(magnification) ? Number(magnification) : undefined;
    return [
      {
        id,
        property,
        role,
        media: statement.value.content,
        x,
        y,
        zoom,
        ratio,
        preferred: statement.rank === 'preferred',
        explicit: selected !== undefined,
      },
    ];
  });
  // Preserve adopted order on ties. Distinct statements can use the same file, frame and role.
  candidates.sort((a, b) => Number(b.preferred) - Number(a.preferred) || Number(b.explicit) - Number(a.explicit));
  const images = candidates.filter((item) => item.property === image).slice(0, imageLimit);
  const entries = candidates.filter((item) => item.property === gallery);
  // Reserve the targeted gallery slot even on a miss so a hidden image cannot displace a visible alternative.
  const pinned = target && 'statement' in target;
  const exact = pinned && entries.find((item) => item.id === target.statement);
  const alternatives = entries.slice(0, pinned ? galleryLimit - 1 : galleryLimit);
  return [...images, ...(exact ? [exact] : []), ...alternatives.filter((item) => item !== exact)];
}

export function applyArtworkCrop(
  { role, id, ratio, x, y, zoom }: ReturnType<typeof artworkChoices>[number],
  original: CoverSummary,
): SubjectArtwork {
  const focalPoint =
    x === undefined && y === undefined
      ? original.focalPoint
      : { x: x ?? original.focalPoint?.x ?? 0.5, y: y ?? original.focalPoint?.y ?? (role === 'avatar' ? 0 : 0.5) };
  return {
    role,
    cover: { ...original, statement: id, focalPoint, ...(ratio && { aspectRatio: ratio }), ...(zoom && { zoom }) },
  };
}
