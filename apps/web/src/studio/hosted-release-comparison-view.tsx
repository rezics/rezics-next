import { VersionPages } from './version-pages';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useEffect, useRef } from 'react';
import { ResourceDetails } from '../resource-details';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { hostedTargetId, sameHostedTarget } from './hosted-contract';
import type { ActivationComparison, HostedReleaseActivationVisit } from './hosted-release-activation';
import type { ComparisonBody, ComparisonPage } from './hosted-release-activation-contract';
import { comparisonCopy } from './hosted-release-comparison-copy';
import { releaseCopy } from './hosted-release-preparation-copy';
import { comparisonCopy as outlineComparisonCopy } from './release-comparison-copy';
import { releaseSelectionCopy } from './hosted-release-selection-copy';

const control = 'ui-control text-start';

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
    <dl className="grid min-w-0 gap-2 text-sm">
      <IdentifierDetail
        label={'documentId' in body.target ? copy.documentId : m.studio_revision_post({}, { locale })}
        value={hostedTargetId(body.target)}
        locale={locale}
      />
      <IdentifierDetail label={m.studio_revision_id({}, { locale })} value={body.target.revisionId} locale={locale} />
      <div>
        <dt>{m.studio_revision_digest({}, { locale })}</dt>
        <dd className="break-all select-all">
          <bdi>{body.target.sha256}</bdi>
        </dd>
      </div>
    </dl>
  );
}

function OutlineChanges({ page, locale }: { page: ComparisonPage; locale: Locale }) {
  const copy = comparisonCopy[locale];
  const labels = releaseSelectionCopy[locale];
  const options = { locale };
  const peers = page.outline.filter((row) => !row.unavailable).map((row) => row.occurrenceId);
  return (
    <div className="space-y-2">
      <h4 className="font-medium">{m.studio_book_outline_heading({}, options)}</h4>
      <p className="studio-help">{copy.order}</p>
      {page.outline.map(({ occurrenceId, unavailable, before, after }) =>
        unavailable ? (
          <p key={occurrenceId}>{copy.unavailable}</p>
        ) : (
          <div key={occurrenceId} className="space-y-2 border-t py-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{labels[(after ?? before)!.kind]}</span>
              <ResourceIdentifier
                value={occurrenceId}
                label={m.studio_book_history_occurrence({}, options)}
                peers={peers}
                locale={locale}
              />
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              {[
                { label: copy.before, value: before },
                { label: copy.after, value: after },
              ].map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="studio-help">{label}</dt>
                  <dd className="break-words">
                    {value ? (
                      <>
                        <strong className="tabular-nums">{(value.ordinal + 1).toLocaleString(locale)}. </strong>
                        <bdi>{value.title}</bdi>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                          {value.parentId ? (
                            <>
                              <bdi>{value.parentTitle}</bdi>
                              <ResourceIdentifier
                                value={value.parentId}
                                label={labels.parent}
                                peers={[before?.parentId, after?.parentId].filter((id): id is string => !!id)}
                                locale={locale}
                              />
                            </>
                          ) : (
                            labels.root
                          )}
                        </div>
                      </>
                    ) : before ? (
                      copy.removed
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ),
      )}
    </div>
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
      <ResourceDetails
        label={m.catalogue_technical_details({}, { locale })}
        locale={locale}
        className="studio-technical"
      >
        <p className="break-all">
          {m.studio_book_history_occurrence({}, { locale })}{' '}
          <ResourceIdentifier
            full
            label={m.studio_book_history_occurrence({}, { locale })}
            value={item.occurrenceId}
            locale={locale}
          />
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
      </ResourceDetails>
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
  const loading = useRef(false);
  useEffect(() => {
    const paused = loading.current && comparison.kind === 'idle' && comparison.cursor;
    loading.current = comparison.kind === 'loading';
    if ((comparison.kind === 'ready' || comparison.kind === 'failed' || paused) && visit.isCurrent())
      heading.current?.focus();
  }, [comparison, visit]);
  const canResume = comparison.kind === 'idle' && !!(comparison.cursor || comparison.exact);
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
        <div className="flex flex-wrap items-start gap-3">
          {canResume && (
            <Button className={control} variant="outline" onClick={() => void visit.readComparison('resume')}>
              {outlineComparisonCopy(locale).more}
            </Button>
          )}
          <Button className={control} variant="outline" onClick={() => void visit.readComparison()}>
            {canResume ? copy.back : copy.first}
          </Button>
        </div>
      ) : null}
      {comparison.kind === 'loading' && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status">{copy.loading}</p>
          <Button className={control} variant="outline" disabled={comparison.pausing} onClick={visit.pauseComparison}>
            {releaseCopy[locale].pause}
          </Button>
        </div>
      )}
      {comparison.kind === 'failed' && (
        <p role="alert">{comparison.reason === 'unavailable' ? copy.failed : copy[comparison.reason]}</p>
      )}
      {comparison.kind === 'ready' && comparison.page.outline.length > 0 && (
        <OutlineChanges page={comparison.page} locale={locale} />
      )}
      {comparison.kind === 'ready' ? (
        comparison.page.items.length ? (
          <ul className="min-w-0 divide-y divide-border">
            {comparison.page.items.map((item, index) => (
              <li key={`${item.occurrenceId}:${item.language ?? ''}:${index}`} className="min-w-0 space-y-2 py-3">
                <ChangeRow item={item} locale={locale} />
              </li>
            ))}
          </ul>
        ) : !comparison.page.outline.length ? (
          <p role="status">{copy.empty}</p>
        ) : null
      ) : null}
      {(comparison.kind === 'ready' || (comparison.kind === 'failed' && !stale)) && (
        <div className="flex flex-wrap items-start gap-3 empty:hidden">
          {comparison.kind === 'ready' && (
            <VersionPages
              section={copy.heading}
              navigation={comparison.navigation}
              next={comparison.page.nextCursor}
              onMove={(movement) => void visit.readComparison(movement)}
            />
          )}
          {comparison.kind === 'failed' && comparison.reason === 'unavailable' ? (
            <Button className={control} variant="outline" onClick={() => void visit.readComparison('retry')}>
              {copy.retry}
            </Button>
          ) : null}
          {comparison.kind === 'failed' && comparison.cursor !== null ? (
            <Button className={control} variant="outline" onClick={() => void visit.readComparison()}>
              {copy.back}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
