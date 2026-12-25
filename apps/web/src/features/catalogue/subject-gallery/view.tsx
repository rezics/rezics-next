import type { Release } from '@rezics/definitions';
import { Gallery, type GalleryEntry, type GalleryMessages } from '@rezics/ui/gallery';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type ReactNode } from 'react';
import { StatementCorrectionLink } from '../statement-editor-link';
import { GalleryCopyLink } from './copy-link';
import { canonicalMediaId } from '../subject-artwork/read';
import { m } from '../../../paraglide/messages.js';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { DocumentImageGallery } from '../../../threads/document-image-inspector';
import { pageText } from '../../pages/shared';
import { SubjectArtworkSession } from '../subject-artwork/session';
import { SubjectArtwork, SubjectArtworkBoundary, useArtworkVisit } from '../subject-artwork/view';
import { projectSubjectGallery, type GalleryPurpose, type SubjectGalleryEntry } from './model';
import { GalleryThumbnail } from './thumbnail';
import style from './gallery.module.css';

export type SubjectGalleryMessages = GalleryMessages & {
  entryTitle: (purpose: GalleryPurpose, index: number) => string;
  imageLabel: (purpose: 'image' | 'screenshot') => string;
};

type SubjectGalleryProps = {
  subject: Subject;
  definitions: Pick<Release, 'types' | 'properties'> | undefined;
  locale: string;
  reader: Reader;
  messages: SubjectGalleryMessages;
  imagesOnly?: boolean;
  previewSelectedImage?: boolean;
  carousel?: boolean;
  browse?: boolean;
  section?: (id: string, gallery: ReactNode) => ReactNode;
  target?: string | undefined;
  galleryHref?: string | undefined;
};

export function galleryItemHref(href: string, id: string) {
  return canonicalMediaId(id) ? href.split('#')[0] + '#media-' + id : href;
}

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
  props: Omit<SubjectGalleryProps, 'imagesOnly' | 'carousel' | 'previewSelectedImage'>,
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
  const admitted = projectSubjectGallery(props).filter(({ kind }) => !props.imagesOnly || kind === 'image');
  return <GalleryBoundary {...props} admitted={admitted} />;
}

type AdmittedGallery = SubjectGalleryProps & {
  admitted: SubjectGalleryEntry[];
  filmstrip?: { captionAction: (id: string) => ReactNode };
};

function GalleryBoundary(props: AdmittedGallery) {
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
  const { subject, locale, imagesOnly } = props;
  const scope = JSON.stringify([incarnation, subject.context, subject.release, subject.revision, locale, imagesOnly]);
  return <GalleryVisit key={scope} {...props} canRead={!!canRead} />;
}

function GalleryVisit({
  subject,
  locale,
  reader,
  messages,
  galleryHref,
  browse,
  imagesOnly = false,
  previewSelectedImage = false,
  carousel = false,
  admitted,
  filmstrip,
  section,
  target,
  canRead,
}: AdmittedGallery & { canRead: boolean }) {
  const [picked, setPicked] = useState<string>();
  const entries: GalleryEntry[] = admitted.map((entry, index) => ({
    ...entry,
    title: entry.title ?? messages.entryTitle(entry.purpose ?? entry.kind, index + 1),
  }));
  const byId = new Map(admitted.map((item) => [item.id, item]));
  const title = pageText(subject.labels, locale).text;
  const selected = picked ?? target;
  const current = selected === undefined ? entries[0] : byId.get(selected);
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
  const gallery = (
    <Gallery
      entryAction={
        current && galleryHref && canonicalMediaId(current.id) ? (
          <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-1 md:flex-col">
            <GalleryCopyLink key={current.id} href={galleryItemHref(galleryHref, current.id)} />
            <StatementCorrectionLink
              gallery
              id={subject.id}
              title={title}
              locale={locale}
              statement={current.id}
              property={current.kind === 'image' ? 'rezics:galleryImage' : 'rezics:galleryVideo'}
              datatype={current.kind === 'image' ? 'media' : 'url'}
            />
          </div>
        ) : undefined
      }
      selection={{ id: selected, onChange: setPicked }}
      entries={entries}
      messages={messages}
      navigation={
        browse ? 'browse' : filmstrip ? 'filmstrip' : carousel ? 'carousel' : imagesOnly ? 'numbered' : 'select'
      }
      captionAction={current && filmstrip?.captionAction(current.id)}
      closeInspector={m.subject_gallery_close({}, { locale: locale as never })}
      expandVideo={m.subject_gallery_expand({}, { locale: locale as never })}
      renderThumbnail={(entry) => {
        const exact = byId.get(entry.id);
        return canRead && reader.suitability === 'show' && exact?.kind === 'image' ? (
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
              inlineCredit={!!browse}
              stage={carousel || !!filmstrip}
            />
          </DocumentImageGallery.Provider>
        ) : null;
      }}
    />
  );
  return section && current ? section(current.id, gallery) : gallery;
}
