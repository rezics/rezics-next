import { ResourceDetails } from '../resource-details';
import { RevisionProvenance } from '../threads/revision-provenance-view';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { SearchReviewContext } from './review-context';

/** Published revision evidence only. Search never requests an author's own vote. */
export function ReviewContextDetails({ context, locale }: { context: SearchReviewContext; locale: string }) {
  const options = { locale: locale as Locale };
  if (context.state !== 'available' || context.citation.state !== 'available') return null;
  const citation = context.citation;
  return (
    <ResourceDetails label={m.thread_provenance_heading({}, options)} locale={locale}>
      <RevisionProvenance
        revision={{ licence: '', subjectIds: [], voteCitation: citation.recorded }}
        subjects={[]}
        review
        showLicence={false}
      />
      <p data-review-citation="historical" className="text-sm text-muted-foreground">
        {m.search_review_historical_question_unavailable({}, options)}
      </p>
    </ResourceDetails>
  );
}
