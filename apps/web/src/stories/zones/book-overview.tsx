import {
  PAGE_GLOBAL_CONTEXT,
  pickText,
  planReads,
  platformRegistry,
  profileDigest,
  resolveView,
  type CompositionDocument,
  type PresentationProfile,
  type SelectedContext,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import type { Release } from '@rezics/definitions';
import { SubjectPage, type SubjectPageData } from '../../features/pages/subject';
import { subjectPageMessages } from '../../features/pages/route-support';
import { projectReadingDocument } from '../../features/pages/reading-overview';
import definitions from '../../kernel/recorded/definitions-release.json';
import { classicSubjectRead } from '../../kernel/fixtures/classic-books';
import { reviewSubjectRead } from '../../kernel/fixtures/collection-showcase';
import { PageVisitBinding } from '../../subject/page-visit-binding';
import { zoneBookById } from '../../zones/previews/books-fixtures';
import type { SampleBookWork } from '../../zones/previews/books';

const type = 'schema:Book';
const profile = profileJson as PresentationProfile;
const release = definitions.release as Release;
const book = release.types[type]!;
const overview = resolveView(profile, { type, bases: book.bases }, 'overview');
if (!overview) throw new Error('The platform profile has no Book overview.');
const template = { scope: overview.scope, key: overview.key };

const visibleTypes = new Set([
  'SubjectHeader',
  'Summary',
  ...platformRegistry.components.filter(({ slots }) => slots?.length).map(({ type }) => type),
]);
const document = projectReadingDocument(overview.document, (node) => !visibleTypes.has(node.type));
const context: SelectedContext = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } };
const profileId = profileDigest(profile);

/** Supply the listed sample work to the application's released Book overview. */
export function sampleBookOverview(work: SampleBookWork, locale: string): SubjectPageData {
  const id = work.subjectId;
  const plan = planReads(platformRegistry, document as CompositionDocument, { subject: id, context });
  const read = reviewSubjectRead(id, locale, zoneBookById.get(id)) ?? classicSubjectRead(id, locale, context.id);
  return {
    subject: id,
    context,
    profile: profileId,
    template,
    document,
    reads: Object.fromEntries(
      Object.entries(plan.reads).flatMap(([key, input]) =>
        input.kind === 'subject' ? [[key, { status: 200, body: read }]] : [],
      ),
    ),
  };
}

export function SampleBookOverview({ work, locale }: { work: SampleBookWork; locale: string }) {
  return (
    <PageVisitBinding>
      <SubjectPage
        page={sampleBookOverview(work, locale)}
        locale={locale}
        messages={subjectPageMessages(locale)}
        typeLabel={pickText(book.labels, locale).text}
        renderJsonLd={false}
      />
    </PageVisitBinding>
  );
}
