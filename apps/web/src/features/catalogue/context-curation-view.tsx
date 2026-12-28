import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { useId } from 'react';
import type { CandidateRead } from '../../subject/candidates';
import { ComparisonValue } from './comparison-value';
import { pageText } from '../pages/reading-values';
import { contextHref } from '../pages/context-navigation';
import { subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from './candidate-context';
import { contextOutcome } from './context-curation';

/** A Realm return uses the canonical route reading. The editorial Context never selects a public population. */
export function contextReviewReturn({
  id,
  slug,
  realm,
  context,
  locale,
}: {
  id: string;
  slug: string | undefined;
  realm: string | undefined;
  context: string;
  locale: string;
}) {
  // Community comparisons already link to the public Global reading. Global review has no comparison panel.
  if (!slug || (!realm && context !== candidateContext)) return {};
  const options = { locale: locale as never };
  return {
    returnHref: contextHref(`/${locale}/subjects/${id}/${encodeURIComponent(slug)}`, realm),
    returnLabel: realm ? m.wikicontext_return_realm({}, options) : m.subject_context_switch_global({}, options),
  };
}

// The picker can change before the next read arrives. Keep the display bound to the field actually read.
export function reviewedField(read: CandidateRead, property: string | undefined) {
  return read.ok ? { ...read, comparedProperty: property ?? '' } : read;
}

export function ContextComparisonView({
  read,
  property,
  locale,
}: {
  read: Extract<CandidateRead, { ok: true }> & { comparedProperty?: string };
  property: string;
  locale: string;
}) {
  const prefix = useId();
  const review = read.contextReview;
  if (!review) return null;
  const options = { locale: locale as never };
  const context = pageText(review.context.labels, locale);
  const field = pageText(read.names[property], locale);
  const ready = property && (read.comparedProperty === undefined || read.comparedProperty === property);
  const state = ready ? contextOutcome(review, property, review.adoption?.mode) : undefined;
  const datesOnly = [...review.inherited, ...review.selected].every(
    (statement) => statement.property.data_type === 'time',
  );
  const global = subjectHref(
    { id: read.public.subject.id, label: pageText(read.public.subject.labels, locale).text },
    locale,
  );
  return (
    <ContentItemFrame
      as="div"
      role="group"
      aria-labelledby={`${prefix}-context`}
      className="min-w-0 space-y-3 border-t pt-3 [overflow-wrap:anywhere]"
      data-context-comparison
    >
      <header className="grid min-w-0 items-start gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            {review.context.kind === 'global' ? m.context_global({}, options) : m.context_community({}, options)}
          </p>
          <ContentItemHeading
            level={3}
            id={`${prefix}-context`}
            lang={context.lang}
            dir="auto"
            className="text-lg leading-snug font-semibold"
          >
            {context.text || m.context_unnamed({}, options)}
          </ContentItemHeading>
          <p className="text-sm text-muted-foreground">{m.context_authority({}, options)}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm sm:max-w-56 sm:flex-col sm:items-end">
          <span id={`${prefix}-public`} className="text-xs text-muted-foreground">
            {m.context_global({}, options)}
          </span>
          <a
            className="inline-flex ui-touch-target min-h-9 max-w-full items-center whitespace-normal break-words font-medium underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-describedby={`${prefix}-public`}
            href={global.href}
          >
            {m.candidate_view_public({}, options)}
          </a>
        </div>
      </header>
      {!property && <p className="text-sm">{m.wikicontext_choose({}, options)}</p>}
      {state && (
        <div role="group" aria-labelledby={`${prefix}-field`} className="min-w-0 space-y-3">
          <div className="space-y-1 border-s-2 ps-3">
            <p id={`${prefix}-field`} className="flex flex-wrap items-baseline gap-x-2 font-semibold">
              <span className="text-sm font-medium text-muted-foreground">{m.candidate_field({}, options)}</span>{' '}
              <bdi lang={field.lang} className="min-w-0">
                {field.text || property}
              </bdi>
            </p>
            <p role="status" aria-labelledby={`${prefix}-field`} className="text-sm leading-relaxed">
              {state === 'unresolved'
                ? m.context_unresolved({}, options)
                : state === 'suppressed'
                  ? m.context_suppressed({}, options)
                  : state === 'replaced'
                    ? m.context_replaced({}, options)
                    : m.context_inherited({}, options)}
            </p>
            {review.slot && (
              <p className="text-sm text-muted-foreground">{m.context_relation_resolution({}, options)}</p>
            )}
            {review.slot && review.reading.subject.resolution[property] === 'unresolved' && (
              <p className="text-sm">
                <strong className="block font-medium">{m.wikicontext_whole_field({}, options)}</strong>
                {m.context_unresolved({}, options)}
              </p>
            )}
          </div>
          <div
            className={
              datesOnly
                ? 'grid min-w-0 grid-cols-2 divide-x border-t'
                : 'grid min-w-0 grid-cols-1 divide-y border-t sm:grid-cols-2 sm:divide-x sm:divide-y-0'
            }
          >
            {[
              {
                id: `${prefix}-global`,
                title: m.context_global_values({}, options),
                statements: review.inherited,
                related: read.public.related,
              },
              {
                id: `${prefix}-selected`,
                title: m.context_selected_values({}, options),
                statements: review.selected,
                related: review.reading.related,
              },
            ].map(({ id, title, statements, related }) => (
              <section
                key={id}
                aria-labelledby={id}
                aria-describedby={`${prefix}-field`}
                className={
                  datesOnly
                    ? 'row-span-2 grid min-w-0 grid-rows-subgrid pt-3 odd:pe-3 even:ps-3'
                    : 'min-w-0 py-3 sm:odd:pe-3 sm:even:ps-3'
                }
              >
                <ContentItemFrame
                  as="div"
                  className={datesOnly ? 'row-span-2 grid min-w-0 grid-rows-subgrid gap-y-1' : 'min-w-0 space-y-2'}
                  data-context-values
                >
                  <ContentItemHeading id={id} level={4} className="text-sm font-semibold">
                    {title}
                  </ContentItemHeading>
                  {statements.length ? (
                    <ul className="min-w-0 divide-y leading-relaxed">
                      {statements.map((statement) => (
                        <li key={statement.id} className="min-w-0 py-2 first:pt-0 last:pb-0">
                          <ComparisonValue snak={statement} related={related} locale={locale} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">{m.context_no_values({}, options)}</p>
                  )}
                </ContentItemFrame>
              </section>
            ))}
          </div>
        </div>
      )}
    </ContentItemFrame>
  );
}
