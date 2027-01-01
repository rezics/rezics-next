import type { InteractiveSummary } from '@rezics/operations/interactive-post';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ActivityTime } from '@rezics/ui/relative-time';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { datedChoices } from '../../dated-choices';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserSessionOwner, type BrowserSessionOwnerSnapshot } from '../../reader/lifetime';
import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { PageHeading } from '../../shell/page-heading';
import { interactiveSize } from '../size';
import type { Role } from './address';
import { Detail } from './detail';
import { inspectable } from './management';
import { queueTitle, useReview, useReviewRead } from './session';
import { stateTitle } from './state';

type Filter = InteractiveSummary['state'] | 'all';
type Position = { filter: Filter; cursor: string | undefined; trail: PageTrail };
const first = (filter: Filter): Position => ({ filter, cursor: undefined, trail: startTrail(undefined) });
// Route changes remount this signed-in surface. Retain one bounded position, never its private rows.
const origins = new WeakMap<
  BrowserSessionOwnerSnapshot,
  { role: Role; locale: string; position: Position; opener: string }
>();
const filters: Filter[] = ['all', 'pending', 'approved', 'rejected', 'published', 'suspended', 'withdrawn'];

export function Queue({ roles, approvalId }: { roles: Role[]; approvalId: string | undefined }) {
  const { role } = useReview();
  const owner = browserSessionOwner.getSnapshot();
  const locale = getLocale();
  const [origin] = useState(() => {
    const saved = origins.get(owner);
    return saved?.role === role && saved.locale === locale && (!approvalId || saved.opener === approvalId)
      ? saved
      : undefined;
  });
  const [position, move] = useState(() => origin?.position ?? first(role === 'reviewer' ? 'pending' : 'all'));
  const returning = useRef(origin?.opener);
  useLayoutEffect(() => {
    if (approvalId) returning.current = approvalId;
    else origins.delete(owner);
  }, [owner, approvalId]);

  if (approvalId)
    return (
      <div className="grid min-w-0 gap-4">
        <Link
          preload={false}
          to="/studio/interactive"
          search={{ role }}
          className={buttonVariants({ variant: 'ghost', className: 'ui-control w-fit' })}
        >
          <ArrowLeft aria-hidden />
          {queueTitle(role)}
        </Link>
        <Detail key={approvalId} approvalId={approvalId} />
      </div>
    );

  return (
    <>
      <PageHeading>{m.studio_interactive_title()}</PageHeading>
      <Submissions roles={roles} position={position} move={move} returning={returning} />
    </>
  );
}

