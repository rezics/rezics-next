import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { accountHref } from '../subject/subject-href';
import { actOnCatalogueReport, type CatalogueReportCommand } from './catalogue-reports-actions';
import {
  CATALOGUE_REPORTS_LIMIT,
  loadCatalogueReports,
  loadCatalogueSubject,
  prepareCatalogueReportsRead,
  type CatalogueReport,
  type CatalogueReportInput,
  type CatalogueReportKind,
  catalogueReportsReadKey,
  type CatalogueReportsRead,
  type CatalogueReportsReader,
  type CatalogueSubjectReader,
} from './catalogue-reports-read';
import { createCatalogueReportsJourney, type CatalogueReportsPageState } from './catalogue-reports-journey';
import { ModerationDisclosure, ModerationReadNotice } from './presentation';

const loading: CatalogueReportsPageState = { state: 'loading', reports: [], next: null };

export function catalogueReportsSearch(search: Record<string, unknown>): CatalogueReportInput {
  const filter = search.targetKind === 'account' ? ({ targetKind: 'account' } as const) : {};
  if (search.reportId !== undefined)
    return { ...filter, reportId: typeof search.reportId === 'string' ? search.reportId : '' };
  return typeof search.cursor === 'string' ? { ...filter, cursor: search.cursor } : filter;
}

export type CatalogueReportsViewProps = {
  page: CatalogueReportsPageState;
  onSelect: (reportId: string) => void;
  onReason: (reason: string) => void;
  onAct: (action: 'dismiss' | 'hide' | 'restore', reportId: string) => void;
  onRetryAction: () => void;
  onRetryPage: () => void;
  onRetrySubject: () => void;
  onRefresh: () => void;
  onNext: (cursor: string) => void;
  onRestart: () => void;
  targetKind?: CatalogueReportKind;
  onSelectKind?: (kind: CatalogueReportKind) => void;
};

function dateLabel(value: string) {
  return value
    .replace('T', ' ')
    .replace(/\.\d{3}Z$/u, ' UTC')
    .replace(/Z$/u, ' UTC');
}

function outcomeLabel(report: CatalogueReport) {
  if (report.outcome === 'actioned') return m.moderation_actioned();
  if (report.outcome === 'dismissed') return m.moderation_dismissed();
  if (report.outcome === 'withdrawn') return m.reporter_status_withdrawn();
  return null;
}

function actionLabel(action: 'dismiss' | 'hide' | 'restore') {
  if (action === 'dismiss') return m.moderation_dismiss();
  if (action === 'hide') return m.catalogue_reports_hide_subject();
  return m.catalogue_reports_restore_subject();
}

function reportVisibilityLabel(visibility: string): string {
  if (visibility === 'visible') return m.catalogue_reports_visibility_visible();
  if (visibility === 'hidden') return m.catalogue_reports_visibility_hidden();
  if (visibility === 'taken_down') return m.catalogue_reports_visibility_taken_down();
  return visibility;
}

