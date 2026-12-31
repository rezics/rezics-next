import { Button } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { CandidateReviewEntry } from '../../subject/candidate-review';
import { candidateContext } from '../../subject/candidates';
import { CorrectionEntry } from './correction-entry';
import type { CorrectionSubjectIdentity } from './correction-subject';
import { EditorFailure } from './statement-editor-view';
import { subjectChangesReturnForCorrection, subjectChangesReturnForReview } from './subject-changes-navigation';
import { SubjectEditHeading } from './subject-edit-layout';
import { galleryItemHref } from './subject-gallery/placement';

type CorrectionSelection = {
  reviewProperty: string | undefined;
  candidate: string | undefined;
  context: string | undefined;
  statement: string | undefined;
  property: string | undefined;
};

/** A review returns to its exact candidate. An ordinary correction can restore a subject or a field. */
export function correctionHistoryHref(id: string, selection: CorrectionSelection, reader: string, locale: string) {
  const { reviewProperty, candidate, context, statement, property } = selection;
  if (reviewProperty)
    return candidate && context
      ? subjectChangesReturnForReview({ subject: id, property: reviewProperty, candidate, context }, reader, locale)?.href
      : undefined;
  if (statement) return;
  return subjectChangesReturnForCorrection(
    property ? { kind: 'property', subject: id, property, context: candidateContext } : { kind: 'subject', subject: id },
    reader,
    locale,
  )?.href;
}

export function correctionGalleryReturn(identity: CorrectionSubjectIdentity, property?: string, statement?: string) {
  if (statement && property === 'rezics:galleryImage')
    return { ...identity, href: galleryItemHref(`${identity.href}/gallery`, statement) };
}

export function InvalidCorrection({ identity }: { identity: CorrectionSubjectIdentity }) {
  return (
    <article className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
      <SubjectEditHeading title={m.facts_title()} identity={identity} />
      <p role="alert">{m.facts_public_invalid()}</p>
    </article>
  );
}

type CorrectionVisit = { title: string; identity: CorrectionSubjectIdentity; locale: string };

export function CorrectionSignIn({
  title,
  identity,
  locale,
  unavailable,
  review,
  signInTo,
}: CorrectionVisit & { unavailable: boolean; review: boolean; signInTo: string }) {
  return (
    <>
      <SubjectEditHeading title={title} identity={identity}>
        {unavailable && <p role="alert">{m.correction_unavailable()}</p>}
      </SubjectEditHeading>
      {review ? (
        <CandidateReviewEntry locale={locale} signInTo={signInTo} />
      ) : (
        <CorrectionEntry returnTo={signInTo} label={title} />
      )}
    </>
  );
}

export function CorrectionReadFailure({
  title,
  identity,
  locale,
  reviewHref,
  queue,
  onRetry,
}: CorrectionVisit & { reviewHref: string | undefined; queue: boolean; onRetry: () => void }) {
  return (
    <>
      <SubjectEditHeading title={title} identity={identity} />
      {reviewHref && (
        <Link className="inline-flex ui-control items-center underline" to={reviewHref as never}>
          {queue ? m.prq_return_to_queue() : m.changes_return_to_changes()}
        </Link>
      )}
      <EditorFailure reason="unavailable" locale={locale} />
      <Button className="ui-control" type="button" variant="outline" onClick={onRetry}>
        {m.subject_view_retry()}
      </Button>
    </>
  );
}
