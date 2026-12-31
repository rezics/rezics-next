import type { Release } from '@rezics/definitions';
import { Gallery, type GalleryEntry, type GalleryMessages } from '@rezics/ui/gallery';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter, useLocation } from '@tanstack/react-router';
import { VideoPosterTile } from '../../../video/summary';
import { galleryItemHref } from './placement';
import { useGallerySelection } from './return';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StatementCorrectionLink } from '../statement-editor-link';
import { CopyLink } from '../../../media/copy-link';
import { canonicalMediaId } from '../subject-artwork/read';
import { m } from '../../../paraglide/messages.js';
import type { Related, Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { DocumentImageGallery } from '../../../threads/document-image-gallery';
import { pageText } from '../../pages/shared';
import { SubjectArtworkSession } from '../subject-artwork/session';
import { SubjectArtwork, SubjectArtworkBoundary, useArtworkVisit } from '../subject-artwork/view';
import { admitsVideoPlacement, projectSubjectGallery, type GalleryPurpose, type SubjectGalleryEntry } from './model';
import { AddGalleryVideo, GalleryTools, StudioVideoLink } from './contribute';
import { candidateContext } from '../candidate-context';
import { OverviewContext } from '../../pages/overview-context';
import { GalleryMember } from './member';
import { GalleryThumbnail } from './thumbnail';
import style from './gallery.module.css';

export { galleryItemHref };

export type SubjectGalleryMessages = GalleryMessages & {
  entryTitle: (purpose: GalleryPurpose, index: number) => string;
  imageLabel: (purpose: 'image' | 'screenshot') => string;
};

type SubjectGalleryProps = {
  subject: Subject;
  related?: Related | undefined;
  realm?: string | undefined;
  definitions: Pick<Release, 'types' | 'properties'> | undefined;
  locale: string;
  reader: Reader;
  messages: SubjectGalleryMessages;
  previewSelectedImage?: boolean;
  carousel?: boolean;
  browse?: boolean;
  section?: (id: string, gallery: ReactNode) => ReactNode;
  target?: string | undefined;
  galleryHref?: string | undefined;
};

export function SubjectGalleryTab(props: SubjectGalleryProps) {
  return (
    <SubjectArtworkSession locale={props.locale}>
      <SubjectGallery
        key={props.target}
        {...props}
        previewSelectedImage={props.reader.suitability === 'show'}
        browse={props.reader.suitability === 'show'}
      />
    </SubjectArtworkSession>
  );
}

/** The surrounding lead can render its cover when no media is admitted for this reader. */
export function subjectGalleryFilmstrip(
  props: Omit<SubjectGalleryProps, 'carousel' | 'previewSelectedImage'>,
  captionAction: (id: string) => ReactNode,
) {
  const admitted = projectSubjectGallery(props);
  if (!admitted.length) return null;
  return (
    <div className={style.filmstrip}>
      <GalleryBoundary {...props} admitted={admitted} previewSelectedImage filmstrip={{ captionAction }} />
    </div>
  );
}

export function SubjectGallery(props: SubjectGalleryProps) {
  const admitted = projectSubjectGallery(props);
  return <GalleryBoundary {...props} admitted={admitted} />;
}

type AdmittedGallery = SubjectGalleryProps & {
  admitted: SubjectGalleryEntry[];
  filmstrip?: { captionAction: (id: string) => ReactNode };
};

export function GalleryBoundary(props: AdmittedGallery) {
  const router = useRouter({ warn: false });
  return router && (props.section || props.filmstrip || props.carousel || props.browse !== undefined) ? (
    <OverviewArrival {...props} />
  ) : (
    <GallerySurface {...props} />
  );
}

function OverviewArrival(props: AdmittedGallery) {
  const router = useRouter();
  const hash = useLocation({ select: (location) => location.hash });
  const admitted = (id: string) => canonicalMediaId(id) && props.admitted.some((entry) => entry.id === id);
  const anchor = hash.startsWith('media-') && admitted(hash.slice(6)) ? hash.slice(6) : undefined;
  const root = useRef<HTMLDivElement>(null);
  const [back, setBack] = useState<{ id: string; title: boolean }>();
  const target = back && admitted(back.id) ? back.id : (anchor ?? props.target);
  const owner = props.subject.id;
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const element = (id: string, title: boolean) =>
      node.querySelector<HTMLAnchorElement>(
        title ? 'a[data-gallery-title="' + id + '"]' : 'a[href*="#media-' + id + '"]',
      ) ?? undefined;
    const restored = restoreHistoryReturnFocus(router, 'subject-gallery', node, owner, (key) => {
      const title = key.startsWith('title:');
      const id = title ? key.slice(6) : key;
      if (!admitted(id)) return;
      setBack((current) => (current?.id === id && current.title === title ? current : { id, title }));
      return element(id, title);
    });
    if (restored || !target || !admitted(target)) return;
    // On Back the initial selection may be a different entry. Wait for the requested work portal.
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active !== document.body && active?.id !== 'main-content') return;
      const destination =
        element(target, back?.title ?? true) ??
        node.querySelector<HTMLElement>('a[href*="#media-"],[role=combobox],button[aria-pressed=true]');
      if (destination) {
        destination.scrollIntoView({ block: 'nearest' });
        destination.focus({ preventScroll: true });
      } else node.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [router, owner, target, back]);
  return (
    <div
      ref={root}
      id={anchor ? hash : undefined}
      className="scroll-mt-32"
      onClickCapture={(event) => {
        const link =
          event.target instanceof Element
            ? event.target.closest<HTMLAnchorElement>('a[data-gallery-title],a[href*="#media-"]')
            : null;
        if (!link) return;
        const id = link.dataset.galleryTitle ?? link.hash.slice(7);
        if (admitted(id))
          rememberHistoryReturnFocus(router, 'subject-gallery', event, owner, {
            link,
            key: link.dataset.galleryTitle ? 'title:' + id : id,
          });
      }}
    >
      <GallerySurface {...props} target={target} />
    </div>
  );
}