function Submissions({
  roles,
  position: { filter, cursor, trail },
  move,
  returning,
}: {
  roles: Role[];
  position: Position;
  move: (value: Position) => void;
  returning: RefObject<string | undefined>;
}) {
  const { role, accountId, call, current } = useReview();
  const locale = getLocale();
  const title = queueTitle(role);
  const section = useRef<HTMLElement>(null);
  const page = useReviewRead(JSON.stringify([role, filter, cursor]), async (signal) => {
    const response = await call(
      'list',
      { role, ...(filter === 'all' ? {} : { state: filter }), ...(cursor ? { cursor } : {}) },
      { signal },
    );
    return {
      items: response.items.filter((entry) => inspectable(role, accountId, entry)),
      next: response.next,
    };
  });

  const sparse = useSparseNavigation({
    cursor: cursor ?? null,
    next: page.value && !page.value.items.length ? page.value.next : null,
    prior: trail.prior,
    replace: (target) => {
      if (current()) move({ filter, cursor: target, trail });
    },
  });
  const busy = page.busy || sparse.pending;
  useLayoutEffect(() => {
    if (!returning.current || !page.value || !section.current || busy) return;
    const link = section.current.querySelector<HTMLAnchorElement>('[data-approval="' + returning.current + '"]');
    (link ?? section.current).focus();
    returning.current = undefined;
  }, [page.value, returning, busy]);

  function pager(footer = false) {
    return (
      <VisitedPageNavigation
        current={cursor}
        offered={sparse.pending || sparse.cycle ? null : page.value?.next}
        trail={trail}
        section={title}
        busy={busy}
        footer={footer}
        locale={locale}
        onSelect={(target, action) => {
          move({ filter, cursor: target, trail: advanceTrail(trail, cursor, target, action) });
          section.current?.focus();
        }}
      />
    );
  }

  const choices = datedChoices(page.value?.items ?? [], locale, (item) => ({
    id: item.approvalId,
    title: item.title || item.excerpt || m.threads_untitled(),
    context: (filter === 'all' ? stateTitle(item.state) + ' · ' : '') + interactiveSize(item.output.byteCount),
    at: item.createdAt,
  }));

  return (
    <section ref={section} tabIndex={-1} aria-label={title} aria-busy={busy} className="grid min-w-0 gap-2">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        {roles.length > 1 ? (
          <nav aria-label={m.studio_interactive_title()} className="flex flex-wrap items-center gap-1">
            {roles.map((value) => (
              <Link
                key={value}
                preload={false}
                to="/studio/interactive"
                search={{ role: value }}
                aria-current={role === value ? 'page' : undefined}
                className={buttonVariants({ variant: role === value ? 'secondary' : 'ghost', className: 'ui-control' })}
              >
                {queueTitle(value)}
              </Link>
            ))}
          </nav>
        ) : (
          <h2 className="text-lg font-semibold">{title}</h2>
        )}
        <div className="flex min-w-0 max-w-full items-center gap-2">
          <ChoiceField<Filter>
            aria-label={m.moderation_filter_status()}
            value={filter}
            className="ui-control w-auto"
            wrap
            items={filters
              .filter((value) => value !== 'withdrawn' || role === 'author')
              .map((value) => ({
                value,
                label: value === 'all' ? m.moderation_filter_all_status() : stateTitle(value),
              }))}
            onValueChange={(value) => move(first(value))}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target"
            disabled={busy}
            aria-label={m.creator_offers_refresh()}
            title={m.creator_offers_refresh()}
            onClick={page.refresh}
          >
            <RefreshCw aria-hidden />
          </Button>
        </div>
      </header>
      {pager()}
      {page.notice}
      {page.value && !choices.length && (
        <p role="status" className="border-t py-4 text-sm text-muted-foreground">
          {sparse.pending
            ? m.candidate_loading()
            : sparse.cycle
              ? m.studio_interactive_read_error()
              : page.value.next
                ? m.studio_interactive_sparse()
                : m.studio_interactive_empty()}
        </p>
      )}
      {!!choices.length && (
        <ol className="min-w-0 divide-y border-t">
          {choices.map((choice) => (
            <li key={choice.row.approvalId} className="group relative min-w-0 py-3 hover:bg-muted/40">
              <Link
                preload={false}
                to="/studio/interactive"
                search={{ role, approvalId: choice.row.approvalId }}
                data-approval={choice.row.approvalId}
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button ||
                    event.altKey ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey
                  )
                    return;
                  origins.set(browserSessionOwner.getSnapshot(), {
                    role,
                    locale,
                    position: { filter, cursor, trail },
                    opener: choice.row.approvalId,
                  });
                }}
                aria-label={choice.title + ' · ' + choice.detail}
                className="flex min-w-0 items-center gap-3 after:absolute after:inset-0 after:rounded-sm focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
              >
                <bdi className="min-w-0 flex-1 font-semibold wrap-anywhere group-hover:underline">{choice.title}</bdi>
                <ArrowRight aria-hidden className="size-4 shrink-0" />
              </Link>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground tabular-nums">
                <bdi>{choice.context}</bdi>
                {choice.date ? (
                  <time dateTime={choice.at}>{choice.date}</time>
                ) : (
                  <span className="[&_button]:relative">
                    <ActivityTime value={choice.at} locale={locale} inspect />
                  </span>
                )}
                {choice.reference && <bdi className="font-mono text-xs">{choice.reference}</bdi>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {!!choices.length && pager(true)}
    </section>
  );
}
