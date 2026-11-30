import type { SubjectRead } from '@rezics/client';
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
import { coverSrc } from '../../media/cover-src';
import { PageVisitBinding } from '../../subject/page-visit-binding';
import type { SampleWork } from './sample-page';

export type SampleBookWork = SampleWork & { subjectId: string; coverMedia?: string };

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
export function sampleBookOverview(work: SampleBookWork): SubjectPageData {
  const { subjectId: id, title, summary, coverMedia } = work;
  const plan = planReads(platformRegistry, document as CompositionDocument, { subject: id, context });
  const read: SubjectRead = {
    subject: {
      id,
      type,
      revision: 1,
      release: definitions.digest,
      context: context.id,
      resolution: {},
      relationCounts: {},
      labels: { en: title },
      descriptions: { en: summary },
      aliases: {},
      statements: {},
      sourceRecords: [],
    },
    summary: {
      id,
      type,
      types: [type, ...book.bases],
      label: { value: title, language: 'en' },
      creativeWork: true,
      cover: coverMedia
        ? {
            media: coverMedia,
            width: 640,
            height: 896,
            variants: [
              { format: 'webp', width: 320 },
              { format: 'webp', width: 640 },
            ],
            placeholder: { thumbhash: '', color: '#293242' },
            focalPoint: null,
            credit: {
              rightsHolder: 'REZICS preview artwork',
              license: 'Unspecified',
              obligations: [],
              via: { name: 'Sample book illustration', url: coverSrc(coverMedia, 'webp', 640) },
            },
          }
        : null,
    },
    related: {},
    account: null,
  };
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
        page={sampleBookOverview(work)}
        locale={locale}
        messages={subjectPageMessages(locale)}
        typeLabel={pickText(book.labels, locale).text}
        renderJsonLd={false}
      />
    </PageVisitBinding>
  );
}
