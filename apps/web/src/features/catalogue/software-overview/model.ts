import { originalLanguage } from '../../../subject/language';
import { defaultReader, type Reader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import type { subjectBody } from '../../pages/subject-read';
import { publicPublicationStatements } from '../../pages/subject-metadata';
import { bestRank, fieldLabel, pageText, webUrl, type Stmt } from '../../pages/shared';
import { isA } from '../release-fidelity/model';
import { canonicalMediaId } from '../subject-artwork/read';

const application = 'schema:SoftwareApplication';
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
  links: Field[];
  website: string | undefined;
};

/** Only ordinary application Subjects use the catalogue reader. Account and work/release views keep their owners. */
export function softwareOverviewReading(
  page: Pick<SubjectPageData, 'account' | 'catalogue'>,
  read: ComposedRead,
  locale: string,
  reader: Reader = defaultReader,
): SoftwareOverviewReading | undefined {
  if (page.account || read.account) return;
  const { subject, related, summary } = read;
  const catalogue = page.catalogue?.type === subject.type ? page.catalogue : undefined;
  const definitions = catalogue?.state === 'released' ? catalogue.definitions : undefined;
  const type = definitions?.types[subject.type];
  if (subject.type !== application) {
    if (!definitions || !type || !isA(definitions, subject.type, application)) return;
    if (
      ['schema:VideoGame', 'wd:Q689445', 'wd:Q20631656', 'wd:Q209163'].some((base) =>
        isA(definitions, subject.type, base),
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
    allowed(property, datatype) || (!type && subject.type === application);
  const media = baseField(image, 'media')
    ? bestRank(subject.statements[image] ?? []).filter(
        (statement) =>
          statement.property.id === image &&
          statement.property.data_type === 'media' &&
          statement.value.type === 'value' &&
          canonicalMediaId(statement.value.content) &&
          statement.value.content !== summary?.cover?.media,
      )
    : [];

  const field = (property: string): Field[] => {
    if (!baseField(property, 'url')) return [];
    const statements = publicPublicationStatements(subject, property, reader, locale).filter(
      (statement) => statement.property.id === property && statement.property.data_type === 'url',
    );
    return statements.length ? [{ property, label: label(property), statements }] : [];
  };
  const websites = field(url);
  const website = websites[0]?.statements[0]?.value;
  return {
    subject: subject.id,
    title: pageText(subject.labels, locale, original),
    description: pageText(subject.descriptions, locale, original),
    artwork: { property: image, label: label(image), statements: media },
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