function GallerySurface(props: AdmittedGallery) {
  return (
    <SubjectArtworkBoundary
      source={props.subject}
      identity={props.subject.id}
      preferences={props.reader}
      label={props.messages.label}
    >
      <GalleryPlayer {...props} />
    </SubjectArtworkBoundary>
  );
}

function GalleryPlayer(props: AdmittedGallery) {
  const { incarnation, canRead } = useArtworkVisit();
  const { subject, locale } = props;
  const scope = JSON.stringify([
    incarnation,
    subject.id,
    subject.context,
    subject.release,
    subject.revision,
    locale,
    props.realm,
    props.reader,
  ]);
  return <GalleryVisit key={scope} {...props} canRead={!!canRead} />;
}

function GalleryVisit({
  subject,
  definitions,
  locale,
  reader,
  messages,
  galleryHref,
  realm,
  browse,
  previewSelectedImage = false,
  carousel = false,
  admitted,
  filmstrip,
  section,
  target,
  canRead,
}: AdmittedGallery & { canRead: boolean }) {
  const [picked, setPicked] = useState<string>();
  const byId = new Map<string, SubjectGalleryEntry>();
  // A second statement for the same work needs a distinct title, even when the first has a caption.
  const firstStatement = new Map<string, string>();
  const repeated = new Set<string>();
  for (const entry of admitted) {
    byId.set(entry.id, entry);
    if (entry.kind !== 'work') continue;
    const work = entry.target.id;
    if (!firstStatement.has(work)) firstStatement.set(work, entry.id);
    else if (firstStatement.get(work) !== entry.id) repeated.add(work);
  }
  const entries: GalleryEntry[] = admitted.map((entry, index) => ({
    ...entry,
    ...(entry.kind === 'work' && repeated.has(entry.target.id) ? { repeated: true } : {}),
    title:
      entry.title ??
      (entry.kind === 'work'
        ? repeated.has(entry.target.id)
          ? messages.entryTitle(entry.purpose ?? entry.medium, index + 1) + ' · ' + entry.target.label
          : entry.target.label
        : messages.entryTitle(entry.purpose ?? entry.kind, index + 1)),
  }));
  const title = pageText(subject.labels, locale).text;
  const overview = useContext(OverviewContext);
  const selectedRealm =
    realm ??
    overview?.realm ??
    (overview?.context?.population.kind === 'realm' ? overview.context.population.id : undefined);
  const canPlaceVideo =
    canRead &&
    !realm &&
    !overview?.realm &&
    overview?.context?.population.kind !== 'realm' &&
    subject.context === candidateContext &&
    admitsVideoPlacement(definitions, subject.type) &&
    (!overview?.viewer ||
      overview.viewer.state === 'anonymous' ||
      overview.viewer.actions.statementPropose === 'allowed');
  const selected = picked ?? target ?? admitted.find((entry) => entry.featured)?.id;
  const current = selected === undefined ? entries[0] : byId.get(selected);
  const mixed = admitted.some((entry) => entry.kind === 'work' && entry.medium === 'video');
  const remember = useGallerySelection();
  const activeId = current?.id;
  useLayoutEffect(() => {
    remember?.(activeId);
    return () => remember?.(undefined);
  }, [remember, activeId]);
  if (selected !== undefined && !current) {
    return (
      <div className="space-y-3">
        <p role="status">{m.own_media_container_unavailable({}, { locale: locale as never })}</p>
        {entries[0] && (
          <Button type="button" variant="outline" className="ui-control" onClick={() => setPicked(entries[0]!.id)}>
            {messages.choose}
          </Button>
        )}
      </div>
    );
  }
  const video = current?.kind === 'work' && current.medium === 'video';
  const preview = canRead && previewSelectedImage && reader.suitability === 'show';
  const mixedStrip = mixed && browse === undefined && (entries.length > 1 || carousel || !!section);
  const additions = canPlaceVideo && galleryHref && !video && (
    <>
      <AddGalleryVideo
        holder={{ id: subject.id, label: title }}
        locale={locale}
        via={current ? galleryItemHref(galleryHref, current.id) : galleryHref}
      />
      {!mixed && <StudioVideoLink locale={locale} />}
    </>
  );
  const gallery = (
    <Gallery
      entryAction={
        current && !video && galleryHref ? (
          <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-1 md:flex-col">
            {canonicalMediaId(current.id) && (
              <CopyLink key={current.id} href={galleryItemHref(galleryHref, current.id)} />
            )}
            {additions && <GalleryTools locale={locale}>{additions}</GalleryTools>}
            {current.kind === 'image' && (
              <StatementCorrectionLink
                gallery
                id={subject.id}
                title={title}
                locale={locale}
                statement={current.id}
                property="rezics:galleryImage"
                datatype="media"
              />
            )}
          </div>
        ) : undefined
      }
      selection={{ id: selected, onChange: setPicked }}
      entries={entries}
      messages={messages}
      navigation={browse ? 'browse' : filmstrip || mixedStrip ? 'filmstrip' : carousel ? 'carousel' : 'select'}
      captionAction={current && filmstrip?.captionAction(current.id)}
      closeInspector={m.subject_gallery_close({}, { locale: locale as never })}
      renderWork={(entry, stage, expansion) => {
        const exact = byId.get(entry.id);
        return exact?.kind === 'work' ? (
          <GalleryMember
            key={entry.id}
            member={exact}
            subject={subject}
            reader={reader}
            locale={locale}
            realm={realm}
            galleryPage={browse !== undefined}
            canRead={canRead}
            canPlaceVideo={canPlaceVideo}
            stage={stage}
            expansion={expansion}
            copyHref={galleryHref && canonicalMediaId(entry.id) ? galleryItemHref(galleryHref, entry.id) : undefined}
          />
        ) : null;
      }}
      renderWorkThumbnail={(entry) => {
        const exact = byId.get(entry.id);
        return preview && exact?.kind === 'work' && exact.medium === 'video' ? (
          <VideoPosterTile
            compact
            target={{
              context: subject.context,
              reference: { subjectId: exact.target.id },
              occurrence: { subjectId: subject.id, statementId: exact.id },
              ...(selectedRealm ? { realmId: selectedRealm } : {}),
              use: 'embed',
            }}
          />
        ) : null;
      }}
      renderThumbnail={(entry) => {
        const exact = byId.get(entry.id);
        return preview && exact?.kind === 'image' ? (
          <GalleryThumbnail key={exact.mediaId} mediaId={exact.mediaId} />
        ) : null;
      }}
      renderImage={(entry, inspection) => {
        const exact = byId.get(entry.id);
        return exact?.kind === 'image' ? (
          <DocumentImageGallery.Provider value={inspection}>
            <SubjectArtwork
              subject={subject.id}
              statement={exact.statement}
              title={filmstrip || entry.title === exact.title ? entry.title : title}
              propertyLabel={messages.imageLabel(entry.purpose ?? 'image')}
              locale={locale}
              suitability={reader.suitability}
              preview={previewSelectedImage}
              galleryPage={browse !== undefined}
              stage={carousel || !!filmstrip || mixedStrip}
            />
          </DocumentImageGallery.Provider>
        ) : null;
      }}
    />
  );
  if (!current && additions)
    return (
      <div className="min-w-0 space-y-2">
        {gallery}
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">{additions}</div>
      </div>
    );
  return section && current ? section(current.id, gallery) : gallery;
}
