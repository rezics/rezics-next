import { videoGalleryPurpose } from '@rezics/definitions/video';
import type { GalleryExpansion } from '@rezics/ui/gallery';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { is } from 'valibot';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useContext, useEffect, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { routedIdSchema } from '../../../kernel/routed-id';
import { restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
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
import { AddGalleryVideo, GalleryTools, StudioVideoLink } from './contribute';
import { StatementCorrectionLink } from '../statement-editor-link';
import { galleryPurpose } from './copy';
import { VideoCaption, VideoView } from '../../../video/view';
import { CopyLink } from '../../../media/copy-link';

const routed = routedIdSchema();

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
  expansion: GalleryExpansion | undefined;
  copyHref: string | undefined;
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
  expansion,
  copyHref,
}: Props) {
  const { target, medium } = member;
  const router = useRouter({ warn: false });
  // On Back, the stage portal and the admission response can each replace the title.
  // The shared return owner stops following it on reader input or another navigation.
  const restoreTitle = useCallback(
    (link: HTMLAnchorElement | null) => {
      if (!router || !link) return;
      queueMicrotask(() => {
        if (link.isConnected)
          restoreHistoryReturnFocus(router, 'subject-gallery', link, subject.id, (key) =>
            key === 'title:' + member.id ? link : undefined,
          );
      });
    },
    [router, subject.id, member.id],
  );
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
  if (medium === 'video') {
    const placement =
      member.title && member.title !== label ? member.title : galleryPurpose(member.purpose ?? medium, locale);
    const caption = (
      <>
        <a
          className="ui-touch-target inline-flex w-fit min-w-0 items-center gap-1.5 text-lg font-semibold leading-snug tracking-tight hover:underline hover:underline-offset-4 sm:text-xl"
          href={destination}
          data-gallery-title={member.id}
          ref={restoreTitle}
        >
          <bdi className="wrap-anywhere">{label}</bdi>
          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </a>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          <bdi lang={member.lang}>{placement}</bdi>
          {member.credit && (
            <>
              {' · '}
              <bdi>{member.credit}</bdi>
            </>
          )}
        </p>
      </>
    );
    const editing = canRead && !selectedRealm && context === candidateContext;
    const tools = (editing || copyHref) && (
      <GalleryTools locale={locale}>
        {copyHref && <CopyLink key={copyHref} href={copyHref} />}
        {editing && (
          <StudioVideoLink
            subjectId={id}
            galleryId={
              is(routed, member.id) && videoGalleryPurpose(subject.type, member.purpose) ? holder.id : undefined
            }
            statement={member.id}
            locale={locale}
          />
        )}
        {editing && canPlaceVideo && member.placement && (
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
        {editing && canPlaceVideo && <AddGalleryVideo holder={holder} locale={locale} via={origin} />}
      </GalleryTools>
    );
    return (
      <div data-slot="gallery-member" className="min-w-0">
        {canRead ? (
          <VideoView
            reference={{ subjectId: id }}
            occurrence={{ subjectId: subject.id, statementId: member.id }}
            context={context}
            title={label}
            locale={locale}
            realm={selectedRealm}
            spoilerLevel={reader.spoilerLevel}
            conceal={reader.suitability !== 'show'}
            caption={caption}
            captionAction={tools}
            {...expansion}
          />
        ) : (
          <VideoCaption caption={caption} captionAction={tools} />
        )}
      </div>
    );
  }
  return (
    <div data-slot="gallery-member" className={stage ? 'grid min-w-0 content-start gap-2 p-3' : 'min-w-0 space-y-3'}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm text-muted-foreground">{galleryPurpose(member.purpose ?? medium, locale)}</span>
        <a
          className="ui-touch-target inline-flex min-w-0 items-center gap-1.5 font-medium text-destination underline underline-offset-4"
          href={destination}
          data-gallery-title={member.id}
          ref={restoreTitle}
        >
          <bdi className="wrap-anywhere">{label}</bdi>
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </a>
      </div>
      {member.credit && <p className="text-sm text-muted-foreground wrap-anywhere">{member.credit}</p>}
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
