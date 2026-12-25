import type { Release } from '@rezics/definitions';
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { CoverSummary } from './contract/summaries.ts';
import type { Statement } from './item.ts';

export const artworkRoles = ['avatar', 'cover', 'icon', 'logo', 'banner', 'background', 'gallery'] as const;
type Role = (typeof artworkRoles)[number];
export type SubjectArtwork = { role: Role; cover: CoverSummary; zoom?: number };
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
const focusX = 'rezics:imageFocusX';
const focusY = 'rezics:imageFocusY';
const percentage = /^(100|[1-9]?[0-9])$/;

// One application-level batch fits the 256-key native Content and provenance limits,
// including one ordinary (possibly representative-edition) cover per requested Subject.
export const previewSubjectsLimit = 32;
export const artworkLimit = 7;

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
export function coverChoice(choices: readonly ArtworkChoice[]) {
  const candidates = choices.filter((choice) => choice.property === image && visible(choice));
  const selected = candidates.filter((candidate) => qualifier(candidate, purpose) === 'cover');
  const ordinary = selected.length
    ? selected
    : candidates.filter((candidate) => qualifier(candidate, purpose) === undefined);
  return ordinary.find(({ statement }) => statement.rank === 'preferred') ?? ordinary[0];
}

function focus(choice: ArtworkChoice, key: string) {
  const value = qualifier(choice, key);
  return value && percentage.test(value) ? Number(value) / 100 : undefined;
}

/** Only Global selections enter this function. A separate source and media check still applies. */
export function artworkChoices(
  release: Pick<Release, 'types' | 'properties'>,
  type: string,
  choices: readonly ArtworkChoice[],
  target?: ArtworkTarget,
) {
  const ordinary = coverChoice(choices);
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
      typeof statement.value.content !== 'string'
    )
      return [];
    const selected = qualifier(choice, purpose);
    if (
      selected !== undefined &&
      (!definition.qualifiers.includes(purpose) || !artworkRoles.some((role) => role === selected))
    )
      return [];
    const role = (selected ?? (choice === ordinary ? 'cover' : 'gallery')) as Role;
    const x = definition.qualifiers.includes(focusX) ? focus(choice, focusX) : undefined;
    const y = definition.qualifiers.includes(focusY) ? focus(choice, focusY) : undefined;
    const magnification = definition.qualifiers.includes('rezics:imageZoom')
      ? qualifier(choice, 'rezics:imageZoom')
      : undefined;
    const zoom = magnification && /^(300|[12][0-9]{2})$/.test(magnification) ? Number(magnification) : undefined;
    return [
      { id, property, role, media: statement.value.content, x, y, zoom, preferred: statement.rank === 'preferred' },
    ];
  });
  // The requested choice still has to pass the ordinary candidate, container and media checks.
  // Reserve a slot even on a miss, so a concealed selection cannot displace a visible alternative.
  const exact = target && 'statement' in target ? candidates.find((item) => item.id === target.statement) : undefined;
  const pinned = target && 'statement' in target;
  // Keep a first representative for each role before spending space on alternatives.
  const seen = new Set<Role>();
  const variants = new Set<string>();
  const first: typeof candidates = [];
  const more: typeof candidates = [];
  for (const item of candidates.sort((a, b) => Number(b.preferred) - Number(a.preferred))) {
    if (target && 'media' in target && item.media !== target.media) continue;
    const key = item.role + '/' + item.media;
    if (variants.has(key)) continue;
    variants.add(key);
    (seen.has(item.role) ? more : first).push(item);
    seen.add(item.role);
  }
  const alternatives = [...first, ...more].slice(0, pinned ? artworkLimit - 1 : artworkLimit);
  return exact
    ? [exact, ...alternatives.filter((item) => item.media !== exact.media || item.role !== exact.role)]
    : alternatives;
}
