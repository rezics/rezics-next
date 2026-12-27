import { ListToolbar } from '@rezics/ui/toolbar';
import { useContext } from 'react';
import { m } from '../../paraglide/messages.js';
import { OverviewContext } from './overview-context';
import { OverviewTitle, headingClass } from './overview-section';
import { ReviewSection } from './review-section';
import type { CommunityKind } from './subject-community';
import {
  CommunityDirectoryLink,
  CommunityFeed,
  CommunityFrame,
  CommunityOrder,
  actionClass,
} from './subject-community-feed';
import { useCommunityWindow, type CommunityWindowProps } from './subject-community-window';
import { reviewThemesForWindow } from './subject-review-themes';
import { StreamHeading } from './view-heading';

export { BookReviewsContext } from './review-section';
export {
  SubjectCommunityContext,
  SubjectCommunityRefreshContext,
  SubjectCommunityVerificationContext,
  useSubjectCommunity,
} from './subject-community-window';

type RegionProps = CommunityWindowProps & {
  kind: CommunityKind;
  paged?: boolean;
  questionsHref?: string | null;
};

/** Composition binding. Standalone lists and discussions have no work-level score or invitation. */
export function SubjectCommunityRegion({ kind, paged = false, questionsHref, ...input }: RegionProps) {
  const page = useContext(OverviewContext);
  if (kind === 'review' && (paged || (!page?.account && page?.readingView === 'overview'))) {
    return <ReviewSection {...input} placement={paged ? 'page' : 'overview'} />;
  }
  return <CommunityList {...input} kind={kind} paged={paged} questionsHref={questionsHref ?? null} />;
}

function CommunityList({ kind, paged, questionsHref, ...props }: RegionProps) {
  const visit = useCommunityWindow(props, kind, paged ? 'page' : 'list');
  const { review, region, locale, id, heading, headingLevel, href } = visit;
  const options = { locale: locale as never };
  const title = review ? m.subject_reviews({}, options) : m.subject_discussion({}, options);
  return (
    <CommunityFrame visit={visit}>
      <ListToolbar
        label={title}
        scope={
          <StreamHeading ref={heading} tabIndex={-1} level={headingLevel} id={`${id}-title`} className={headingClass}>
            <OverviewTitle
              title={title}
              href={!paged && region.state === 'ready' ? href : undefined}
              link={CommunityDirectoryLink}
            />
          </StreamHeading>
        }
        sort={<CommunityOrder visit={visit} title={title} />}
        actions={
          !paged &&
          !review &&
          questionsHref &&
          region.state === 'ready' && (
            <a className={actionClass} href={questionsHref}>
              {m.subject_questions({}, options)}
            </a>
          )
        }
      />
      {reviewThemesForWindow(visit)}
      <CommunityFeed visit={visit} />
    </CommunityFrame>
  );
}
