import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { RefreshCw } from 'lucide-react';
import { PlatformReturn } from '../return-link';
import { Availability, matchingExposureNames } from './availability';
import { exposureGroupName } from './groups';
import { ExposureReview, actionLabel, controlClass } from './review';
import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import {
  canChangeExposure,
  type Action,
  type ExposureQuery,
  type ExposureReaderEnvelope,
  type Intent,
  type Outcome,
  type Page,
} from './data';
import { ExposureOperation } from './operation';
import { initialExposurePosition, useExposureVisit, type ExposureBoundIO, type ExposurePosition } from './lifetime';

type StandaloneIO = {
  read(query?: ExposureQuery): Promise<Page>;
  change(intent: Intent, query?: ExposureQuery): Promise<Outcome>;
};
type ViewProps = {
  page: Page;
  adminHref?: string | undefined;
  selection: ExposurePosition;
  intent: Intent | null;
  outcome: Outcome | null;
  busy: boolean;
  canReview: boolean;
  canSend: boolean;
  onReload(): void;
  onPage(position: ExposurePosition): void;
  onReview(group: string, action: Action): void;
  onConfirm(): void;
  onCancel(): void;
};

function ExposureView({
  page,
  adminHref,
  selection,
  intent,
  outcome,
  busy,
  canReview,
  canSend,
  onReload,
  onPage,
  onReview,
  onConfirm,
  onCancel,
}: ViewProps) {
  const current = page.status === 'ready' ? page.current : null;
  const offered = (['open', 'close'] as const).filter((action) => current?.actions[action] === true);
  const discovery = page.discovery.status === 'available' ? page.discovery.groups.slice(0, 20) : null;
  const names = !current && discovery ? matchingExposureNames(discovery) : null;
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
    if (focusAfter.current === 'review') target?.scrollIntoView?.({ block: 'nearest' });
    focusAfter.current = null;
  }, [busy, page, intent, outcome]);

  function choose(pages: CursorPage[]) {
    const cursor = pages.at(-1)?.cursor;
    focusAfter.current = 'groups';
    onPage({ pages, query: { ...(cursor ? { cursor } : {}), limit: selection.query.limit ?? 20 } });
  }

  const reviewed = useRef<{ intent: Intent; position: ExposurePosition } | null>(null);
  if (!intent) reviewed.current = null;
  else if (reviewed.current?.intent !== intent) reviewed.current = { intent, position: selection };
  const original = reviewed.current?.position;
  const selected = intent && current?.exposureGroups.find((row) => row.group === intent.group);
  const change =
    intent && current ? (
      <ExposureReview
        ref={review}
        intent={intent}
        selected={selected ?? undefined}
        {...(!selected && original && original.query.cursor !== selection.query.cursor
          ? {
              onReturn: () => {
                focusAfter.current = 'review';
                onPage(original);
              },
            }
          : {})}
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
    <article className="@container mx-auto w-full min-w-0 max-w-4xl space-y-4 pb-8 wrap-anywhere">
      <header className="space-y-3">
        <PlatformReturn to="staff" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-2">
            <PageHeading
              ref={groups}
              tabIndex={-1}
              id="exposure-groups-heading"
              className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              {m.exposure_title()}
            </PageHeading>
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
            {!current && (selection.query.cursor || page.status === 'invalid-cursor') && (
              <Button
                className={controlClass}
                variant={page.status === 'invalid-cursor' ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => choose(firstCursorPage())}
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
      </header>
      <div className="space-y-4">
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
                <ul aria-label={m.exposure_groups()} aria-describedby="exposure-unknown" className="divide-y border-y">
                  {discovery.map((group) => {
                    const label = exposureGroupName(group);
                    return (
                      <li key={group} className="py-3">
                        <bdi title={group}>{label}</bdi>
                        {names?.has(group) && (
                          <code className="ms-2 first:ms-0 select-all text-sm text-muted-foreground">{group}</code>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : discovery ? (
              <p>{m.exposure_no_visible_groups()}</p>
            ) : null}
          </>
        ) : (
          <>
            <Availability
              rows={current.exposureGroups}
              adminHref={adminHref}
              paged={!!(current.next || selection.query.cursor)}
              busy={busy}
              readOnly={!offered.length}
              review={(group) => intent?.group === group && change}
              actions={({ group, open }, label) =>
                offered.length > 0 && (
                  <div className="grid min-w-0 gap-1">
                    {offered.map((action) => (
                      <Button
                        key={action}
                        variant={open === (action === 'open') ? 'ghost' : 'outline'}
                        className={controlClass}
                        disabled={busy || !canReview}
                        aria-label={m.exposure_action_group({ action: actionLabel(action), group: label })}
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
                )
              }
            />
            <VisitedPageNavigation
              section={m.exposure_groups()}
              busy={busy}
              {...cursorPageNavigation(selection.pages, current.next, choose)}
            />
          </>
        )}
      </div>
    </article>
  );
}

/** Compatibility surface for isolated Page/IO hosts without a fabricated session binding. */
export function PlatformExposurePage({ initial, io }: { initial: Page; io: StandaloneIO }) {
  const [page, setPage] = useState(initial);
  const [operation, setOperation] = useState(() => new ExposureOperation());
  const [, render] = useState(0);
  const [reading, setReading] = useState(false);
  const [selection, setSelection] = useState(initialExposurePosition);
  const command = useRef<{ intent: Intent; position: ExposurePosition } | null>(null);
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
    setSelection(initialExposurePosition());
    command.current = null;
  }

  const intent = operation.intent;
  const outcome = operation.outcome;
  const busy = operation.busy || reading;
  const canReview =
    page.status === 'ready' &&
    Object.values(page.current.actions).some(Boolean) &&
    (!intent || outcome?.status === 'recorded');
  const canSend = !!intent && canChangeExposure(page, intent.group, intent.action);
  const update = () => render((value) => value + 1);

  async function read(position: ExposurePosition = selection) {
    if (inFlight.current) return;
    inFlight.current = true;
    const ticket = generation.current;
    setReading(true);
    try {
      const result = await io.read({ ...position.query });
      if (ticket === generation.current) {
        setSelection(position);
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
    if (inFlight.current || !canSend || !intent) return;
    inFlight.current = true;
    const ticket = generation.current;
    if (command.current?.intent !== intent) command.current = { intent, position: selection };
    const { position } = command.current;
    const pending = operation.send((submitted) => io.change(submitted, { ...position.query }));
    update();
    try {
      const result = await pending;
      if (ticket === generation.current && result) {
        setSelection(position);
        setPage(result.current);
      }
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
      canSend={canSend}
      onReload={() => void read()}
      onPage={(position) => void read(position)}
      onReview={(group, action) => {
        if (!canReview || inFlight.current || !canChangeExposure(page, group, action)) return;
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
      adminHref={initial.adminHref}
      selection={visit.selection}
      intent={visit.intent}
      outcome={visit.outcome}
      busy={visit.busy}
      canReview={visit.canReview}
      canSend={visit.canSend}
      onReload={() => void visit.read()}
      onPage={(position) => void visit.read(position)}
      onReview={(group, action) => visit.review(group, action)}
      onConfirm={() => void visit.send()}
      onCancel={() => visit.cancel()}
    />
  );
}

function unavailablePage(): Page {
  return { status: 'unavailable', discovery: { status: 'unavailable' } };
}
