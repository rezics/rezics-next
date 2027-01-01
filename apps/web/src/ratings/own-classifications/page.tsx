import { useSparseNavigation, type SparseTurn } from '../../search/use-sparse-navigation';
import { ClassificationAnswer } from '../classification-ballot';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { startTrail, type PageTrail } from '../../search/visited-pages';
import { ChevronDown } from 'lucide-react';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react';
import { PageHeading } from '../../shell/page-heading';
import { subjectHref } from '../../subject/subject-href';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { classificationAddressKey, classificationSearch, indexOwnClassifications } from './inventory';
import { classificationPair, OWN_CLASSIFICATIONS_PATH } from './selection';
import type { ClassificationCommands, ClassificationReceipt } from './editor';
import { ClassificationInspection, ClassificationAvailability, OwnState, classificationControl } from './inspection';
import { classificationActionAllowed, type ClassificationIntent } from './intent';
import type { ClassificationFrontier, OwnClassificationsPage, OwnClassificationsState } from './types';

const control = classificationControl;

/** Native page order and original keys survive summary movement and selected promotion. */
export function OwnClassificationsWorkspace({
  state,
  page,
  frontier,
  locale,
  isCurrent,
  onRetry,
  onNext,
  previous,
  trail = startTrail(frontier.cursor ?? undefined),
  sparseTurn,
  focusHeading = false,
  commands,
}: {
  state: OwnClassificationsState;
  page: OwnClassificationsPage | null;
  frontier: ClassificationFrontier;
  locale: string;
  isCurrent: () => boolean;
  onRetry: (frontier: ClassificationFrontier) => Promise<unknown>;
  onNext: (frontier: ClassificationFrontier, keyboard?: boolean, replaceEmpty?: boolean) => void;
  previous?: { cursor: string | null } | null;
  trail?: PageTrail | undefined;
  focusHeading?: boolean;
  sparseTurn?: SparseTurn | undefined;
  commands?: ClassificationCommands | undefined;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const [selection, select] = useState<{ generation: number; key: string | null } | null>(null);
  const protection = useRef<{ generation: number; key: string | null; protected: boolean } | null>(null);
  const focusFrame = useRef<number | null>(null);
  const focusVersion = useRef(0);
  function cancelFocus() {
    focusVersion.current++;
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = null;
  }
  const active = isCurrent();
  const address = classificationAddressKey(frontier);
  // Closing a row retires its request. Keep only the outcome until the next page read.
  const latest = useRef({
    page,
    state,
    active,
    locale,
    address,
    generation: 0,
    receipts: new Map<string, ClassificationReceipt>(),
  });
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelFocus();
    };
  }, []);
  if (
    latest.current.page !== page ||
    latest.current.state !== state ||
    latest.current.active !== active ||
    latest.current.locale !== locale ||
    latest.current.address !== address
  )
    latest.current = {
      page,
      state,
      active,
      locale,
      address,
      generation: latest.current.generation + 1,
      receipts: new Map(),
    };
  const { generation, receipts } = latest.current;
  const current = () =>
    mounted.current && latest.current.generation === generation && latest.current.active && isCurrent();
  let admitted: OwnClassificationsPage | null = state === 'ready' && current() ? page : null;
  let index: ReturnType<typeof indexOwnClassifications> | null = null;
  if (admitted) {
    try {
      index = indexOwnClassifications(admitted, frontier);
    } catch {
      admitted = null;
    }
  }
  const [receipt, setReceipt] = useState<{
    address: string;
    locale: string;
    viewer: string;
    credential: string;
    pair: string;
    generation: number;
    result: 'acknowledged' | 'stale';
    request: ClassificationIntent['body'];
  }>();
  const observed =
    receipt &&
    receipt.address === address &&
    receipt.locale === locale &&
    receipt.generation !== generation &&
    receipt.viewer === admitted?.viewer.accountId &&
    receipt.credential === commands?.read.credential
      ? receipt
      : undefined;
  useLayoutEffect(() => {
    if (!receipt) return;
    if (
      !active ||
      receipt.address !== address ||
      receipt.locale !== locale ||
      state === 'signed-out' ||
      state === 'denied' ||
      (admitted && (admitted.viewer.accountId !== receipt.viewer || commands?.read.credential !== receipt.credential))
    )
      setReceipt(undefined);
  }, [receipt, active, address, locale, state, admitted, commands?.read.credential]);
  const selectedKey =
    selection?.generation === generation
      ? selection.key
      : observed && index?.has(observed.pair)
        ? observed.pair
        : commands && frontier.selected
          ? classificationPair(frontier.selected)
          : null;
  const available = admitted?.items.filter((row) => row.state === 'available') ?? [];
  const names = (row: (typeof available)[number]) => [
    row.subject.label ?? m.subject_value_unlabelled({}, options),
    row.target.label ?? m.subject_value_unlabelled({}, options),
  ];
  const concepts = identityPeers(available, (row) => row.association.targetId, names);
  const peers = identityPeers(
    available,
    (row) => row.associationId,
    (row) => [...names(row), row.association.targetId],
  );
  const selected = admitted && selectedKey ? index?.get(selectedKey) : null;
  const opener = useRef<HTMLButtonElement>(null);
  const detailId = useId();
  const liveSelection = useRef(selectedKey);
  liveSelection.current = selectedKey;
  const selectionCurrent = () => current() && liveSelection.current === selectedKey;
  const protectedEditor = () =>
    protection.current?.generation === generation &&
    protection.current.key === selectedKey &&
    protection.current.protected;
  useLayoutEffect(() => cancelFocus, [generation]);
  const heading = useRef<HTMLHeadingElement>(null);
  const reload = useRef<{ address: string; locale: string; pair: string } | null>(null);
  const reloadedOpener = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const target = reload.current;
    if (!target || state === 'preparing') return;
    reload.current = null;
    if (target.address === address && target.locale === locale && current() && document.activeElement === document.body)
      (selectedKey === target.pair && selected ? opener.current : (reloadedOpener.current ?? heading.current))?.focus();
  }, [generation]);
  useLayoutEffect(() => {
    if (focusHeading && current() && document.activeElement === document.body) heading.current?.focus();
  }, [focusHeading]);
  const moving = useRef<{ generation: number; token: symbol } | null>(null);
  async function changeSelection(key: string | null) {
    if (!selectionCurrent() || moving.current?.generation === generation || key === selectedKey) return;
    const token = Symbol();
    moving.current = { generation, token };
    const returnOpener = opener.current;
    // The existing departure owner distinguishes selection from leaving the private visit.
    const decision = selected ? commands?.confirmMovement?.current : null;
    const leave = decision
      ? await decision({
          kind: 'selection',
          returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
        })
      : !protectedEditor();
    if (moving.current?.token === token) moving.current = null;
    if (!leave || !selectionCurrent()) return;
    cancelFocus();
    setReceipt(undefined);
    select({ generation, key });
    if (key === null && returnOpener) {
      const version = focusVersion.current;
      focusFrame.current = requestAnimationFrame(() => {
        if (focusVersion.current !== version) return;
        focusFrame.current = null;
        if (current() && returnOpener.isConnected) returnOpener.focus({ preventScroll: true });
      });
    }
  }
  async function move(cursor: string | null, keyboard: boolean) {
    if (!current() || moving.current?.generation === generation) return;
    const token = Symbol();
    moving.current = { generation, token };
    const decision = selected ? commands?.confirmMovement?.current : null;
    const leave = decision ? await decision() : !protectedEditor();
    if (moving.current?.token === token) moving.current = null;
    if (!leave || !current()) return;
    // Each cursor is bound to the original promotion, including an unpinned visit.
    setReceipt(undefined);
    commands?.retire?.();
    onNext({ cursor, selected: frontier.selected }, keyboard);
  }
  const path = `/${options.locale}${OWN_CLASSIFICATIONS_PATH}`;
  function visitHref(address: ClassificationFrontier) {
    const search = new URLSearchParams(classificationSearch(address));
    return search.size ? `${path}?${search}` : path;
  }
  const sparse = useSparseNavigation({
    turn: sparseTurn,
    cursor: frontier.cursor,
    next: admitted && !admitted.items.length && !frontier.selected && !observed ? admitted.next : null,
    prior: trail.prior,
    replace: (cursor) => {
      if (current()) onNext({ ...frontier, cursor }, false, true);
    },
  });
  const feedback = () => {
    if (state === 'signed-out') return m.own_classifications_signed_out({}, options);
    if (state === 'denied') return m.own_classifications_denied({}, options);
    if (state === 'invalid-address') return m.own_classifications_invalid({}, options);
    if (state === 'stale-continuation') return m.own_classifications_stale({}, options);
    if (state === 'moved-home') return m.own_classifications_moved({}, options);
    if (state === 'preparing') return m.subject_classification_assessment_preparing({}, options);
    return m.own_classifications_unavailable({}, options);
  };
  return (
    <article className="mx-auto min-w-0 max-w-4xl space-y-4 px-4 py-6 text-foreground wrap-anywhere">
      <PageHeading ref={heading} tabIndex={-1}>
        {m.own_classifications_title({}, options)}
      </PageHeading>
      {!admitted ? (
        <div role="status" className="space-y-3">
          <p>{feedback()}</p>
          {state === 'signed-out' ? (
            <a
              className={buttonVariants({ className: control })}
              href={`/auth/sign-in?return_to=${encodeURIComponent(visitHref(frontier))}`}
            >
              {m.account_sign_in({}, options)}
            </a>
          ) : null}
          {state === 'invalid-address' || state === 'stale-continuation' || state === 'moved-home' ? (
            <a
              className={buttonVariants({ variant: 'outline', className: control })}
              href={state === 'stale-continuation' ? visitHref({ ...frontier, cursor: null }) : path}
            >
              {m.library_collections_first_page({}, options)}
            </a>
          ) : null}
          {state === 'unavailable' && current() ? (
            <Button className={control} onClick={() => current() && void onRetry(frontier)}>
              {m.own_classifications_retry({}, options)}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <p role="status" className="text-sm leading-relaxed text-muted-foreground">
            {m.own_classifications_coverage({}, options)}
          </p>
          {observed && !index?.has(observed.pair) && (
            <p role="status">
              {observed.result === 'acknowledged'
                ? m.own_classifications_acknowledged({}, options)
                : m.own_classifications_changed({}, options)}
            </p>
          )}
          {selected?.state === 'available' &&
            frontier.selected &&
            selectedKey === classificationPair(frontier.selected) &&
            selected !== admitted.items[0] && (
              <Button
                type="button"
                variant="link"
                className="ui-control px-0"
                onClick={() => {
                  if (selectionCurrent()) opener.current?.focus();
                }}
              >
                {m.own_classifications_jump({}, options)}
              </Button>
            )}
          {admitted.items.length === 0 ? (
            <p role="status">
              {sparse.pending
                ? m.subject_classification_assessment_preparing({}, options)
                : sparse.cycle
                  ? m.own_classifications_stale({}, options)
                  : admitted.next === null
                    ? m.own_classifications_empty({}, options)
                    : m.own_classifications_sparse({}, options)}
            </p>
          ) : null}
          <ol
            key={generation}
            className="divide-y divide-border border-y empty:hidden"
            aria-label={m.own_classifications_title({}, options)}
          >
            {admitted.items.map((row, position) => {
              const pair = classificationPair(row);
              const expanded = selected === row;
              const titleId = `${detailId}-title-${position}`;
              return (
                <li key={pair} className="grid min-w-0 gap-2 py-4">
                  <div className="min-w-0 space-y-2">
                    <h2 id={titleId} className="text-base leading-snug font-semibold sm:text-lg">
                      {row.state === 'available'
                        ? [row.subject, row.target].map((summary, index) => (
                            <Fragment key={index}>
                              {index ? ' · ' : null}
                              <a
                                dir="auto"
                                className="rounded-sm text-destination underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                href={subjectHref({ id: summary.id, label: '' }, locale).href}
                                onClick={(event) => {
                                  if (!current()) event.preventDefault();
                                }}
                              >
                                {summary.label ?? m.subject_value_unlabelled({}, options)}
                              </a>
                            </Fragment>
                          ))
                        : m.own_classifications_withheld({}, options)}
                      {row.state === 'available' && concepts.has(row.association.targetId) && (
                        <>
                          {' '}
                          <ResourceIdentifier
                            label={m.bd_names_concept({}, options)}
                            value={row.association.targetId}
                            peers={concepts.get(row.association.targetId)}
                            locale={locale}
                          />
                        </>
                      )}
                      {row.state === 'available' && peers.has(row.associationId) && (
                        <>
                          {' '}
                          <ResourceIdentifier
                            label={m.subject_classification_association({}, options)}
                            value={row.associationId}
                            peers={peers.get(row.associationId)}
                            locale={locale}
                          />
                        </>
                      )}
                    </h2>
                    {observed?.pair === pair && (
                      <div className="space-y-1">
                        <p role="status">
                          {observed.result === 'acknowledged'
                            ? m.own_classifications_acknowledged({}, options)
                            : m.own_classifications_changed({}, options)}
                        </p>
                        <ClassificationAnswer kind="request" value={observed.request} locale={options.locale} />
                      </div>
                    )}
                    <OwnState
                      row={row}
                      locale={locale}
                      snapshot={observed?.pair !== pair && (expanded || receipts.has(pair))}
                    />
                    <div className="text-sm text-muted-foreground empty:hidden">
                      <ClassificationAvailability row={row} locale={locale} />
                    </div>
                  </div>
                  {row.state === 'available' || (commands && classificationActionAllowed(row, 'DELETE')) ? (
                    <Button
                      className={`${control} w-full justify-start gap-2 px-1`}
                      variant={expanded ? 'secondary' : 'ghost'}
                      aria-describedby={titleId}
                      ref={expanded ? opener : reload.current?.pair === pair ? reloadedOpener : undefined}
                      aria-expanded={expanded}
                      aria-controls={expanded ? detailId : undefined}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && expanded && !event.defaultPrevented) {
                          event.preventDefault();
                          event.stopPropagation();
                          void changeSelection(null);
                        }
                      }}
                      onClick={() => {
                        void changeSelection(expanded ? null : pair);
                      }}
                    >
                      {expanded
                        ? m.own_classifications_close({}, options)
                        : m.subject_classification_assessment_inspect({}, options)}
                      <ChevronDown aria-hidden className={expanded ? 'rotate-180' : ''} />
                    </Button>
                  ) : null}
                  {expanded ? (
                    <ClassificationInspection
                      key={`${generation}:${pair}`}
                      id={detailId}
                      titleId={titleId}
                      row={row}
                      commands={commands}
                      receipts={{
                        previous: receipts.get(pair),
                        record: (result, request) => {
                          receipts.set(pair, result);
                          if (commands && (result === 'acknowledged' || result === 'stale')) {
                            setReceipt({
                              address,
                              locale,
                              viewer: commands.read.page.viewer.accountId,
                              credential: commands.read.credential,
                              pair,
                              generation,
                              result,
                              request,
                            });
                          } else setReceipt(undefined);
                        },
                      }}
                      locale={locale}
                      isCurrent={selectionCurrent}
                      refresh={() => {
                        reload.current = { address, locale, pair };
                        return onRetry(frontier);
                      }}
                      onClose={() => void changeSelection(null)}
                      onProtection={(value) => {
                        if (selectionCurrent()) protection.current = { generation, key: selectedKey, protected: value };
                      }}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
          <div key={`navigation:${generation}`} className="flex flex-wrap items-center gap-2 empty:hidden">
            {sparse.cycle && frontier.cursor && trail.page === 1 && (
              <Button className={control} onClick={(event) => void move(null, event.detail === 0)}>
                {m.library_collections_first_page({}, options)}
              </Button>
            )}
            {trail.page !== null ? (
              <VisitedPageNavigation
                current={frontier.cursor ?? undefined}
                trail={trail}
                offered={sparse.pending || sparse.cycle ? null : admitted.next}
                section={m.own_classifications_title({}, options)}
                locale={locale}
                onSelect={(cursor, _movement, _trigger, keyboard) => void move(cursor ?? null, keyboard)}
              />
            ) : (
              <>
                {previous ? (
                  <Button
                    variant="outline"
                    className={control}
                    onClick={(event) => void move(previous.cursor, event.detail === 0)}
                  >
                    {m.library_collections_previous({}, options)}
                  </Button>
                ) : null}
                {frontier.cursor !== null ? (
                  <Button variant="ghost" className={control} onClick={(event) => void move(null, event.detail === 0)}>
                    {m.library_collections_first_page({}, options)}
                  </Button>
                ) : null}
                {admitted.next !== null && !sparse.pending && !sparse.cycle ? (
                  <Button className={control} onClick={(event) => void move(admitted.next, event.detail === 0)}>
                    {m.own_classifications_next({}, options)}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </>
      )}
    </article>
  );
}
