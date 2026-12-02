import type { Release } from '@rezics/definitions';
import { readNativeSpoilerLevel } from '@rezics/filter';
import { galleryVideoKey, parseGalleryVideo, type GalleryEntry } from '@rezics/ui/gallery';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { isRecord, pageText, webUrl, type Stmt } from '../../pages/shared';
import { canonicalMediaId } from '../subject-artwork/read';

const imageProperty = 'rezics:galleryImage';
const videoProperty = 'rezics:galleryVideo';
const spoiler = 'rezics:spoilerLevel';

export type GalleryPurpose = 'image' | 'screenshot' | 'video' | 'trailer';
type GalleryDefinitions = Pick<Release, 'types' | 'properties'>;
type GallerySubject = Pick<Subject, 'type' | 'statements'>;

export type SubjectGalleryEntry = (
  | (Omit<Extract<GalleryEntry, { kind: 'image' }>, 'title'> & { statement: Stmt; mediaId: string })
  | Omit<Extract<GalleryEntry, { kind: 'video' }>, 'title'>
) & { title?: string };

function text(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 512) : '';
}

function qualifiers(statement: Stmt, property: string) {
  return statement.qualifiers.filter((qualifier) => qualifier.property.id === property);
}

function visible(statement: Stmt, threshold: Reader['spoilerLevel']) {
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
  definitions,
  reader,
  locale,
}: {
  subject: GallerySubject;
  definitions: GalleryDefinitions | undefined;
  reader: Reader;
  locale: string;
}): SubjectGalleryEntry[] {
  const properties = definitions?.types[subject.type]?.properties;
  if (!definitions || !properties) return [];
  const candidates: { entry: SubjectGalleryEntry; ordinal: number; priority: number; source: string }[] = [];
  for (const [property, datatype, purposeProperty, purpose] of [
    [imageProperty, 'media', 'rezics:galleryImagePurpose', 'screenshot'],
    [videoProperty, 'url', 'rezics:galleryVideoPurpose', 'trailer'],
  ] as const) {
    const definition = definitions.properties[property];
    if (!properties.includes(property) || definition?.datatype !== datatype) continue;
    const statements = (subject.statements[property] ?? []) as unknown as Stmt[];
    for (const statement of statements) {
      if (
        (statement.rank !== 'normal' && statement.rank !== 'preferred') ||
        statement.property.id !== property ||
        statement.property.data_type !== datatype ||
        statement.value.type !== 'value' ||
        !visible(statement, reader.spoilerLevel)
      )
        continue;
      const purposes = qualifiers(statement, purposeProperty);
      if (
        purposes.length > 0 &&
        (purposes.length !== 1 || purposes[0]?.value.type !== 'value' || purposes[0].value.content !== purpose)
      )
        continue;
      const content = statement.value.content;
      const base = { id: statement.id, ...caption(statement, locale) };
      const ordinal = position(statement);
      const priority = statement.rank === 'preferred' ? 0 : 1;
      if (datatype === 'media' && canonicalMediaId(content)) {
        candidates.push({
          entry: { ...base, kind: 'image', mediaId: content, statement, ...(purposes.length ? { purpose } : {}) },
          ordinal,
          priority,
          source: content,
        });
      }
      if (datatype === 'url' && typeof content === 'string' && content.length <= 1500 && webUrl(content)) {
        const source = parseGalleryVideo(new URL(content));
        if (!source) continue;
        const [creditValue] = qualifiers(statement, 'rezics:galleryCredit');
        const credit = creditValue?.value.type === 'value' ? text(creditValue.value.content) : '';
        candidates.push({
          entry: {
            ...base,
            kind: 'video',
            source,
            ...(purposes.length ? { purpose } : {}),
            ...(credit ? { credit } : {}),
          },
          ordinal,
          priority,
          source: galleryVideoKey(source),
        });
      }
    }
  }
  candidates.sort((a, b) => a.ordinal - b.ordinal || a.priority - b.priority || a.entry.id.localeCompare(b.entry.id));
  const seen = new Set<string>();
  return candidates.flatMap(({ entry, source }) => {
    if (seen.has(source)) return [];
    seen.add(source);
    return [entry];
  });
}
