import type { Release } from '@rezics/definitions';
import { Gallery, type GalleryEntry, type GalleryMessages } from '@rezics/ui/gallery';
import { useContext } from 'react';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { pageText } from '../../pages/shared';
import { ArtworkReaderContext, SubjectArtworkSession } from '../subject-artwork/session';
import { SubjectArtwork, SubjectArtworkBoundary } from '../subject-artwork/view';
import { projectSubjectGallery, type GalleryPurpose } from './model';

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

/** Accept the same disclosed Subject and settings used by the view frame. */
export function SubjectGallery({
  subject,
  definitions,
  locale,
  reader,
  messages,
  imagesOnly = false,
  previewSelectedImage = false,
  carousel = false,
}: SubjectGalleryProps) {
  const authority = useContext(ArtworkReaderContext);
  const scope = JSON.stringify([
    subject.id,
    subject.context,
    subject.release,
    subject.revision,
    authority.incarnation,
    locale,
    reader.spoilerLevel,
    reader.suitability,
    imagesOnly,
  ]);
  const admitted = projectSubjectGallery({ subject, definitions, reader, locale }).filter(
    ({ kind }) => !imagesOnly || kind === 'image',
  );
  const entries: GalleryEntry[] = admitted.map((entry, index) => ({
    ...entry,
    title: entry.title ?? messages.entryTitle(entry.purpose ?? entry.kind, index + 1),
  }));
  const title = pageText(subject.labels, locale).text;
  return (
    <SubjectArtworkBoundary source={subject} identity={subject.id} preferences={reader} label={messages.label}>
      <Gallery
        key={scope}
        entries={entries}
        messages={messages}
        navigation={carousel ? 'carousel' : imagesOnly ? 'numbered' : 'select'}
        renderImage={(entry) => {
          const exact = admitted.find((candidate) => candidate.id === entry.id);
          return exact?.kind === 'image' ? (
            <SubjectArtwork
              subject={subject.id}
              statement={exact.statement}
              title={entry.title === exact.title ? entry.title : title}
              propertyLabel={messages.imageLabel(entry.purpose ?? 'image')}
              locale={locale}
              suitability={reader.suitability}
              preview={previewSelectedImage}
              stage={carousel}
            />
          ) : null;
        }}
      />
    </SubjectArtworkBoundary>
  );
}
