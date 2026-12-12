import { useEffect, useRef } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { hostedTargetId, sameHostedTarget } from './hosted-contract';
import type { ActivationComparison, HostedReleaseActivationVisit } from './hosted-release-activation';
import type { ComparisonBody, ComparisonPage } from './hosted-release-activation-contract';
import { comparisonCopy } from './hosted-release-comparison-copy';
import { releaseSelectionCopy } from './hosted-release-selection-copy';

const control = 'h-auto min-h-7 max-w-full whitespace-normal text-start';

function BodyPin({
  label,
  body,
  language,
  locale,
}: {
  label: string;
  body: ComparisonBody;
  language: string | null;
  locale: Locale;
}) {
  const copy = comparisonCopy[locale];
  return (
    <div className="min-w-0 space-y-1">
      <h5 className="font-medium">{label}</h5>
      <p className="break-words" dir="auto" lang={language ?? undefined}>
        {body.title}
      </p>
      <p className="text-sm text-muted-foreground">{body.isDefault ? copy.default : copy.alternative}</p>
    </div>
  );
}

function PinReferences({ body, locale }: { body: ComparisonBody; locale: Locale }) {
  const copy = comparisonCopy[locale];
  return (
    <dl className="grid min-w-0 gap-x-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
      <dt>{'documentId' in body.target ? copy.documentId : m.studio_revision_post({}, { locale })}</dt>
      <dd className="break-all">
        <bdi>{hostedTargetId(body.target)}</bdi>
      </dd>
      <dt>{m.studio_revision_id({}, { locale })}</dt>
      <dd className="break-all">
        <bdi>{body.target.revisionId}</bdi>
      </dd>
      <dt>{m.studio_revision_digest({}, { locale })}</dt>
      <dd className="break-all">
        <bdi>{body.target.sha256}</bdi>
      </dd>
    </dl>
  );
}

function ChangeRow({ item, locale }: { item: ComparisonPage['items'][number]; locale: Locale }) {
  const copy = comparisonCopy[locale];
  if (item.change === 'unavailable') return <p>{copy.unavailable}</p>;
  const detailsOnly = item.change === 'replaced' && sameHostedTarget(item.before.target, item.after.target);
  return (
    <>
      <h4 className="flex flex-wrap gap-x-3 font-medium">
        <span>{detailsOnly ? copy.details : copy[item.change]}</span>
        <bdi>{item.language ?? releaseSelectionCopy[locale].unlabelledLanguage}</bdi>
      </h4>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        {item.before ? (
          <BodyPin label={copy.before} body={item.before} language={item.language} locale={locale} />
        ) : null}
        {item.after ? <BodyPin label={copy.after} body={item.after} language={item.language} locale={locale} /> : null}
      </div>
      <details className="studio-technical">
        <NativeDisclosureSummary>{m.catalogue_technical_details({}, { locale })}</NativeDisclosureSummary>
        <p className="break-all">
          {m.studio_book_history_occurrence({}, { locale })} · <bdi>{item.occurrenceId}</bdi>
        </p>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {item.before ? (
            <div className="min-w-0">
              <strong>{copy.before}</strong>
              <PinReferences body={item.before} locale={locale} />
            </div>
          ) : null}
          {item.after ? (
            <div className="min-w-0">
              <strong>{copy.after}</strong>
              <PinReferences body={item.after} locale={locale} />
            </div>
          ) : null}
        </div>
      </details>
    </>
  );
}

export function HostedReleaseComparisonView({
  visit,
  comparison,
  locale,
}: {
  visit: HostedReleaseActivationVisit;
  comparison: ActivationComparison;
  locale: Locale;
}) {
  const copy = comparisonCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if ((comparison.kind === 'ready' || comparison.kind === 'failed') && visit.isCurrent()) heading.current?.focus();
  }, [comparison, visit]);
  const stale = comparison.kind === 'failed' && comparison.reason === 'stale';
  return (
    <section aria-label={copy.heading} aria-busy={comparison.kind === 'loading'} className="min-w-0 space-y-3">
      <h3
        ref={heading}
        tabIndex={-1}
        className="rounded-sm font-semibold outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {copy.heading}
      </h3>
      {comparison.kind === 'idle' ? (
        <Button className={control} variant="outline" onClick={() => void visit.readComparison()}>
          {copy.first}
        </Button>
      ) : null}
      {comparison.kind === 'loading' ? <p role="status">{copy.loading}</p> : null}
      {comparison.kind === 'failed' ? <p role="alert">{stale ? copy.stale : copy.failed}</p> : null}
      {comparison.kind === 'ready' ? (
        comparison.page.items.length ? (
          <ul className="min-w-0 divide-y divide-border">
            {comparison.page.items.map((item, index) => (
              <li key={`${item.occurrenceId}:${item.language ?? ''}:${index}`} className="min-w-0 space-y-2 py-3">
                <ChangeRow item={item} locale={locale} />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">{copy.empty}</p>
        )
      ) : null}
      {(comparison.kind === 'ready' || (comparison.kind === 'failed' && !stale)) && (
        <div className="flex flex-wrap items-start gap-3 empty:hidden">
          {comparison.kind === 'ready' && comparison.page.nextCursor !== null ? (
            <Button className={control} variant="outline" onClick={() => void visit.readComparison('next')}>
              {copy.next}
            </Button>
          ) : null}
          {comparison.kind === 'failed' ? (
            <Button className={control} variant="outline" onClick={() => void visit.readComparison('retry')}>
              {copy.retry}
            </Button>
          ) : null}
          {comparison.cursor !== null ? (
            <Button className={control} variant="outline" onClick={() => void visit.readComparison()}>
              {copy.back}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
