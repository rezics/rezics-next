import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { originalLanguage } from '../../../subject/language';
import { defaultReader } from '../../../subject/reader-settings';
import { overviewHref } from '../../../subject/overview-href';
import type { SubjectPageData } from '../../pages/page-model';
import { fieldLabel, pageText } from '../../pages/reading-values';
import { subjectBody } from '../../pages/subject-read';
import { citationFields, editionCitation, type EditionCitationInput } from '../literary-reader/edition-citation';
import { literaryGrain } from '../literary-reader/selection';
import { sourceFact } from '../source-fields';
import { citationId, citationPath } from './address';
import { fits, fitsSource, line, type CitationIdentity, type CitationText } from './render';

type Reading = NonNullable<ReturnType<typeof subjectBody>>;
type Item = ReturnType<typeof editionCitation>;
export type Source = CitationText & {
  isbn?: string;
  csl?: ReturnType<typeof citationMetadata>;
  subjectType: string;
  sourcesHref: string;
  missing: { name: string; label: string }[];
  evidence: { label: string; supported: number; total: number }[];
};

/** The presence of edit advice alone says nothing about disclosure on this reading. */
export function publicCitationReading(page: SubjectPageData, read: Reading) {
  return (
    !page.account &&
    !read.account &&
    page.subject === read.subject.id &&
    !page.board &&
    !page.requestedRealm &&
    !page.requestedBoard &&
    page.requestedReader == null &&
    (page.requestedView ?? 'overview') === 'overview' &&
    (!page.viewer ||
      ('state' in page.viewer && page.viewer.state === 'anonymous' && page.viewer.context === PAGE_GLOBAL_CONTEXT)) &&
    read.subject.context === PAGE_GLOBAL_CONTEXT &&
    (!page.context || (page.context.id === PAGE_GLOBAL_CONTEXT && page.context.population.kind === 'global')) &&
    page.catalogue?.state === 'released' &&
    page.catalogue.type === read.subject.type &&
    !!page.catalogue.digest &&
    page.catalogue.digest === read.subject.release
  );
}

export function citationIdentity(
  { subject, locale, definitions }: EditionCitationInput,
  item: Item,
): CitationIdentity | undefined {
  const type = definitions.types[subject.type];
  if (!type || !citationId.test(subject.id) || !Number.isSafeInteger(subject.revision) || subject.revision < 1) return;
  const title = line(item?.title ?? pageText(subject.labels, locale, originalLanguage(subject)).text);
  if (!title || !fits(title)) return;
  const edition = item && literaryGrain(subject.type, definitions) === 'edition';
  return {
    id: subject.id,
    title,
    type: line(fieldLabel(pageText(type.labels, locale), locale).text),
    revision: subject.revision,
    path: citationPath(subject.id, edition ? undefined : locale),
  };
}

function propertyLabel({ definitions, locale }: EditionCitationInput, property: string) {
  return line(fieldLabel(pageText(definitions.properties[property]?.labels, locale), locale).text);
}

function recordingCitation(read: EditionCitationInput) {
  if (read.subject.type !== 'schema:MusicRecording') return;
  const fields = citationFields(read);
  const artists = fields.creditNames('schema:byArtist', read.locale);
  return {
    type: 'song' as const,
    performer: artists.length ? artists.map((literal) => ({ literal })) : undefined,
    issued: fields.published(),
  };
}

function citationMetadata(item: Item, recording: ReturnType<typeof recordingCitation>) {
  if (item) {
    // Cite already carries its checked identity and title in the same bounded projection.
    const { id: _id, title: _title, ...metadata } = item;
    return metadata;
  }
  // For other Subjects we can identify the catalogue page, without classifying the underlying work.
  return recording ?? { type: 'webpage' as const, 'container-title': 'REZICS' };
}

