import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ArrowRight, Globe, LockKeyhole, RefreshCw } from 'lucide-react';
import { PlatformReturn } from '../return-link';
import { ExposureReview, actionLabel, controlClass } from './review';
import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import type { Action, ExposureQuery, ExposureReaderEnvelope, Intent, Outcome, Page } from './data';
import { ExposureOperation } from './operation';
import { useExposureVisit, type ExposureBoundIO } from './lifetime';

type StandaloneIO = {
  read(query?: ExposureQuery): Promise<Page>;
  change(intent: Intent, query?: ExposureQuery): Promise<Outcome>;
};
type ViewProps = {
  page: Page;
  selection: ExposureQuery;
  intent: Intent | null;
  outcome: Outcome | null;
  busy: boolean;
  canReview: boolean;
  canSend: boolean;
  onReload(): void;
  onFirstPage(): void;
  onNextPage(): void;
  onReview(group: string, action: Action): void;
  onConfirm(): void;
  onCancel(): void;
};

function GroupName({ group }: { group: string }) {
  return (
    <bdi>
      {group.split('_').map((part, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <>
              _<wbr />
            </>
          )}
          {part}
        </Fragment>
      ))}
    </bdi>
  );
}

function ExposureView({
  page,
  selection,
  intent,
  outcome,
  busy,
  canReview,
  canSend,
  onReload,
  onFirstPage,
  onNextPage,
  onReview,
  onConfirm,
  onCancel,
}: ViewProps) {
  const offered =
    page.status === 'ready' ? (['open', 'close'] as const).filter((action) => page.current.actions[action]) : [];
  const current = page.status === 'ready' ? page.current : null;
  const discovery = page.discovery.status === 'available' ? page.discovery.groups.slice(0, 20) : null;
  const at = current?.exposureGroups[0]?.at;
  const groups = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement>(null);
  const review = useRef<HTMLElement>(null);
  const focusAfter = useRef<'groups' | 'review' | 'opener' | null>(null);
  useLoadingFeedback(busy);
  useLayoutEffect(() => {
    if (busy || !focusAfter.current) return;
    const target =
      focusAfter.current === 'review'
        ? review.current
        : focusAfter.current === 'opener' && opener.current?.isConnected && !opener.current.matches(':disabled')
          ? opener.current
          : groups.current;
    (target ?? groups.current)?.focus();
    focusAfter.current = null;
  }, [busy, page, intent, outcome]);

  const selected = current && intent && current.exposureGroups.some((row) => row.group === intent.group);
  const change =
    intent && current ? (
      <ExposureReview
        ref={review}
        intent={intent}
        outcome={outcome}
        busy={busy}
        canSend={canSend}
        onCancel={() => {
          focusAfter.current = 'opener';
          onCancel();
        }}
        onConfirm={() => {
          focusAfter.current = 'review';
          onConfirm();
        }}
      />
    ) : null;
  return (
    <article className="@container mx-auto w-full min-w-0 max-w-4xl space-y-6 pb-8 wrap-anywhere">
      <header className="space-y-3">
        <PlatformReturn to="staff" />
        <PageHeading>{m.exposure_title()}</PageHeading>
      </header>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h2
              ref={groups}
              tabIndex={-1}
              id="exposure-groups-heading"
              className="scroll-mt-24 text-xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              {m.exposure_groups()}
            </h2>
            {!current && (
              <p role="status" className="max-w-prose font-medium">
                {page.status === 'signed-out'
                  ? m.exposure_signed_out()
                  : page.status === 'denied'
                    ? m.exposure_denied()
                    : page.status === 'invalid-cursor'
                      ? m.exposure_invalid_cursor()
                      : m.exposure_unavailable()}
              </p>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap gap-2 self-start">
            {(selection.cursor || page.status === 'invalid-cursor') && (
              <Button
                className={controlClass}
                variant={page.status === 'invalid-cursor' ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => {
                  focusAfter.current = 'groups';
                  onFirstPage();
                }}
              >
                {m.exposure_first_page()}
              </Button>
            )}
            <Button className={controlClass} variant="outline" disabled={busy} focusableWhenDisabled onClick={onReload}>
              <RefreshCw aria-hidden className="size-4 shrink-0" />
              {m.exposure_reload()}
            </Button>
          </div>
        </div>
        {outcome?.status === 'not-sent' && <p role="status">{m.exposure_not_sent()}</p>}
        {!current && outcome?.status === 'uncertain' && <p role="status">{m.exposure_uncertain()}</p>}
        {!current && outcome?.status === 'recorded' && <p role="status">{m.exposure_recorded()}</p>}
        {!selected && change}
        {!current ? (
          <>
            {discovery?.length ? (
              <>
                <p className="text-sm text-muted-foreground">{m.exposure_partial_inventory()}</p>
                <p id="exposure-unknown" className="text-sm font-medium">
                  {m.exposure_unknown()}
                </p>
                <ul
                  aria-labelledby="exposure-groups-heading"
                  aria-describedby="exposure-unknown"
                  className="divide-y border-y"
                >
                  {discovery.map((group) => (
                    <li key={group} className="py-3">
                      <GroupName group={group} />
                    </li>
                  ))}
                </ul>
              </>
            ) : discovery ? (
              <p>{m.exposure_no_visible_groups()}</p>
            ) : null}
          </>
        ) : (
          <>
            {at && (
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                {!offered.length && (
                  <span role="status" className="font-medium">
                    {m.exposure_actions_unavailable()}
                  </span>
                )}
                <p className="text-muted-foreground">
                  {m.exposure_observed_at()}{' '}
                  <time className="tabular-nums" dateTime={at}>
                    {at}
                  </time>
                </p>
              </div>
            )}
            {at && <p className="text-sm text-muted-foreground">{m.exposure_grants_help()}</p>}
            {!current.exposureGroups.length && <p role="status">{m.exposure_no_visible_groups()}</p>}
            <ul
              aria-labelledby="exposure-groups-heading"
              aria-busy={busy}
              className="min-w-0 divide-y border-y empty:hidden"
            >
              {current.exposureGroups.map(({ group, open }) => {
                const Icon = open ? Globe : LockKeyhole;
                return (
                  <li key={group} className="min-w-0">
                    <div className="grid min-w-0 items-center gap-x-5 gap-y-2 py-3 @xl:grid-cols-[minmax(0,1fr)_auto]">
                      <div className="grid min-w-0 items-center gap-x-3 gap-y-1 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                        <h3 className="min-w-0 font-semibold">
                          <GroupName group={group} />
                        </h3>
                        <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
                          <Icon aria-hidden className="size-4 shrink-0" />
                          {open ? m.exposure_state_open() : m.exposure_state_closed()}
                        </p>
                      </div>
                      {offered.length > 0 && (
                        <div className="flex min-w-0 flex-wrap gap-2">
                          {offered.map((action) => (
                            <Button
                              key={action}
                              variant={open === (action === 'open') ? 'ghost' : 'outline'}
                              className={controlClass}
                              disabled={busy || !canReview}
                              aria-label={m.exposure_action_group({ action: actionLabel(action), group })}
                              onClick={(event) => {
                                opener.current = event.currentTarget;
                                focusAfter.current = 'review';
                                onReview(group, action);
                              }}
                            >
                              {actionLabel(action)}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                    {intent?.group === group && change}
                  </li>
                );
              })}
            </ul>
            {current.next && (
              <Button
                className={controlClass}
                variant="outline"
                disabled={busy}
                onClick={() => {
                  focusAfter.current = 'groups';
                  onNextPage();
                }}
              >
                {m.exposure_next_page()}
                <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              </Button>
            )}
          </>
        )}
      </div>
      {current && (
        <footer>
          <a
            className="inline-flex ui-control items-center gap-2 rounded-md font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            href={localizeHref(`/access/${PAGE_GLOBAL_CONTEXT}`)}
          >
            {m.exposure_grants_link()}
            <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </a>
        </footer>
      )}
    </article>
  );
}

/** Compatibility surface for isolated Page/IO hosts without a fabricated session binding. */
export function PlatformExposurePage({ initial, io }: { initial: Page; io: StandaloneIO }) {
  const [page, setPage] = useState(initial);
  const [operation, setOperation] = useState(() => new ExposureOperation());
  const [, render] = useState(0);
  const [reading, setReading] = useState(false);
  const [selection, setSelection] = useState<ExposureQuery>({});
  const inFlight = useRef(false);
  const input = useRef(initial);
  const generation = useRef(0);

  if (input.current !== initial) {
    input.current = initial;
    generation.current++;
    inFlight.current = false;
    setPage(initial);
    setOperation(new ExposureOperation());
    setReading(false);
    setSelection({});
  }

  const intent = operation.intent;
  const outcome = operation.outcome;
  const busy = operation.busy || reading;
  const offered =
    page.status === 'ready' ? (['open', 'close'] as const).filter((action) => page.current.actions[action]) : [];
  const canReview =
    page.status === 'ready' &&
    Object.values(page.current.actions).some(Boolean) &&
    (!intent || outcome?.status === 'recorded');
  const canSend =
    intent && page.status === 'ready' && hasGroup(page, intent.group) && offered.includes(intent.action) ? true : false;
  const update = () => render((value) => value + 1);

  async function read(query: ExposureQuery = selection) {
    if (inFlight.current) return;
    inFlight.current = true;
    const ticket = generation.current;
    setReading(true);
    try {
      const result = await io.read(query);
      if (ticket === generation.current) {
        setSelection(query);
        setPage(result);
      }
    } catch {
      if (ticket === generation.current) setPage(unavailablePage());
    } finally {
      if (ticket === generation.current) {
        inFlight.current = false;
        setReading(false);
      }
    }
  }

  async function send() {
    if (inFlight.current || !canSend) return;
    inFlight.current = true;
    const ticket = generation.current;
    const pending = operation.send((submitted) => io.change(submitted, selection));
    update();
    try {
      const result = await pending;
      if (ticket === generation.current && result) setPage(result.current);
    } finally {
      if (ticket === generation.current) {
        inFlight.current = false;
        update();
      }
    }
  }

  return (
    <ExposureView
      page={page}
      selection={selection}
      intent={intent}
      outcome={outcome}
      busy={busy}
      canReview={canReview}
      canSend={!!canSend}
      onReload={() => void read()}
      onFirstPage={() => void read({ limit: selection.limit ?? 20 })}
      onNextPage={() => {
        if (page.status === 'ready' && page.current.next)
          void read({ cursor: page.current.next, limit: selection.limit ?? 20 });
      }}
      onReview={(group, action) => {
        operation.review({ group, action, key: crypto.randomUUID(), body: {} });
        update();
      }}
      onConfirm={() => void send()}
      onCancel={() => {
        operation.cancel();
        update();
      }}
    />
  );
}

/** Route-only path: its initial page and every continuation carry a same-request reader binding. */
export function PlatformExposureBoundPage({ initial, io }: { initial: ExposureReaderEnvelope; io: ExposureBoundIO }) {
  const visit = useExposureVisit(initial, io);
  const page = visit.currentPage;
  return (
    <ExposureView
      page={page}
      selection={visit.selection}
      intent={visit.intent}
      outcome={visit.outcome}
      busy={visit.busy}
      canReview={visit.canReview}
      canSend={visit.canSend}
      onReload={() => void visit.read()}
      onFirstPage={() => void visit.read({ limit: visit.selection.limit ?? 20 })}
      onNextPage={() => {
        if (page.status === 'ready' && page.current.next)
          void visit.read({ cursor: page.current.next, limit: visit.selection.limit ?? 20 });
      }}
      onReview={(group, action) => visit.review(group, action)}
      onConfirm={() => void visit.send()}
      onCancel={() => visit.cancel()}
    />
  );
}

function hasGroup(page: Extract<Page, { status: 'ready' }>, group: string) {
  return page.current.exposureGroups.some((row) => row.group === group);
}

function unavailablePage(): Page {
  return { status: 'unavailable', discovery: { status: 'unavailable' } };
}
