import { IdentifierDetail } from '../resource-identifier';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import type { SyntheticEvent } from 'react';
import { usePrivateReportOrigin, usePrivateReportPayload } from './activity/statistics/private-report-current-origin';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ArrowLeftIcon, ArrowRightIcon, RefreshCwIcon } from 'lucide-react';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { personalToolLink, PersonalToolReturn } from './personal-tool-return';
import { PageHeading } from '../shell/page-heading';
import { accountHref } from '../subject/subject-href';
import { privateFollowCountsHref } from './private-follow-counts-link';
import { FollowCountContextRecovery } from './follow-count-context-recovery';
import { followCountsSearch, type FollowCountsSearch } from './follow-count-address';
import type { FollowCountState } from './follow-count-result';
import { privateFollowCountsQuery, type FollowCountsRead, type FollowCountsReader } from './private-follow-counts';

const countLinkClass = `${personalToolLink} text-primary underline`;

function CountOutcome({
  value,
  context,
  headingId,
}: {
  value: FollowCountState;
  context: FollowCountsSearch;
  headingId: string;
}) {
  if (value.state === 'ready')
    return (
      <p
        data-follow-count={value.count}
        className={`leading-tight font-semibold tracking-tight tabular-nums ${value.count >= 1_000_000_000_000 ? 'text-xl' : 'text-3xl sm:text-4xl'}`}
      >
        {new Intl.NumberFormat(getLocale()).format(value.count)}
      </p>
    );
  const text =
    value.state === 'loading'
      ? m.library_follow_counts_loading()
      : value.state === 'closed'
        ? m.platform_closed_heading()
        : value.state === 'denied'
          ? m.library_follow_counts_denied()
          : value.state === 'signed-out'
            ? m.library_sign_in()
            : m.library_follow_counts_unavailable();
  const retryAfter = 'retryAfter' in value ? value.retryAfter : undefined;
  const retryDate = retryAfter ? Date.parse(retryAfter) : NaN;
  const retryText =
    retryAfter && /^\d+$/.test(retryAfter)
      ? m.library_follow_counts_retry_after({ value: retryAfter })
      : Number.isFinite(retryDate)
        ? m.library_follow_counts_retry_at({
            value: new Intl.DateTimeFormat(getLocale(), { dateStyle: 'short', timeStyle: 'short' }).format(retryDate),
          })
        : null;
  return (
    <div
      className="min-w-0 space-y-2"
      role={value.state === 'loading' ? 'status' : 'alert'}
      aria-labelledby={headingId}
    >
      <p>{text}</p>
      {retryText ? <p className="text-sm text-muted-foreground">{retryText}</p> : null}
      {value.state === 'signed-out' ? (
        <a
          className={countLinkClass}
          aria-describedby={headingId}
          href={`/auth/sign-in?return_to=${encodeURIComponent(
            context.targetType && context.targetId
              ? (privateFollowCountsHref({ targetType: context.targetType, targetId: context.targetId }) ??
                  `/${getLocale()}/library/follow-counts`)
              : `/${getLocale()}/library/follow-counts`,
          )}`}
        >
          {m.account_sign_in()}
        </a>
      ) : null}
    </div>
  );
}

export function PrivateFollowCountsPageView({
  page,
  viewer,
  busy = false,
  onReload,
  targetCurrent,
}: {
  page: FollowCountsRead;
  viewer?: string | undefined;
  busy?: boolean;
  onReload?: () => void;
  targetCurrent?: () => boolean;
}) {
  const context = page.context;
  const own = !context.invalidContext && !context.targetType && !busy ? page.own : undefined;
  const readyTarget = !busy && page.target?.state === 'ready' && targetCurrent?.();
  const realm = readyTarget && context.targetType === 'realm';
  function guardReturn(event: SyntheticEvent<HTMLAnchorElement>) {
    if (!targetCurrent?.()) event.preventDefault();
  }
  return (
    <article className="mx-auto min-w-0 max-w-4xl space-y-5 text-foreground wrap-anywhere">
      <header className="space-y-2">
        <PersonalToolReturn />
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <PageHeading>{m.library_follow_counts_heading()}</PageHeading>
          {onReload ? (
            <Button
              type="button"
              variant="outline"
              className="ui-control text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              disabled={busy}
              onClick={onReload}
            >
              <RefreshCwIcon aria-hidden="true" />
              {m.library_follow_counts_reload()}
            </Button>
          ) : null}
        </div>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {m.library_follow_counts_description()}
        </p>
      </header>
      <div className="grid min-w-0 divide-y border-t md:grid-cols-2 md:divide-x md:divide-y-0">
        <section className="min-w-0 space-y-2 py-5 md:pe-6" aria-labelledby="outgoing-count-heading" aria-busy={busy}>
          <h2 id="outgoing-count-heading" className="font-medium">
            {m.library_follow_counts_outgoing()}
          </h2>
          <CountOutcome value={page.outgoing} context={context} headingId="outgoing-count-heading" />
          <a href={`/${getLocale()}/library/following`} className={countLinkClass}>
            {m.library_nav_following()}
            <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0" />
          </a>
        </section>
        <section className="min-w-0 space-y-2 py-5 md:ps-6" aria-labelledby="target-count-heading" aria-busy={busy}>
          <h2 id="target-count-heading" className="font-medium">
            {own
              ? m.library_follow_counts_own()
              : realm
                ? m.rwrealmcounts_followers()
                : m.library_follow_counts_target()}
          </h2>
          {own ? (
            <>
              <CountOutcome value={own.result} context={context} headingId="target-count-heading" />
              {own.handle && own.result.state === 'ready' && targetCurrent?.() && (
                <a
                  href={accountHref(getLocale(), own.handle)}
                  className={countLinkClass}
                  onClick={guardReturn}
                  onAuxClick={guardReturn}
                  onContextMenu={guardReturn}
                >
                  @{own.handle}
                  <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                </a>
              )}
            </>
          ) : context.invalidContext ? (
            <FollowCountContextRecovery viewer={viewer} />
          ) : context.targetType && context.targetId ? (
            <>
              <CountOutcome
                value={page.target ?? (busy ? { state: 'loading' } : { state: 'unavailable' })}
                context={context}
                headingId="target-count-heading"
              />
              {realm ? (
                <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                  {m.rwcountback_membership()}
                </p>
              ) : null}
              {realm || (readyTarget && context.targetType === 'collection') ? (
                <a
                  href={
                    realm
                      ? `/${getLocale()}/realms/${encodeURIComponent(context.targetId)}/manage`
                      : `/${getLocale()}/collections/${encodeURIComponent(context.targetId)}`
                  }
                  className={countLinkClass}
                  onClick={guardReturn}
                  onAuxClick={guardReturn}
                  onContextMenu={guardReturn}
                >
                  <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                  {realm ? m.rw_realm_manage() : m.rw_collections_back()}
                </a>
              ) : null}
              {page.target?.state === 'ready' ? (
                <details className="text-sm text-muted-foreground">
                  <LibraryDisclosureSummary className="cursor-pointer">
                    {context.targetType === 'collection'
                      ? m.library_follow_count_context_collection()
                      : context.targetType === 'realm'
                        ? m.library_following_kind_realm()
                        : m.library_follow_count_context_subject()}
                  </LibraryDisclosureSummary>
                  <dl>
                    <IdentifierDetail label={m.library_follow_count_context_id_label()} value={context.targetId} />
                  </dl>
                </details>
              ) : null}
            </>
          ) : (
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              {m.library_follow_counts_context_help()}
            </p>
          )}
        </section>
      </div>
    </article>
  );
}