export function citationDetails(read: EditionCitationInput, item: Item, recording = recordingCitation(read)) {
  if (!item && !recording) return '';
  const credits = (['author', 'translator', 'illustrator', 'editor', 'contributor', 'byArtist'] as const).flatMap(
    (role) => {
      const property = `schema:${role}`;
      const names = (role === 'byArtist' ? recording?.performer : item?.[role])?.map(({ literal }) => literal);
      if (!names?.length) return [];
      const label = propertyLabel(read, property);
      return label ? [`${label} — ${names.join(', ')}`] : [];
    },
  );
  const date = item?.issued ?? recording?.issued;
  const issued = date?.['date-parts'][0]?.map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-');
  const tags = new Set(item?.custom.rezics.languageEvidence?.map(({ tag }) => tag));
  const publication = [
    item?.publisher,
    issued,
    tags.size ? [...tags].join(', ') : item?.language,
    item?.ISBN && `ISBN ${item.ISBN}`,
  ];
  const details = [credits.join(' · '), publication.filter(Boolean).join(' · ')].filter(Boolean).map(line).join('\n');
  return fits(details) ? details : null;
}

/** A count describes references on visible statements. A reference does not certify the underlying claim. */
export function projectSource(input: EditionCitationInput): Source | undefined {
  const item = editionCitation(input);
  const identity = citationIdentity(input, item);
  if (!identity) return;
  const { subject, definitions, related, locale } = input;
  const edition = literaryGrain(subject.type, definitions) === 'edition';
  const fields = citationFields(input);
  const recording = recordingCitation(input);
  const missing: Source['missing'] = [];
  const evidence: Source['evidence'] = [];
  const inspect = (name: string, present: boolean, expected = true) => {
    const property = `schema:${name}`;
    const definition = definitions.properties[property];
    const label = propertyLabel(input, property);
    if (!definition || !label) return;
    if (!present) {
      if (expected) missing.push({ name, label });
      return;
    }
    const facts = fields
      .statements(property, definition.datatype)
      .filter((row) => row.value.type === 'value')
      .flatMap((row) => sourceFact(row, related, (id) => pageText(definitions.properties[id]?.labels, locale), true));
    if (facts.length)
      evidence.push({
        label,
        supported: facts.filter((fact) => fact.citations.length > 0).length,
        total: facts.length,
      });
  };
  if (item) {
    for (const role of ['author', 'translator', 'illustrator', 'editor', 'contributor'] as const)
      inspect(role, !!item[role]?.length, role === 'author');
    inspect('publisher', !!item.publisher, edition);
    inspect('datePublished', !!item.issued);
    inspect('inLanguage', !!(item.language || item.custom.rezics.languageEvidence?.length));
    if (edition) inspect('isbn', !!item.ISBN);
  } else if (recording) {
    inspect('byArtist', !!recording.performer);
    inspect('datePublished', !!recording.issued);
  }
  const label = pageText(subject.labels, locale, originalLanguage(subject)).text || identity.title;
  const overview = overviewHref({ id: subject.id, label }, locale);
  const source = {
    ...identity,
    subjectType: subject.type,
    details: citationDetails(input, item, recording),
    ...(item?.ISBN ? { isbn: item.ISBN } : {}),
    sourcesHref: encodeURI(overview.href) + '/sources',
    missing,
    evidence,
  };
  const projected = { ...source, csl: citationMetadata(item, recording) };
  if (fitsSource(projected)) return projected;
  // Never trim credits to fit. Keep the existing text option when only the structured fields overflow.
  return fitsSource(source) ? source : undefined;
}

export function publicSource(page: SubjectPageData, expected: string, locale: string) {
  const read = subjectBody(page);
  const descriptor = page.catalogue;
  if (
    !read ||
    read.subject.id !== expected ||
    !publicCitationReading(page, read) ||
    !descriptor?.definitions ||
    !descriptor.digest
  )
    return;
  return projectSource({
    ...read,
    definitions: descriptor.definitions,
    digest: descriptor.digest,
    directions: descriptor.directions,
    reader: defaultReader,
    locale,
  });
}
