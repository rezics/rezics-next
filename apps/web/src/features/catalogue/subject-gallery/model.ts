import type { Release } from '@rezics/definitions';
import { relationHasTargetSlot, statementRelationSlot } from '@rezics/definitions/contract';
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { GalleryEntry } from '@rezics/ui/gallery';
import type { Related, Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { isRecord, pageText, type Stmt } from '../../pages/shared';
import { roleOptions } from '../role-options';
import { canonicalMediaId } from '../subject-artwork/read';

const imageProperty = 'rezics:galleryImage';
export const videoProperty = 'rezics:galleryVideo';
const artworkProperty = 'rezics:galleryArtwork';
const spoiler = 'rezics:spoilerLevel';

const videoPurposes = roleOptions('rezics:galleryVideoPurpose')!;
type VideoPurpose = (typeof videoPurposes)[number];
export type GalleryPurpose = 'image' | 'screenshot' | 'video' | 'artwork' | VideoPurpose;
export const videoType = 'rezics:VideoWork';
export const artworkType = 'rezics:CreativeAsset';
export const watchProperty = 'rezics:watchUrl';
export type GalleryTarget = {
  id: string;
  type: typeof videoType | typeof artworkType;
  label: string;
};
type GalleryDefinitions = Pick<Release, 'types' | 'properties'>;
type GallerySubject = Pick<Subject, 'type' | 'statements'>;

export type SubjectGalleryEntry = (
  | (Omit<Extract<GalleryEntry, { kind: 'image' }>, 'title'> & { statement: Stmt; mediaId: string })
  | (Omit<Extract<GalleryEntry, { kind: 'work' }>, 'title'> & {
      target: GalleryTarget;
      placement?: { target: string; key?: string };
      purpose?: VideoPurpose;
      credit?: string;
    })
) & { title?: string; featured?: boolean };

export function admitsVideoPlacement(definitions: GalleryDefinitions | undefined, type: string) {
  const property = definitions?.properties[videoProperty];
  return !!(
    definitions?.types[type]?.properties.includes(videoProperty) &&
    property?.datatype === 'wikibase-item' &&
    property.targets?.includes(videoType) &&
    relationHasTargetSlot(videoProperty, property.relation)
  );
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 512) : '';
}

function qualifiers(statement: Stmt, property: string) {
  return statement.qualifiers.filter((qualifier) => qualifier.property.id === property);
}

export function visible(statement: Stmt, threshold: Reader['spoilerLevel']) {
  return qualifiers(statement, spoiler).every((qualifier) => {
    const level = qualifier.value.type === 'value' ? readNativeSpoilerLevel(qualifier.value.content) : null;
    return level !== null && Number(level) <= threshold;
  });
}

function caption(statement: Stmt, locale: string) {
  const labels = Object.create(null) as Record<string, string>;
  for (const { value } of qualifiers(statement, 'rezics:galleryCaption')) {
    if (value.type !== 'value' || !isRecord(value.content)) continue;
    const { language } = value.content;
    const caption = text(value.content.text);
    if (caption && typeof language === 'string' && !Object.hasOwn(labels, language)) labels[language] = caption;
  }
  const { text: title, lang } = pageText(labels, locale);
  return { ...(title ? { title } : {}), ...(lang ? { lang } : {}) };
}

function position(statement: Stmt) {
  const [qualifier] = qualifiers(statement, 'schema:position');
  const value = qualifier?.value.type === 'value' ? qualifier.value.content : undefined;
  return typeof value === 'string' && /^[1-9][0-9]{0,3}$/u.test(value) ? Number(value) : Infinity;
}

/** The active Subject type must admit the exact property, and the selected read must carry the concrete value. */
export function projectSubjectGallery({
  subject,
  related,
  definitions,
  reader,
  locale,
}: {
  subject: GallerySubject;
  related?: Related | undefined;
  definitions: GalleryDefinitions | undefined;
  reader: Reader;
  locale: string;
}): SubjectGalleryEntry[] {
  const properties = definitions?.types[subject.type]?.properties;
  if (!definitions || !properties) return [];
  const candidates: { entry: SubjectGalleryEntry; ordinal: number; priority: number }[] = [];
  for (const property of [imageProperty, videoProperty, artworkProperty]) {
    const datatype = property === imageProperty ? 'media' : 'wikibase-item';
    const definition = definitions.properties[property];
    if (!properties.includes(property) || definition?.datatype !== datatype) continue;
    for (const statement of (subject.statements[property] ?? []) as unknown as Stmt[]) {
      if (
        (statement.rank !== 'normal' && statement.rank !== 'preferred') ||
        statement.property.id !== property ||
        statement.property.data_type !== datatype ||
        statement.value.type !== 'value' ||
        !canonicalMediaId(statement.value.content) ||
        !visible(statement, reader.spoilerLevel)
      )
        continue;
      const content = statement.value.content;
      const base = {
        id: statement.id,
        ...caption(statement, locale),
        ...(statement.rank === 'preferred' && { featured: true }),
      };
      const order = { ordinal: position(statement), priority: statement.rank === 'preferred' ? 0 : 1 };
      if (property === imageProperty) {
        const purposes = qualifiers(statement, 'rezics:galleryImagePurpose');
        if (
          purposes.length &&
          (purposes.length !== 1 || purposes[0]?.value.type !== 'value' || purposes[0].value.content !== 'screenshot')
        )
          continue;
        candidates.push({
          ...order,
          entry: {
            ...base,
            kind: 'image',
            mediaId: content,
            statement,
            ...(purposes.length ? { purpose: 'screenshot' } : {}),
          },
        });
        continue;
      }
      // A caption or bare UUID never substitutes for the admitted, typed target.
      const target = related?.[content];
      const type = property === videoProperty ? videoType : artworkType;
      if (!target || target.type !== type || target.redirect || !definition.targets?.includes(type)) continue;
      const label = pageText(target.labels, locale).text;
      if (!label) continue;
      const purposes = qualifiers(statement, 'rezics:galleryVideoPurpose');
      const purpose = purposes[0]?.value.type === 'value' ? purposes[0].value.content : undefined;
      if (
        purposes.length &&
        (type !== videoType || purposes.length !== 1 || !videoPurposes.some((value) => value === purpose))
      )
        continue;
      const placement =
        type === videoType && definition.relation
          ? statementRelationSlot(property, definition.relation, statement, canonicalMediaId)
          : undefined;
      const [creditValue] = qualifiers(statement, 'rezics:galleryCredit');
      const credit = type === videoType && creditValue?.value.type === 'value' ? text(creditValue.value.content) : '';
      candidates.push({
        ...order,
        entry: {
          ...base,
          kind: 'work',
          medium: type === videoType ? 'video' : 'artwork',
          target: { id: content, type, label },
          ...(placement?.target && (!placement.key || canonicalMediaId(placement.key)) && { placement }),
          ...(purpose ? { purpose: purpose as VideoPurpose } : {}),
          ...(credit ? { credit } : {}),
        },
      });
    }
  }
  candidates.sort((a, b) => a.ordinal - b.ordinal || a.priority - b.priority || a.entry.id.localeCompare(b.entry.id));
  const seen = new Set<string>();
  return candidates
    .filter(({ entry }) => {
      // Repeated memberships are distinct occurrences, even for the same work.
      if (entry.kind === 'work') return true;
      if (seen.has(entry.mediaId)) return false;
      seen.add(entry.mediaId);
      return true;
    })
    .map(({ entry }) => entry);
}