function reportAddress(context: FollowCountsSearch, locale: string): string {
  return JSON.stringify([context.targetType, context.targetId, !!context.invalidContext, locale]);
}

function reportAddressAt(href: string, locale: string): string {
  const url = new URL(href, 'https://report.invalid');
  const parts = url.pathname.replace(/\/$/, '').split('/').filter(Boolean);
  return parts.at(-1) === 'follow-counts' && parts.at(-2) === 'library' && parts.length <= 3
    ? reportAddress(followCountsSearch(Object.fromEntries(url.searchParams)), parts.length === 3 ? parts[0]! : locale)
    : href;
}

export function PrivateFollowCountsPage({
  context: input,
  read,
}: {
  context: FollowCountsSearch;
  read?: FollowCountsReader;
}) {
  const client = useQueryClient();
  const context = followCountsSearch(input);
  const locale = getLocale();
  const { origin, value, hydrated } = usePrivateReportOrigin(
    reportAddress(context, locale),
    locale,
    (href) => reportAddressAt(href, locale),
    false,
  );
  const enrolled = origin.capture('personal_library');
  const current = () => enrolled() && origin.read().owner === value.owner && origin.read().subject === value.subject;
  const lifetime = { key: origin.version('personal_library'), isCurrent: current, locale };
  const options = privateFollowCountsQuery(
    { subject: value.subject ?? '', csrfToken: value.csrfToken },
    context,
    read,
    lifetime,
  );
  const query = useQuery({
    ...options,
    enabled: hydrated && current(),
  });
  const capturePayload = usePrivateReportPayload(client, options.queryKey);
  const sameRead = capturePayload(query.data);
  const sameReload = capturePayload(query.data, false);
  const busy =
    !hydrated ||
    (!value.unavailable && value.state !== 'signed-out' && !value.authority) ||
    (current() && (query.isPending || query.isFetching));
  const outcome: FollowCountState = {
    state: !hydrated
      ? 'loading'
      : value.state === 'signed-out'
        ? 'signed-out'
        : value.unavailable
          ? 'unavailable'
          : value.state === 'unknown'
            ? 'loading'
            : !value.subject
              ? 'unavailable'
              : value.authority && !current()
                ? 'closed'
                : busy || !value.authority
                  ? 'loading'
                  : 'unavailable',
  };
  const candidate = query.data;
  const actualContext = followCountsSearch(candidate?.context);
  const matches =
    candidate &&
    candidate.locale === locale &&
    actualContext.targetType === context.targetType &&
    actualContext.targetId === context.targetId &&
    !!actualContext.invalidContext === !!context.invalidContext &&
    (candidate.viewer === null
      ? candidate.outgoing.state !== 'ready' && candidate.target?.state !== 'ready' && !candidate.own
      : candidate.viewer.subject === value.subject);
  const accepted = hydrated && current() && sameRead() && !query.isFetching && matches ? candidate : undefined;
  // Recheck the exact read on activation, including the gap before a reload or invalidation repaints.
  function targetCurrent() {
    if (!accepted || !current() || !sameRead()) return false;
    const state = client.getQueryState(options.queryKey);
    return state?.fetchStatus === 'idle' && !state.isInvalidated;
  }
  const page: FollowCountsRead = accepted ?? {
    context,
    outgoing: outcome,
    target: context.targetType && context.targetId ? outcome : null,
  };
  return (
    <PrivateFollowCountsPageView
      key={lifetime.key}
      viewer={accepted?.viewer?.subject}
      page={page}
      busy={busy}
      {...(query.isFetchedAfterMount && !query.isStale ? { targetCurrent } : {})}
      {...(hydrated && current()
        ? {
            onReload: () => {
              if (current() && sameReload() && client.getQueryState(options.queryKey)?.fetchStatus !== 'fetching')
                void query.refetch();
            },
          }
        : {})}
    />
  );
}
