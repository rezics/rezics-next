import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import type { VndbResultRow } from './result-export';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportDetails, ImportTarget } from './presentation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import { withSubjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { importLibraryReturnHref } from '../showcase-import-return/address';

function resultLabel(status: VndbResultRow['status'], current: boolean): string {
  if (status === 'applied') return m.library_bangumi_result_applied();
  if (status === 'skipped') return m.library_vndb_result_unchanged();
  if (status === 'stale') return current ? m.library_bangumi_result_stale() : m.library_bangumi_label_outcome_stale();
  if (status === 'unsupported') return m.library_bangumi_result_unsupported();
  if (status === 'failed') return current ? m.library_vndb_result_rejected() : m.library_vndb_progress_failed();
  if (status === 'unavailable') return m.library_vndb_score_result_unavailable();
  if (status === 'unattempted') return m.library_bangumi_result_unattempted();
  if (status === 'applying') return m.library_vndb_effect_applying();
  if (status === 'refused') return m.library_vndb_apply_refused();
  return m.library_vndb_result_uncertain();
}

type ResultContext = { stage: 'current'; titles: Map<number, string> } | { stage: 'withdrawn' | 'removed' };

export function VndbResultList({ rows, context }: { rows: readonly VndbResultRow[]; context: ResultContext }) {
  if (!rows.length) return null;
  const locale = getLocale();
  const results = rows.map((effect) => {
    const { ordinal, kind, reviewId, targetId } = effect;
    const position = m.rwimportjump_position({ position: ordinal + 1 });
    const action = kind === 'score' ? m.library_vndb_score_effect() : m.library_vndb_entry_state_effect();
    const row = position + ' · ' + action;
    const title = context.stage === 'current' ? context.titles.get(ordinal) : undefined;
    const status = resultLabel(effect.status, context.stage === 'current');
    const subject = targetId ? subjectHref({ id: targetId, label: '' }, locale).href : null;
    const href =
      !subject || context.stage === 'removed'
        ? subject
        : withSubjectVisitReturn(subject, importLibraryReturnHref(locale), locale);
    return { key: [ordinal, kind, reviewId].join(':'), effect, row, title, status, href };
  });
  const ties = identityPeers(
    results,
    (item) => item.effect.reviewId,
    (item) => [item.row, item.status],
  );
  return (
    <>
      <ImportBatchList>
        {results.map(({ key, effect, row, title, status, href }) => {
          const { ordinal, kind, reviewId, targetId } = effect;
          const peers = ties.get(reviewId);
          const identity = [row, status, peers && shortenIdentifier(reviewId, peers)].filter(Boolean).join(' · ');
          return (
            <ImportBatchItem
              key={key}
              title={
                <span className="flex flex-wrap items-baseline gap-x-2">
                  {title && <bdi>{title}</bdi>}
                  <span className={title ? 'text-sm font-normal text-muted-foreground' : undefined}>{row}</span>
                  {peers && <ResourceIdentifier label={row} value={reviewId} peers={peers} />}
                </span>
              }
              data-vndb-result={
                effect.status === 'uncertain' || effect.status === 'refused' ? 'pending' : effect.status
              }
              data-vndb-row={ordinal}
              data-vndb-effect={effect.settled ? undefined : kind}
              data-vndb-review-id={effect.settled ? undefined : reviewId}
            >
              {context.stage === 'current' && href && <ImportTarget target={targetId} href={href} context={identity} />}
              <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
                <p>{status}</p>
                {context.stage !== 'current' && href && (
                  <a
                    href={href}
                    {...(context.stage === 'withdrawn' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className="ui-touch-target underline underline-offset-2"
                  >
                    {m.library_archive_entry_subject()}
                    <span className="sr-only">
                      {' '}
                      · {identity}
                      {context.stage === 'withdrawn' ? ' · ' + m.books_catalogue_new_tab() : ''}
                    </span>
                  </a>
                )}
              </div>
            </ImportBatchItem>
          );
        })}
      </ImportBatchList>
      <ImportDetails title={m.library_vndb_receipt_references()}>
        <ul role="list" className="divide-y text-sm">
          {results.map(({ key, effect, row, status }) => {
            const { reviewId, targetId } = effect;
            const label = row + ' · ' + status;
            return (
              <li
                key={key}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 wrap-anywhere"
              >
                <span>{label}</span>
                <span className="flex flex-wrap items-baseline gap-x-3 text-muted-foreground">
                  <span>
                    {m.library_vndb_review_reference()}{' '}
                    <ResourceIdentifier
                      label={m.library_vndb_review_reference() + ' · ' + label}
                      value={reviewId}
                      peers={ties.get(reviewId)}
                    />
                  </span>
                  {targetId && context.stage !== 'removed' && (
                    <span>
                      {m.library_entry_review_subject()}{' '}
                      <ResourceIdentifier label={m.library_entry_review_subject() + ' · ' + label} value={targetId} />
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </ImportDetails>
    </>
  );
}
