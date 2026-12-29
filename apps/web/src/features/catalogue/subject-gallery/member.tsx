import { ArrowRight } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { OverviewContext } from '../../pages/overview-context';
import { pageText } from '../../pages/shared';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { candidateContext } from '../candidate-context';
import { ArtworkReaderContext } from '../subject-artwork/session';
import { SubjectArtwork } from '../subject-artwork/view';
import { galleryItemHref, useZoneGalleryOrigin } from './return';
import type { GalleryDelivery } from './delivery';
import { videoProperty, type SubjectGalleryEntry } from './model';
import { AddGalleryVideo, StudioVideoLink } from './contribute';
import { StatementCorrectionLink } from '../statement-editor-link';
import { galleryPurpose } from './copy';
import { VideoView } from '../../../video/view';

type Props = {
  member: Extract<SubjectGalleryEntry, { kind: 'work' }>;
  subject: Subject;
  reader: Reader;
  locale: string;
  galleryPage: boolean;
  realm?: string | undefined;
  canRead: boolean;
  canPlaceVideo: boolean;
  stage: boolean;
  expandable: (id: string | undefined) => void;
};

/** The original read supplies the destination. Admission of a preview is a separate, cancellable read. */
export function GalleryMember({
  member,
  subject,
  reader,
  locale,
  galleryPage,
  realm,
  canRead,
  canPlaceVideo,
  stage,
  expandable,
}: Props) {
  const { target, medium } = member;
  const { readMember } = useContext(ArtworkReaderContext);
  const overview = useContext(OverviewContext);
  const selectedRealm =
    realm ??
    overview?.realm ??
    (overview?.context?.population.kind === 'realm' ? overview.context.population.id : undefined);
  const { id, type, label } = target;
  const context = subject.context;
  const query = selectedRealm ? '?' + new URLSearchParams({ realm: selectedRealm }) : '';
  const holder = { id: subject.id, label: pageText(subject.labels, locale).text };
  const zoneOrigin = useZoneGalleryOrigin(overview?.currentHref, subject.id, locale);
  const origin = galleryItemHref(
    zoneOrigin ?? subjectViewHref(holder, locale, galleryPage ? 'gallery' : 'overview', query),
    member.id,
  );
  const destination = withSubjectVisitReturn(subjectHref(target, locale).href + query, origin, locale);
  const [delivery, setDelivery] = useState<GalleryDelivery | null>();
  const [attempt, setAttempt] = useState(0);
  const o = { locale: locale as never };
  useEffect(() => {
    if (!canRead || !readMember || medium !== 'artwork') return;
    const controller = new AbortController();
    setDelivery(undefined);
    void readMember({ id, type, context, spoilerLevel: reader.spoilerLevel }, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setDelivery(result);
      },
      () => {
        if (!controller.signal.aborted) setDelivery(null);
      },
    );
    return () => controller.abort();
  }, [readMember, canRead, id, type, medium, context, reader.spoilerLevel, attempt]);
  return (
    <div data-slot="gallery-member" className={stage ? 'grid min-w-0 content-start gap-2 p-3' : 'min-w-0 space-y-3'}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm text-muted-foreground">{galleryPurpose(member.purpose ?? medium, locale)}</span>
        <a
          className="ui-touch-target inline-flex min-w-0 items-center gap-1.5 font-medium text-destination underline underline-offset-4"
          href={destination}
          data-gallery-title={member.id}
        >
          <bdi className="wrap-anywhere">{label}</bdi>
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </a>
      </div>
      {member.credit && <p className="text-sm text-muted-foreground wrap-anywhere">{member.credit}</p>}
      {canRead && medium === 'video' && (
        <VideoView
          reference={{ subjectId: id }}
          occurrence={{ subjectId: subject.id, statementId: member.id }}
          context={context}
          title={label}
          locale={locale}
          realm={selectedRealm}
          spoilerLevel={reader.spoilerLevel}
          conceal={reader.suitability !== 'show'}
          expandable={expandable}
        />
      )}
      {canRead && medium === 'video' && !selectedRealm && context === candidateContext && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <StudioVideoLink subjectId={id} statement={member.id} locale={locale} />
          {canPlaceVideo && member.placement && (
            <StatementCorrectionLink
              gallery
              id={holder.id}
              title={holder.label}
              statement={member.id}
              locale={locale}
              property={videoProperty}
              datatype="wikibase-item"
              placement={{ ...member.placement, via: origin }}
            />
          )}
          {canPlaceVideo && !galleryPage && <AddGalleryVideo holder={holder} locale={locale} via={origin} />}
        </div>
      )}
      {canRead && delivery?.kind === 'artwork' && medium === 'artwork' && delivery.image && (
        <SubjectArtwork
          subject={id}
          statement={delivery.image}
          title={label}
          propertyLabel={m.subject_gallery_image({}, o)}
          locale={locale}
          suitability={reader.suitability}
          preview
          galleryPage={galleryPage}
        />
      )}
      {canRead && delivery === null && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          {m.own_media_container_unavailable({}, o)}
          <button
            className="ui-control underline underline-offset-4"
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {m.subject_section_retry({}, o)}
          </button>
        </div>
      )}
    </div>
  );
}