export function CatalogueReportsView({
  page,
  onSelect,
  onReason,
  onAct,
  onRetryAction,
  onRetryPage,
  onRetrySubject,
  onRefresh,
  onNext,
  onRestart,
  targetKind = 'subject',
  onSelectKind,
}: CatalogueReportsViewProps) {
  if (page.state !== 'loaded') {
    const message =
      page.state === 'loading'
        ? m.moderation_queue_loading()
        : page.state === 'denied'
          ? m.moderation_queue_read_denied()
          : page.state === 'stale'
            ? m.moderation_queue_stale()
            : m.report_unavailable();
    const recovering = page.state !== 'loading' && page.state !== 'denied';
    const restart = page.state === 'stale';
    return (
      <section
        className={`mx-auto w-full ${page.state === 'loading' ? 'max-w-6xl' : 'max-w-3xl'} space-y-4 px-4 py-6 sm:px-8 sm:py-10`}
        aria-labelledby="catalogue-reports-heading"
      >
        <h1 id="catalogue-reports-heading" className="text-2xl font-semibold">
          {m.moderation_reports_heading()}
        </h1>
        <ModerationReadNotice message={message} role={recovering ? 'alert' : 'status'} busy={page.state === 'loading'}>
          {recovering ? (
            <Button type="button" onClick={restart ? onRestart : onRetryPage}>
              {restart ? m.moderation_queue_restart() : m.moderation_queue_retry()}
            </Button>
          ) : null}
        </ModerationReadNotice>
      </section>
    );
  }

  const selected = page.reports.find((report) => report.id === page.selectedId) ?? null;
  const next = page.next;
  const nextControl = next ? (
    <Button
      className={`${page.reports.length ? 'mt-2' : 'mt-5'} h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere`}
      variant="outline"
      onClick={() => onNext(next)}
    >
      {m.threads_next_page()}
    </Button>
  ) : null;
  const locked = ['sending', 'uncertain', 'confirmed', 'failed'].includes(page.action.state);
  const selecting = page.action.state === 'sending' || page.action.state === 'uncertain';
  const subjectSelected = selected?.target.kind === 'subject';
  const accountMayDismiss = page.account?.state === 'loaded' && page.account.canDismiss;
  const canRestore =
    page.subject.state === 'unavailable' || (page.subject.state === 'changed' && page.subject.visibility !== 'visible');
  const failedText =
    page.action.state !== 'failed'
      ? null
      : page.action.reason === 'conflict'
        ? m.moderation_queue_conflict()
        : page.action.reason === 'forbidden' || page.action.reason === 'sign-in'
          ? m.moderation_queue_denied()
          : page.action.reason === 'unavailable'
            ? m.moderation_bulk_unavailable()
            : m.report_unavailable();

  return (
    <section
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-10"
      aria-labelledby="catalogue-reports-heading"
    >
      <h1 id="catalogue-reports-heading" className="text-2xl font-semibold">
        {m.moderation_reports_heading()}
      </h1>
      {onSelectKind ? (
        <nav aria-label={m.moderation_scope_label()} className="mt-4 flex flex-wrap gap-2">
          {(['subject', 'account'] as const).map((kind) => (
            <Button
              key={kind}
              type="button"
              variant={kind === targetKind ? 'secondary' : 'outline'}
              aria-pressed={kind === targetKind}
              disabled={selecting}
              className="h-auto min-h-11 whitespace-normal"
              onClick={() => {
                if (kind !== targetKind) onSelectKind(kind);
              }}
            >
              {kind === 'subject' ? m.catalogue_reports_subject_reports() : m.catalogue_reports_account_reports()}
            </Button>
          ))}
        </nav>
      ) : null}
      {page.reports.length === 0 ? (
        <p className="mt-6 text-muted-foreground">
          {page.next ? m.moderation_queue_empty_next() : m.moderation_reports_empty()}
        </p>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.6fr)]">
          <nav aria-label={m.moderation_reports_tab()} className="grid content-start gap-2">
            {page.reports.map((report) => (
              <Button
                key={report.id}
                type="button"
                variant={report.id === page.selectedId ? 'secondary' : 'outline'}
                aria-pressed={report.id === page.selectedId}
                onClick={() => onSelect(report.id)}
                className="grid h-auto min-h-11 w-full gap-1 whitespace-normal break-all p-3 text-start"
              >
                <span className="font-medium">{report.target.id}</span>
                <span className="text-sm text-muted-foreground">
                  {dateLabel(report.createdAt)}
                  {outcomeLabel(report) ? ` · ${outcomeLabel(report)}` : ''}
                </span>
              </Button>
            ))}
            {nextControl}
          </nav>
          {selected ? (
            <div className="min-w-0 space-y-4">
              <article className="min-w-0" aria-label={m.moderation_queue_submission()}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold">{m.moderation_queue_submission()}</h2>
                    <p className="mt-1 break-all text-sm text-muted-foreground">{selected.id}</p>
                  </div>
                  {outcomeLabel(selected) ? (
                    <span className="text-sm font-medium">{outcomeLabel(selected)}</span>
                  ) : null}
                </div>
                <dl className="mt-5 grid gap-3 text-sm">
                  <div>
                    <dt className="font-medium">{m.moderation_reason_label()}</dt>
                    <dd className="mt-1">{selected.reason}</dd>
                  </div>
                  {selected.evidence ? (
                    <div>
                      <dt className="font-medium">{m.moderation_queue_submission()}</dt>
                      <dd className="mt-1 whitespace-pre-wrap break-words">{selected.evidence}</dd>
                    </div>
                  ) : null}
                </dl>
                {subjectSelected ? (
                  <section
                    className="mt-6 rounded-xl bg-muted/50 p-4"
                    aria-label={m.catalogue_reports_current_subject()}
                  >
                    <h3 className="font-semibold">{m.catalogue_reports_current_subject()}</h3>
                    {page.subject.state === 'loading' || page.subject.state === 'idle' ? (
                      <p role="status" className="mt-2 text-sm text-muted-foreground">
                        {m.moderation_queue_loading()}
                      </p>
                    ) : page.subject.state === 'loaded' ? (
                      <div className="mt-2 break-words text-sm">
                        <p className="font-medium">{page.subject.subject.label}</p>
                        {page.subject.subject.description ? (
                          <p className="mt-1 whitespace-pre-wrap">{page.subject.subject.description}</p>
                        ) : null}
                        <p className="text-muted-foreground">{page.subject.subject.type}</p>
                        <p className="break-all text-muted-foreground">{page.subject.subject.id}</p>
                      </div>
                    ) : page.subject.state === 'error' ? (
                      <div className="mt-2">
                        <p role="alert" className="text-sm text-muted-foreground">
                          {m.moderation_appeals_read_unavailable()}
                        </p>
                        <Button className="mt-2" size="sm" variant="outline" onClick={onRetrySubject}>
                          {m.moderation_queue_retry()}
                        </Button>
                      </div>
                    ) : page.subject.state === 'changed' ? (
                      <p role="status" className="mt-2 text-sm">
                        {m.catalogue_reports_visibility_confirmed({
                          visibility: reportVisibilityLabel(page.subject.visibility),
                        })}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">{m.moderation_target_unavailable()}</p>
                    )}
                  </section>
                ) : (
                  <section className="mt-6 rounded-xl bg-muted/50 p-4">
                    <dl className="text-sm">
                      <dt className="font-semibold">{m.lifecycle_account_id()}</dt>
                      <dd className="mt-1 break-all">{selected.target.id}</dd>
                    </dl>
                    {page.account?.state === 'loading' ? (
                      <p role="status" className="mt-2 text-sm text-muted-foreground">
                        {m.moderation_queue_loading()}
                      </p>
                    ) : null}
                    {page.account?.state === 'error' ? (
                      <ModerationReadNotice message={m.report_unavailable()} role="alert">
                        <Button type="button" variant="outline" onClick={onRetrySubject}>
                          {m.moderation_queue_retry()}
                        </Button>
                      </ModerationReadNotice>
                    ) : null}
                    {page.account?.state === 'loaded' &&
                      (page.account.profile ? (
                        <dl className="mt-3 text-sm">
                          <dt className="font-semibold">{m.moderation_current_target_label()}</dt>
                          <dd className="mt-1 break-all">
                            <a
                              className="text-primary underline underline-offset-4"
                              href={accountHref(getLocale(), page.account.profile.handle)}
                            >
                              {page.account.profile.displayName && `${page.account.profile.displayName} · `}@
                              {page.account.profile.handle}
                            </a>
                          </dd>
                        </dl>
                      ) : (
                        <p className="mt-2 text-sm text-muted-foreground">{m.moderation_target_unavailable()}</p>
                      ))}
                  </section>
                )}
                {!page.command && page.action.state === 'uncertain' ? (
                  <div className="mt-5">
                    <p role="alert" className="text-sm text-destructive">
                      {m.moderation_queue_uncertain()}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">{m.moderation_queue_retry_hint()}</p>
                    <Button className="mt-3" onClick={onRetryAction}>
                      {m.moderation_queue_retry_action()}
                    </Button>
                  </div>
                ) : null}
                {!page.command && failedText ? (
                  <div className="mt-5">
                    <p role="alert" className="text-sm text-destructive">
                      {failedText}
                    </p>
                    <Button className="mt-3" variant="outline" onClick={onRefresh}>
                      {m.moderation_queue_refresh()}
                    </Button>
                  </div>
                ) : null}
                {page.action.state === 'invalid' ? (
                  <p role="alert" className="mt-4 text-sm text-destructive">
                    {m.moderation_queue_reason_invalid()}
                  </p>
                ) : null}
                {!page.command && page.action.state === 'confirmed' && page.action.result.kind === 'dismissed' ? (
                  <p role="status" className="mt-5 text-sm font-medium">
                    {m.moderation_dismissed()}
                  </p>
                ) : null}
                {!page.command && page.action.state === 'confirmed' && page.action.result.kind === 'visibility' ? (
                  <p role="status" className="mt-5 text-sm font-medium">
                    {m.catalogue_reports_visibility_confirmed({
                      visibility: reportVisibilityLabel(page.action.result.visibility),
                    })}
                  </p>
                ) : null}
                {!page.command && (page.action.state === 'confirmed' || page.action.state === 'failed') ? (
                  <Button className="mt-4" variant="outline" onClick={onRefresh}>
                    {m.moderation_queue_refresh()}
                  </Button>
                ) : null}
                {selected.outcome === null && (subjectSelected || accountMayDismiss) ? (
                  <Button
                    className="mt-5"
                    type="button"
                    variant="outline"
                    disabled={locked}
                    onClick={() => onAct('dismiss', selected.id)}
                  >
                    {m.moderation_dismiss()}
                  </Button>
                ) : null}
                {subjectSelected && selected.outcome === null && page.subject.state === 'loaded' ? (
                  <fieldset className="mt-6 grid gap-3 border-t pt-5" disabled={locked}>
                    <label className="grid gap-2 text-sm font-medium">
                      {m.moderation_reason_label()}
                      <Textarea
                        value={page.reason}
                        maxLength={1024}
                        onChange={(event) => onReason(event.currentTarget.value)}
                      />
                    </label>
                    <Button className="justify-self-start" type="button" onClick={() => onAct('hide', selected.id)}>
                      {m.catalogue_reports_hide_subject()}
                    </Button>
                  </fieldset>
                ) : null}
                {subjectSelected && canRestore && (selected.outcome === null || selected.outcome === 'actioned') ? (
                  <fieldset className="mt-6 grid gap-3 border-t pt-5" disabled={locked}>
                    <label className="grid gap-2 text-sm font-medium">
                      {m.moderation_reason_label()}
                      <Textarea
                        value={page.reason}
                        maxLength={1024}
                        onChange={(event) => onReason(event.currentTarget.value)}
                      />
                    </label>
                    <Button type="button" variant="outline" onClick={() => onAct('restore', selected.id)}>
                      {m.catalogue_reports_restore_subject()}
                    </Button>
                  </fieldset>
                ) : null}
              </article>
              {page.command ? (
                <section
                  className="min-w-0 rounded-2xl bg-muted/40 p-4 sm:p-6"
                  aria-label={actionLabel(page.command.input.action)}
                >
                  <h2 className="text-lg font-semibold">{actionLabel(page.command.input.action)}</h2>
                  <dl className="mt-4 grid gap-3 text-sm">
                    <div>
                      <dt className="font-medium">{m.moderation_queue_submission()}</dt>
                      <dd className="mt-1 break-all">{page.command.report.id}</dd>
                    </div>
                    <div>
                      <dt className="font-medium">
                        {page.command.report.target.kind === 'account'
                          ? m.lifecycle_account_id()
                          : m.catalogue_reports_current_subject()}
                      </dt>
                      <dd className="mt-1 break-all">{page.command.report.target.id}</dd>
                    </div>
                    {'reason' in page.command.input ? (
                      <div>
                        <dt className="font-medium">{m.moderation_reason_label()}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words">{page.command.input.reason}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {page.action.state === 'sending' ? (
                    <p role="status" className="mt-5 text-sm text-muted-foreground">
                      {m.moderation_queue_loading()}
                    </p>
                  ) : null}
                  {page.action.state === 'uncertain' ? (
                    <div className="mt-5">
                      <p role="alert" className="text-sm text-destructive">
                        {m.moderation_queue_uncertain()}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">{m.moderation_queue_retry_hint()}</p>
                      <Button className="mt-3" onClick={onRetryAction}>
                        {m.moderation_queue_retry_action()}
                      </Button>
                    </div>
                  ) : null}
                  {failedText ? (
                    <div className="mt-5">
                      <p role="alert" className="text-sm text-destructive">
                        {failedText}
                      </p>
                    </div>
                  ) : null}
                  {page.action.state === 'confirmed' && page.action.result.kind === 'dismissed' ? (
                    <p role="status" className="mt-5 text-sm font-medium">
                      {m.moderation_dismissed()}
                    </p>
                  ) : null}
                  {page.action.state === 'confirmed' && page.action.result.kind === 'visibility' ? (
                    <p role="status" className="mt-5 text-sm font-medium">
                      {m.catalogue_reports_visibility_confirmed({
                        visibility: reportVisibilityLabel(page.action.result.visibility),
                      })}
                    </p>
                  ) : null}
                  {page.action.state === 'confirmed' || page.action.state === 'failed' ? (
                    <Button className="mt-4" variant="outline" onClick={onRefresh}>
                      {m.moderation_queue_refresh()}
                    </Button>
                  ) : null}
                  <ModerationDisclosure label={m.moderation_queue_submission()} className="mt-5">
                    <dl className="mt-4 grid gap-3 text-sm">
                      <div>
                        <dt className="font-medium">{m.moderation_reason_label()}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words">{page.command.report.reason}</dd>
                      </div>
                      {page.command.report.revisionId ? (
                        <div>
                          <dt className="font-medium">{m.moderation_reported_revision_label()}</dt>
                          <dd className="mt-1 break-all">{page.command.report.revisionId}</dd>
                        </div>
                      ) : null}
                      {page.command.report.evidence ? (
                        <div>
                          <dt className="font-medium">{m.moderation_queue_submission()}</dt>
                          <dd className="mt-1 whitespace-pre-wrap break-words">{page.command.report.evidence}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </ModerationDisclosure>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
      {page.reports.length === 0 ? nextControl : null}
      {page.reports.length > 0 && page.next ? (
        <p className="sr-only" aria-live="polite">
          {m.moderation_queue_next_hint()}
        </p>
      ) : null}
    </section>
  );
}

export function CatalogueReportsCurrent({
  initial,
  readPage,
  readSubject,
  action,
  onNext,
  onRestart,
  onSelectKind,
}: {
  initial: CatalogueReportsRead;
  readPage: CatalogueReportsReader;
  readSubject: CatalogueSubjectReader;
  action: CatalogueReportCommand;
  onNext: (cursor: string) => void;
  onRestart: () => void;
  onSelectKind?: (kind: CatalogueReportKind) => void;
}) {
  const cache = useQueryClient();
  const [original] = useState({ cache, initial, readPage, readSubject, action });
  const journey = useMemo(() => createCatalogueReportsJourney(original), [original]);
  const [page, setPage] = useState(() => journey.snapshot());
  useEffect(() => {
    const unsubscribe = journey.subscribe(() => setPage(journey.snapshot()));
    setPage(journey.snapshot());
    const current = journey.snapshot();
    if (current.state === 'loaded' && current.selectedId) void journey.select(current.selectedId);
    return () => {
      unsubscribe();
      journey.retire();
    };
  }, [journey]);
  if (cache !== original.cache || initial !== original.initial) journey.retire();
  return (
    <CatalogueReportsView
      page={page}
      onSelect={(id) => void journey.select(id)}
      onReason={journey.changeReason}
      onAct={journey.act}
      onRetryAction={journey.retryAction}
      onRetryPage={journey.retryPage}
      onRetrySubject={journey.retrySubject}
      onRefresh={journey.refresh}
      onNext={onNext}
      onRestart={onRestart}
      {...(onSelectKind ? { onSelectKind, targetKind: initial.targetKind ?? 'subject' } : {})}
    />
  );
}

const nativeAction: CatalogueReportCommand = async (input) => actOnCatalogueReport({ data: input });

export function CatalogueReportsVisit({
  cursor,
  reportId,
  targetKind,
  onNext,
  onRestart,
  onSelectKind,
}: CatalogueReportInput & {
  onNext: (cursor: string) => void;
  onRestart: () => void;
  onSelectKind: (kind: CatalogueReportKind) => void;
}) {
  const cache = useQueryClient();
  const [visit, setVisit] = useState<{ initial: CatalogueReportsRead; readPage: CatalogueReportsReader } | null>(null);
  const [readError, setReadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setVisit(null);
    setReadError(false);
    const pageReader: CatalogueReportsReader = (input) =>
      prepareCatalogueReportsRead(
        cache,
        input.cursor,
        async (data) => loadCatalogueReports({ data }),
        controller.signal,
        input.reportId,
        input.targetKind,
      );
    const selection = reportId === undefined ? (cursor ? { cursor } : {}) : { reportId };
    void pageReader(targetKind ? { ...selection, targetKind } : selection)
      .then((initial) => {
        if (current) setVisit({ initial, readPage: pageReader });
      })
      .catch(() => {
        if (current) setReadError(true);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [cache, cursor, reportId, targetKind, readAttempt]);
  if (readError)
    return (
      <CatalogueReportsView
        page={{ state: 'error', reports: [], next: null }}
        onSelect={() => {}}
        onReason={() => {}}
        onAct={() => {}}
        onRetryAction={() => {}}
        onRetryPage={() => setReadAttempt((attempt) => attempt + 1)}
        onRetrySubject={() => {}}
        onRefresh={() => {}}
        onNext={onNext}
        onRestart={onRestart}
      />
    );
  if (!visit)
    return (
      <CatalogueReportsView
        page={loading}
        onSelect={() => {}}
        onReason={() => {}}
        onAct={() => {}}
        onRetryAction={() => {}}
        onRetryPage={() => {}}
        onRetrySubject={() => {}}
        onRefresh={() => {}}
        onNext={onNext}
        onRestart={onRestart}
      />
    );
  const readSubject: CatalogueSubjectReader = (subjectId, reportId) =>
    loadCatalogueSubject({ data: { subjectId, reportId } });
  return (
    <CatalogueReportsCurrent
      key={visit.initial.readerBinding?.id ?? catalogueReportsReadKey(cursor, reportId, targetKind)}
      initial={visit.initial}
      readPage={visit.readPage}
      readSubject={readSubject}
      action={nativeAction}
      onNext={onNext}
      onRestart={onRestart}
      {...(reportId === undefined ? { onSelectKind } : {})}
    />
  );
}

export { CATALOGUE_REPORTS_LIMIT };
