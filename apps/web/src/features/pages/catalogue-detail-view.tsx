import {
  isCatalogueDetailViewDocument,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type View,
} from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { defaultReader, type Reader } from '../../subject/reader';
import { subjectViewHref } from '../../subject/subject-href';
import { gameRequirementsScope, readGameRequirementsWindow } from '../catalogue/game-requirements/read';
import { GameReleaseRequirements, GameRequirementsEditions } from '../catalogue/game-requirements/section';
import { composedSubjectRead } from '../catalogue/music-reader';
import { projectSoftwareReleaseHistory } from '../catalogue/software-releases/model';
import { SoftwareReleaseHistory } from '../catalogue/software-releases/view';
import { SubjectGalleryTab, type SubjectGalleryMessages } from '../catalogue/subject-gallery/view';
import { contextHref } from './context-navigation';
import { pageContext, type SubjectPageData } from './page-model';
import { subjectPageTitle } from './subject-page-summary';
import { subjectBody } from './subject-read';
import { withSubjectVisitReturn } from './subject-visit-navigation';

type DetailView = 'gallery' | 'requirements' | 'releases';

export function catalogueDetailView(page: SubjectPageData, view: View | undefined): DetailView | undefined {
  if (
    !page.account &&
    (view === 'gallery' || view === 'requirements' || view === 'releases') &&
    isCatalogueDetailViewDocument(page.document as CompositionDocument, view)
  )
    return view;
}

function relationWindow(page: SubjectPageData, id: string) {
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  const key = plan.nodes[id];
  const read = key ? plan.reads[key] : undefined;
  if (read?.kind !== 'links' || !key) return;
  return { limit: read.limit, result: page.reads[key] };
}

function galleryCopy(locale: string): SubjectGalleryMessages {
  const o = { locale: locale as never };
  const names = {
    image: m.subject_gallery_image({}, o),
    screenshot: m.subject_gallery_screenshot({}, o),
    video: m.subject_gallery_video({}, o),
    trailer: m.subject_gallery_trailer({}, o),
  };
  return {
    label: m.subject_gallery({}, o),
    choose: m.subject_gallery_choose({}, o),
    previous: m.subject_gallery_previous({}, o),
    next: m.subject_gallery_next({}, o),
    empty: m.subject_gallery_empty({}, o),
    loadVideo: m.subject_gallery_load({}, o),
    closeVideo: m.subject_gallery_close({}, o),
    loadingVideo: m.subject_gallery_loading({}, o),
    videoUnavailable: m.subject_gallery_failed({}, o),
    retry: m.subject_section_retry({}, o),
    watchOnYouTube: m.subject_gallery_watch_youtube({}, o),
    watchOnSource: (host) => m.subject_gallery_watch_source({ host }, o),
    entryTitle: (purpose, index) => m.subject_gallery_entry({ kind: names[purpose], index }, o),
    imageLabel: (purpose) => names[purpose],
  };
}

export function SubjectCatalogueDetail({
  page,
  view,
  locale,
  reader = defaultReader,
  currentHref,
  cursor,
  realm,
}: {
  page: SubjectPageData;
  view: DetailView;
  locale: string;
  reader?: Reader | undefined;
  currentHref?: string | undefined;
  cursor?: string | undefined;
  realm?: string | undefined;
}) {
  const body = subjectBody(page);
  const definitions = page.catalogue?.state === 'released' ? page.catalogue.definitions : undefined;
  const digest = page.catalogue?.digest;
  const o = { locale: locale as never };
  const unavailable = (label = m.release_fidelity_related_unavailable({}, o)) => <p role="status">{label}</p>;
  if (!body || !definitions || !digest) return unavailable();
  const { subject } = body;
  if (view === 'gallery') {
    return (
      <SubjectGalleryTab
        subject={subject}
        definitions={definitions}
        locale={locale}
        reader={reader}
        messages={galleryCopy(locale)}
      />
    );
  }
  if (view === 'requirements') {
    const copy = {
      title: m.subject_requirements({}, o),
      allPlatforms: m.subject_requirements_platforms({}, o),
      emptyRelease: m.subject_requirements_empty({}, o),
      chooseEdition: m.subject_requirements_choose_edition({}, o),
    };
    if (gameRequirementsScope(definitions, subject.type) === 'release') {
      return (
        <GameReleaseRequirements
          read={composedSubjectRead(body)}
          definitions={definitions}
          digest={digest}
          locale={locale}
          copy={copy}
          showHeading={false}
        />
      );
    }
    const result = relationWindow(page, 'requirements-releases')?.result;
    if (result?.status === 403 || result?.status === 404)
      return unavailable(m.release_fidelity_related_withheld({}, o));
    if (result?.status !== 200) return unavailable();
    const reading = readGameRequirementsWindow({
      read: composedSubjectRead(body),
      definitions,
      digest,
      locale,
      cursor,
      status: result.status,
      body: result.body,
    });
    if (!reading?.ok) return unavailable();
    return (
      <GameRequirementsEditions
        key={JSON.stringify([subject.id, subject.context, subject.revision, cursor, locale])}
        editions={reading.editions}
        locale={locale}
        copy={copy}
        releaseHref={(edition) =>
          withSubjectVisitReturn(
            contextHref(subjectViewHref(edition, locale, 'requirements'), realm),
            currentHref ?? '',
            locale,
          )
        }
      />
    );
  }
  const window = relationWindow(page, 'software-releases');
  const address = new URL(
    currentHref ??
      contextHref(
        subjectViewHref({ id: subject.id, label: subjectPageTitle(page, locale) }, locale, 'releases'),
        realm,
      ),
    'https://rezics.invalid',
  );
  address.searchParams.delete('cursor');
  address.searchParams.set('node', 'software-releases');
  return (
    <SoftwareReleaseHistory
      history={projectSoftwareReleaseHistory(window?.result?.body, {
        definitions,
        application: subject.id,
        status: window?.result?.status ?? 503,
        limit: window?.limit ?? 12,
        cursor,
      })}
      firstHref={`${address.pathname}${address.search}`}
      cursor={cursor}
      locale={locale}
      realm={realm}
    />
  );
}
