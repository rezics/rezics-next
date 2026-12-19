import type { Release } from '@rezics/definitions';
import { Gallery, type GalleryEntry, type GalleryMessages } from '@rezics/ui/gallery';
import type { ReactNode } from 'react';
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
};

export function SubjectGalleryTab(props: SubjectGalleryProps) {
  return (
    <SubjectArtworkSession locale={props.locale}>
      <SubjectGallery {...props} />
    </SubjectArtworkSession>
  );
}

/** The surrounding lead can render its cover when no media is admitted for this reader. */
export function subjectGalleryFilmstrip(
  props: Omit<SubjectGalleryProps, 'imagesOnly' | 'carousel' | 'previewSelectedImage'>,
  captionAction: ReactNode,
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
  filmstrip?: { captionAction: ReactNode };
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

function GalleryPlayer({
  subject,
  locale,
  reader,
  messages,
  imagesOnly = false,
  previewSelectedImage = false,
  carousel = false,
  admitted,
  filmstrip,
}: AdmittedGallery) {
  const { incarnation, canRead } = useArtworkVisit();
  const scope = JSON.stringify([incarnation, subject.context, subject.release, subject.revision, locale, imagesOnly]);
  const entries: GalleryEntry[] = admitted.map((entry, index) => ({
    ...entry,
    title: entry.title ?? messages.entryTitle(entry.purpose ?? entry.kind, index + 1),
  }));
  const byId = new Map(admitted.map((item) => [item.id, item]));
  const title = pageText(subject.labels, locale).text;
  return (
    <Gallery
      key={scope}
      entries={entries}
      messages={messages}
      navigation={filmstrip ? 'filmstrip' : carousel ? 'carousel' : imagesOnly ? 'numbered' : 'select'}
      captionAction={filmstrip?.captionAction}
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
              stage={carousel || !!filmstrip}
            />
          </DocumentImageGallery.Provider>
        ) : null;
      }}
    />
  );
}
