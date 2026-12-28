import { originalLanguage } from '../../../subject/language';
import { defaultReader, type Reader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import type { subjectBody } from '../../pages/subject-read';
import { publicPublicationStatements } from '../../pages/publication-statements';
import { bestRank, fieldLabel, pageText, webUrl, type Stmt } from '../../pages/shared';
import { typeExtends } from '@rezics/definitions/contract';
import { timePresentation } from '../../../subject/time-presentation';
import { projectSoftwareFacts, softwareApplicationType } from '../software-releases/model';
import { projectSubjectGallery } from '../subject-gallery/model';
import { canonicalMediaId } from '../subject-artwork/read';

const image = 'schema:image';
const url = 'schema:url';
const sameAs = 'schema:sameAs';

type ComposedRead = NonNullable<ReturnType<typeof subjectBody>>;
type Text = ReturnType<typeof pageText>;
type Field = { property: string; label: Text; statements: Stmt[] };

export type SoftwareOverviewReading = {
  subject: string;
  title: Text;
  description: Text;
  artwork: Field;
  gallery?: {
    subject: ComposedRead['subject'];
    related: ComposedRead['related'];
    definitions: NonNullable<SubjectPageData['catalogue']>['definitions'];
  };
  links: Field[];
  quickFacts: { label: Text; value: string; dateTime?: string; dateValue?: unknown }[];
  website: string | undefined;
};

/** Only ordinary application Subjects use the catalogue reader. Account and work/release views keep their owners. */
export function softwareOverviewReading(
  page: Pick<SubjectPageData, 'account' | 'catalogue' | 'softwareCurrent'>,
  read: ComposedRead,
  locale: string,
  reader: Reader = defaultReader,
): SoftwareOverviewReading | undefined {
  if (page.account || read.account) return;
  const { subject, related, summary } = read;
  const catalogue = page.catalogue?.type === subject.type ? page.catalogue : undefined;
  const definitions = catalogue?.state === 'released' ? catalogue.definitions : undefined;
  const type = definitions?.types[subject.type];
  if (subject.type !== softwareApplicationType) {
    if (!definitions || !type || !typeExtends(definitions, subject.type, softwareApplicationType)) return;
    if (
      ['schema:VideoGame', 'wd:Q689445', 'wd:Q20631656', 'wd:Q209163'].some((base) =>
        typeExtends(definitions, subject.type, base),
      )
    )
      return;
  }

  const original = originalLanguage(subject);
  const label = (property: string) =>
    fieldLabel(pageText(definitions?.properties[property]?.labels ?? related[property]?.labels, locale), locale);
  const allowed = (property: string, datatype: string) =>
    !!type && type.properties.includes(property) && definitions?.properties[property]?.datatype === datatype;
  // If labels are unavailable, the exact base type still has the existing standard image and URL projections.
  const baseField = (property: string, datatype: string) =>
    allowed(property, datatype) || (!type && subject.type === softwareApplicationType);
  const galleryImages = projectSubjectGallery({ subject, related, definitions, reader, locale }).filter(
    (entry) => entry.kind === 'image' || entry.medium === 'artwork',
  );
  const mediaIds = new Set(galleryImages.flatMap((entry) => (entry.kind === 'image' ? [entry.mediaId] : [])));
  const media = baseField(image, 'media')
    ? bestRank(subject.statements[image] ?? []).filter(
        (statement) =>
          statement.property.id === image &&
          statement.property.data_type === 'media' &&
          statement.value.type === 'value' &&
          canonicalMediaId(statement.value.content) &&
          statement.value.content !== summary?.cover?.media &&
          !mediaIds.has(statement.value.content),
      )
    : [];

  const field = (property: string): Field[] => {
    if (!baseField(property, 'url')) return [];
    const statements = publicPublicationStatements(subject, property, reader, locale).filter(
      (statement) => statement.property.id === property && statement.property.data_type === 'url',
    );
    return statements.length ? [{ property, label: label(property), statements }] : [];
  };
  const fields = definitions ? projectSoftwareFacts(read, definitions, locale) : undefined;
  const current = page.softwareCurrent?.state === 'current' ? page.softwareCurrent : undefined;
  const licenses = fields?.licenses.filter((license) => license.sources.length);
  const license = licenses?.length === 1 ? licenses[0]?.value : undefined;
  const date = current?.date?.value;
  const published = date?.type === 'value' ? timePresentation(date.content, locale) : undefined;
  const quickFacts: SoftwareOverviewReading['quickFacts'] = [];
  if (
    fields?.labels.version.text &&
    current?.version?.value.type === 'value' &&
    typeof current.version.value.content === 'string'
  ) {
    quickFacts.push({
      label: { ...fields.labels.version, lang: fields.labels.version.lang ?? undefined },
      value: current.version.value.content,
    });
  }
  if (
    date?.type === 'value' &&
    fields?.labels.date.text &&
    published?.state === 'supported' &&
    published.structuredDate
  ) {
    quickFacts.push({
      label: { ...fields.labels.date, lang: fields.labels.date.lang ?? undefined },
      value: published.text,
      dateTime: published.structuredDate,
      dateValue: date.content,
    });
  }
  if (fields?.labels.license.text && license?.type === 'value' && typeof license.content === 'string') {
    quickFacts.push({
      label: { ...fields.labels.license, lang: fields.labels.license.lang ?? undefined },
      value: license.content,
    });
  }
  const websites = field(url);
  const website = websites[0]?.statements[0]?.value;
  return {
    subject: subject.id,
    title: pageText(subject.labels, locale, original),
    description: pageText(subject.descriptions, locale, original),
    artwork: { property: image, label: label(image), statements: media },
    ...(galleryImages.length ? { gallery: { subject, related, definitions } } : {}),
    quickFacts,
    links: [...websites, ...field(sameAs)],
    website:
      websites[0]?.statements.length === 1 &&
      website?.type === 'value' &&
      typeof website.content === 'string' &&
      webUrl(website.content)
        ? website.content
        : undefined,
  };
}
