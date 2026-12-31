import type { VideoOccurrence, VideoSubmission } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useId } from 'react';
import { galleryPurpose } from '../../features/catalogue/subject-gallery/copy';
import { galleryItemHref } from '../../features/catalogue/subject-gallery/return';
import { subjectViewHref } from '../../subject/subject-href';
import { size } from './format';
import { Reading, useRead, useStudio } from './session';

/** Resolve one appearance only. Reviewers and locked uploads do not need upload permission. */
export function useGallery(occurrence: VideoOccurrence | undefined, intakeWork?: string) {
  const { client, current, searchWorks } = useStudio();
  const key = occurrence && JSON.stringify([occurrence.subjectId, occurrence.statementId, intakeWork]);
  const read = useRead(key, async (signal) => {
    if (!occurrence) throw new Error('Missing gallery entry');
    const [[game], eligibility] = await Promise.all([
      searchWorks(occurrence.subjectId, signal, ['schema:VideoGame', 'wd:Q689445'], current),
      intakeWork ? client.eligibility({ subjectId: intakeWork, occurrence }, { signal }) : undefined,
    ]);
    if (!game?.title || game.id !== occurrence.subjectId) throw new Error('Unavailable game');
    return { title: game.title, eligibility };
  });
  const eligibility = read.value?.eligibility;
  const available = !!(eligibility?.eligible && eligibility.availableBytes > 0 && eligibility.availableFiles > 0);
  return { read, available, eligibility };
}

export function GalleryLink({ occurrence, title }: { occurrence: VideoOccurrence; title: string | undefined }) {
  const { copy, locale } = useStudio();
  const holder = { id: occurrence.subjectId, label: title ?? '' };
  return (
    <a
      className="video-link"
      href={galleryItemHref(subjectViewHref(holder, locale, 'gallery'), occurrence.statementId)}
      rel="noreferrer"
      target="_blank"
    >
      <bdi>{holder.label || copy.gameGallery}</bdi>
      <ExternalLink aria-hidden className="size-3.5" />
      <span className="sr-only">{copy.newTab}</span>
    </a>
  );
}

function Placement({ occurrence, gallery }: { occurrence: VideoOccurrence; gallery: ReturnType<typeof useGallery> }) {
  const { copy, locale } = useStudio();
  const { read, eligibility } = gallery;
  return (
    <>
      <div className="video-row">
        <h2>{copy.gameGallery}</h2>
        {read.value && <GalleryLink occurrence={occurrence} title={read.value.title} />}
        {eligibility?.eligible && (
          <span className="video-muted">
            {galleryPurpose(eligibility.purpose, locale)}
            {gallery.available && (
              <>
                {' '}
                ·{' '}
                {copy.galleryCapacity(size(eligibility.availableBytes, locale), size(eligibility.maxFileBytes, locale))}
              </>
            )}
          </span>
        )}
      </div>
      <Reading read={read} />
      {eligibility && !gallery.available && (
        <div className="video-row">
          <p role="status">{eligibility.eligible ? copy.galleryFull : copy.galleryUnavailable}</p>
          <Button type="button" variant="outline" onClick={read.refresh}>
            {copy.refresh}
          </Button>
        </div>
      )}
    </>
  );
}

export function GalleryChoice({
  occurrence,
  gallery,
  checked,
  change,
  conflict,
  frozen,
}: {
  occurrence: VideoOccurrence;
  gallery: ReturnType<typeof useGallery>;
  checked: boolean;
  change: (selected: boolean) => void;
  conflict: boolean;
  frozen: boolean;
}) {
  const { copy } = useStudio();
  const help = useId();
  const { available } = gallery;
  return (
    <div className="video-group border-y py-3">
      <Placement occurrence={occurrence} gallery={gallery} />
      <label className="video-option">
        <input
          type="checkbox"
          aria-describedby={help}
          checked={checked}
          disabled={frozen || (!checked && (!available || conflict))}
          onChange={(event) => change(event.currentTarget.checked)}
        />
        {copy.contribute}
      </label>
      <div id={help} className="video-group">
        {conflict && available && <p role="status">{copy.galleryRequirements}</p>}
        <p className="video-muted">{checked ? copy.galleryScope + ' ' + copy.galleryTerms : copy.personalVideo}</p>
      </div>
    </div>
  );
}

export function GalleryReceipt({
  record,
  gallery,
}: {
  record: VideoSubmission;
  gallery: ReturnType<typeof useGallery>;
}) {
  const { copy, locale } = useStudio();
  if (!record.galleryStorage) return null;
  const status =
    record.review === 'approved'
      ? copy.galleryApproved
      : record.review === 'rejected' || record.review === 'appealed'
        ? copy.galleryRejected
        : copy.galleryTerms;
  return (
    <div className="video-group border-t pt-3">
      <div className="video-row">
        <Placement occurrence={record.galleryStorage} gallery={gallery} />
        {record.confirmedBytes > 0 && <span className="video-muted">{size(record.confirmedBytes, locale)}</span>}
      </div>
      <p className="video-muted">{status}</p>
      {record.state === 'ready' && record.review !== 'approved' && record.expiresAt && (
        <p className="video-muted">
          {copy.autoTrash} ·{' '}
          <time dateTime={record.expiresAt}>{new Date(record.expiresAt).toLocaleString(locale)}</time>
        </p>
      )}
    </div>
  );
}
