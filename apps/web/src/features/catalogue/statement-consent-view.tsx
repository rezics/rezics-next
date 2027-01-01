import { nextVisibleRead, useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readSparseWindows } from '../../search/read-sparse-windows';
import type { CursorHistory } from '../../search/visited-pages';
import { SubjectEditHeading } from './subject-edit-layout';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { pickText } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from './candidate-context';
import { valueExplanationHref } from './value-explanation-href';
import { StatementConsentNavigation } from './statement-consent-navigation';
import { useConsentFocus } from './statement-consent-focus';
import {
  consentAfterChange,
  consentAssertion,
  type ConsentAddress,
  type ConsentCommand,
  type ConsentFailure,
  type ConsentPublic,
  type ConsentRead,
  type ConsentResult,
  type ConsentTransport,
} from './statement-consent';

const removalChecks = [700, 1800, 4200] as const;
const consentAction = 'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const consentDestination =
  'inline-flex ui-touch-target min-h-9 min-w-0 max-w-full items-center text-sm font-medium wrap-anywhere text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:pointer-fine:min-h-8';

export function StatementConsentLink({
  address,
  label,
  locale,
}: {
  address: ConsentAddress;
  label?: string;
  locale: string;
}) {
  const query = new URLSearchParams({ property: address.property, candidate: address.candidate });
  // Relation drafts carry extra context. Only the exact consent slot may enter the private address.
  for (const key of ['target', 'sameAs', 'key'] as const) {
    const value = address.slot?.[key];
    if (value) query.set(key, value);
  }
  return (
    <a
      className={consentDestination}
      referrerPolicy="no-referrer"
      href={`${subjectHref({ id: address.id, label: label ?? '' }, locale).href}/statement-consent?${query}`}
    >
      {m.statement_consent_entry({}, { locale: locale as never })}
    </a>
  );
}
export function ConsentError({ reason, locale }: { reason: ConsentFailure['reason']; locale: string }) {
  const options = { locale: locale as never };
  return (
    <p role="alert">
      {reason === 'denied'
        ? m.statement_consent_denied({}, options)
        : reason === 'missing'
          ? m.statement_consent_missing({}, options)
          : reason === 'conflict'
            ? m.statement_consent_conflict({}, options)
            : reason === 'invalid'
              ? m.candidate_invalid({}, options)
              : m.statement_consent_unavailable({}, options)}
    </p>
  );
}
type ConsentConfirmation = {
  operation: ConsentCommand['operation'];
  observation: number;
  epoch: number;
};

/** Only the independently returned public statement can supply an explanation address. */
function publicResultFor(
  address: ConsentAddress,
  value: ConsentPublic | undefined,
  terminal: boolean,
): ConsentPublic | undefined {
  if (value?.state !== 'present') return value;
  if (terminal) return { state: 'pending' };
  if (value.statement.id !== address.candidate || value.statement.property.id !== address.property)
    return { state: 'conflict' };
  return value;
}

function PublicResult({
  value,
  locale,
  disclosed,
  checking,
  children,
}: {
  value: ConsentPublic;
  locale: string;
  disclosed: boolean | undefined;
  checking: boolean;
  children: ReactNode;
}) {
  const options = { locale: locale as never };
  return (
    <section aria-label={m.candidate_current({}, options)}>
      <ContentItemFrame
        as="div"
        data-consent-part="public"
        className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-2 border-y border-border py-3 text-sm"
      >
        <ContentItemHeading className="sr-only">{m.candidate_current({}, options)}</ContentItemHeading>
        <div role="status" className="min-w-0 space-y-1">
          {disclosed !== undefined && (
            <p data-consent-part={disclosed ? 'shared' : 'private'} className="text-base font-semibold">
              {disclosed ? m.statement_consent_shared({}, options) : m.statement_consent_not_shared({}, options)}
            </p>
          )}
          <p>
            {value.state === 'present'
              ? m.statement_consent_public({}, options)
              : value.state === 'absent'
                ? m.statement_consent_absent({}, options)
                : value.state === 'pending'
                  ? checking
                    ? m.statement_consent_checking({}, options)
                    : m.statement_consent_pending({}, options)
                  : m.candidate_public_unconfirmed({}, options)}
          </p>
        </div>
        {children}
      </ContentItemFrame>
    </section>
  );
}

/** Private, event-owned preparation and commands; no assertion body is placed in a shared query cache. */
export const StatementConsentPage = catalogueEditor(StatementConsentPageLive);

function StatementConsentPageLive({
  address,
  locale,
  transport,
  initial,
  publicLabel,
}: {
  address: ConsentAddress;
  publicLabel?: string;
  locale: string;
  transport: ConsentTransport;
  initial?: ConsentRead;
}) {
  const lifetime = useEditorLifetime();
  const options = { locale: locale as never };
  const confirmationId = useId();
  const shareHelp = useId();
  const retractHelp = useId();
  const ownershipId = useId();
  const actionButtons = useRef<Partial<Record<ConsentCommand['operation'], HTMLButtonElement | null>>>({});
  const readFocusTarget = useRef<HTMLElement | null>(null);
  const recoveryFocusTarget = useRef<HTMLElement | null>(null);
  const setReadFocusTarget = useCallback((node: HTMLElement | null) => {
    readFocusTarget.current = node;
  }, []);
  const focus = useConsentFocus();
  const confirmationHeading = useRef<HTMLHeadingElement | null>(null);
  const confirmationOrigin = useRef<{ operation: ConsentCommand['operation']; observation: number } | null>(null);
  const transition = useRef<object | null>(null);
  function orient(
    event: MouseEvent<HTMLButtonElement> | undefined,
    target: () => HTMLElement | null | undefined,
    meaningful = () => true,
  ) {
    const token = {};
    transition.current = token;
    focus.begin(
      event,
      () => lifetime.active() && transition.current === token && meaningful(),
      target,
      () => !running.current,
    );
  }
  const [read, setRead] = useState(initial);
  const [result, setResult] = useState<Extract<ConsentResult, { ok: true }>>();
  const [failure, setFailure] = useState<ConsentFailure>();
  const [confirmation, setConfirmation] = useState<ConsentConfirmation>();
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(false);
  const [refused, setRefused] = useState<ConsentFailure>();
  const [checks, setChecks] = useState(0);
  const history = useRef<CursorHistory | undefined>(undefined);
  const pendingRead = useRef<AbortController | null>(null);
  useEffect(() => () => pendingRead.current?.abort(), []);
  const request = useRef<ConsentCommand | null>(null);
  const running = useRef(false);
  const observation = useRef(0);
  const actionEpoch = useRef(0);
  const confirmationRef = useRef<ConsentConfirmation | undefined>(undefined);
  const ownRef = useRef(false);
  const page = useRef<{ cursor?: string; session: string | undefined }>({
    session: initial?.ok ? initial.session : undefined,
  });
  const session = useRef<string | undefined>(initial?.ok ? initial.session : undefined);
  const current = read?.ok ? read : undefined;
  const terminal = current?.terminal || result?.kind === 'retracted';
  const publicRead = publicResultFor(address, result?.public ?? current?.public, terminal);
  const subject = { id: address.id, label: publicLabel ?? '' };
  const backHref = subjectHref(subject, locale).href;
  const candidate = current?.candidate;
  const attempt = candidate && current?.disclosure && !candidate.statement.references.length && !terminal;
  const actions = current?.actions;
  const canDisclose =
    actions?.state === 'available' &&
    !actions.disclosed &&
    result?.kind !== 'disclosed' &&
    actions.operations.includes('statement.disclose');
  const canRetract = actions?.state === 'available' && actions.operations.includes('statement.retract');
  function mayChange(operation: ConsentCommand['operation']) {
    return !!attempt && (operation === 'disclose' ? canDisclose : canRetract);
  }
  const uncertain = !!request.current;
  const explanation =
    publicRead?.state === 'present' && !uncertain && !busy
      ? valueExplanationHref(
          {
            id: subject.id,
            title: subject.label,
            property: publicRead.statement.property.id,
            statement: publicRead.statement.id,
            context: candidateContext,
          },
          locale,
        )
      : undefined;
  const assertion = current ? consentAssertion(current, address, locale) : undefined;
  const observedAtRender = observation.current;
  const actionEpochAtRender = actionEpoch.current;
  const assertionView = (
    <dl className="grid min-w-0 gap-1 wrap-anywhere">
      {(
        [
          [m.statement_consent_subject({}, options), assertion?.subject],
          [m.statement_consent_relationship({}, options), assertion?.relationship],
          [m.statement_consent_target({}, options), assertion?.target],
        ] as const
      ).map(([label, value], index) => (
        <div key={label} className="min-w-0">
          <dt className="sr-only">{label}</dt>
          <dd
            className={
              index === 1 ? 'text-base text-muted-foreground' : 'text-xl font-semibold leading-snug sm:text-2xl'
            }
          >
            <bdi lang={value?.lang ?? undefined}>
              {value?.text || m.statement_consent_identity_unavailable({}, options)}
            </bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
  function revokeConfirmation() {
    actionEpoch.current += 1;
    confirmationRef.current = undefined;
    ownRef.current = false;
    setConfirmation(undefined);
    setOwn(false);
  }
  function renewAction() {
    const epoch = ++actionEpoch.current;
    const active = confirmationRef.current;
    if (active) {
      const renewed = { ...active, epoch };
      confirmationRef.current = renewed;
      setConfirmation(renewed);
    }
    return epoch;
  }
  function isCurrentConfirmation(action: ConsentConfirmation | undefined, expectedEpoch: number) {
    return (
      !!action &&
      confirmationRef.current === action &&
      action.observation === observation.current &&
      action.epoch === expectedEpoch &&
      expectedEpoch === actionEpoch.current
    );
  }
  function openConfirmation(
    operation: ConsentCommand['operation'],
    event: MouseEvent<HTMLButtonElement>,
    expectedObservation: number,
    expectedEpoch: number,
  ) {
    if (!lifetime.active()) return;
    if (
      expectedObservation !== observation.current ||
      expectedEpoch !== actionEpoch.current ||
      confirmationRef.current ||
      running.current ||
      request.current ||
      busy ||
      reload ||
      uncertain ||
      !mayChange(operation) ||
      !assertion?.identified
    )
      return;
    setRefused(undefined);
    const action = { operation, observation: expectedObservation, epoch: ++actionEpoch.current };
    confirmationRef.current = action;
    ownRef.current = false;
    confirmationOrigin.current = { operation, observation: expectedObservation };
    orient(event, () => confirmationHeading.current);
    setConfirmation(action);
    setOwn(false);
  }
  function acknowledgeOwnership(action: ConsentConfirmation | undefined, expectedEpoch: number, checked: boolean) {
    if (
      !lifetime.active() ||
      !isCurrentConfirmation(action, expectedEpoch) ||
      running.current ||
      request.current ||
      busy
    )
      return;
    const renewed = { ...action!, epoch: ++actionEpoch.current };
    confirmationRef.current = renewed;
    ownRef.current = checked;
    setConfirmation(renewed);
    setOwn(checked);
  }
  function cancelConfirmation(
    action: ConsentConfirmation | undefined,
    expectedEpoch: number,
    event: MouseEvent<HTMLButtonElement>,
  ) {
    if (!lifetime.active() || !isCurrentConfirmation(action, expectedEpoch) || running.current || request.current)
      return;
    const origin = confirmationOrigin.current;
    orient(
      event,
      () => origin && actionButtons.current[origin.operation],
      () =>
        !!origin &&
        origin.observation === observation.current &&
        !reload &&
        mayChange(origin.operation) &&
        !!assertion?.identified,
    );
    confirmationOrigin.current = null;
    revokeConfirmation();
  }

  async function readAssertion(afterConflict = false) {
    const controller = new AbortController();
    pendingRead.current = controller;
    const destination = page.current;
    const active = () => lifetime.active() && page.current === destination;
    setRead(undefined);
    setResult(undefined);
    setChecks(0);
    try {
      if (afterConflict) await nextVisibleRead(controller.signal);
      const turn = await readSparseWindows<ConsentRead>({
        cursor: destination.cursor ?? null,
        signal: controller.signal,
        current: active,
        history: destination.cursor && !afterConflict ? history.current : undefined,
        read: async (cursor) => {
          if (cursor) destination.cursor = cursor;
          else delete destination.cursor;
          const value = await transport.read(destination.cursor, destination.session);
          if (active() && value.ok) {
            session.current = value.session ?? session.current;
            destination.session = session.current;
          }
          return value;
        },
        next: (value) => (value.ok && !value.terminal && !value.candidate ? value.next : null),
      });
      if (!active()) return;
      history.current = turn.history;
      if (!turn.value.ok && (turn.value.reason === 'missing' || turn.value.reason === 'denied')) {
        history.current = undefined;
        session.current = undefined;
        page.current = { session: undefined };
      }
      setRead(turn.reason === 'cycle' ? { ok: false, reason: 'unavailable' } : turn.value);
      setReload(false);
    } catch {
      if (active()) setFailure({ ok: false, reason: 'unavailable' });
    }
  }

  async function load(
    input: { cursor?: string; session: string | undefined } = { session: session.current },
    event?: MouseEvent<HTMLButtonElement>,
    expectedObservation = observation.current,
    expectedEpoch = actionEpoch.current,
  ) {
    if (!lifetime.active()) return;
    if (
      expectedObservation !== observation.current ||
      expectedEpoch !== actionEpoch.current ||
      running.current ||
      request.current ||
      terminal
    )
      return;
    observation.current += 1;
    revokeConfirmation();
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    const destination = { ...input };
    page.current = destination;
    orient(
      event,
      () => recoveryFocusTarget.current ?? readFocusTarget.current,
      () => page.current === destination,
    );
    confirmationOrigin.current = null;
    setRefused(undefined);
    try {
      await readAssertion();
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }
  const error = failure ?? (read && !read.ok ? read : undefined);
  const recoveryLabel = uncertain
    ? request.current?.operation === 'retract'
      ? m.statement_consent_retry_retraction({}, options)
      : m.candidate_retry({}, options)
    : reload
      ? m.candidate_reload({}, options)
      : m.statement_consent_retry_page({}, options);

  async function change(
    event: MouseEvent<HTMLButtonElement> | undefined,
    action: ConsentConfirmation | undefined,
    expectedEpoch: number,
  ) {
    if (!lifetime.active()) return;
    if (running.current || !current) return;
    if (
      !request.current &&
      (!action ||
        !isCurrentConfirmation(action, expectedEpoch) ||
        !ownRef.current ||
        !mayChange(action.operation) ||
        !assertion?.identified ||
        reload)
    )
      return;
    if (isCurrentConfirmation(action, expectedEpoch)) {
      orient(event, () => recoveryFocusTarget.current ?? readFocusTarget.current);
      confirmationOrigin.current = null;
    }
    request.current ??= {
      ...address,
      operation: action!.operation,
      key: crypto.randomUUID(),
      ...(session.current ? { session: session.current } : {}),
    };
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const next = await transport.change(request.current);
      if (!lifetime.active()) return;
      if (!next.ok) {
        setFailure(next);
        if (next.reason !== 'unavailable') {
          request.current = null;
          revokeConfirmation();
          observation.current += 1;
          if (next.reason === 'denied' || next.reason === 'missing') {
            setReload(true);
            setRead(undefined);
            setResult(undefined);
            session.current = undefined;
            history.current = undefined;
            page.current = { session: undefined };
          } else {
            setFailure(undefined);
            setRefused(next);
            page.current.session = session.current;
            await readAssertion(true);
          }
        }
        return;
      }
      session.current = next.session ?? session.current;
      const receipt =
        next.kind === 'retracted' && next.public.state === 'present'
          ? { ...next, public: { state: 'pending' as const } }
          : next;
      setRead(consentAfterChange(current, receipt));
      setResult(receipt);
      setChecks(0);
      observation.current += 1;
      request.current = null;
      revokeConfirmation();
    } catch {
      if (!lifetime.active()) return;
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }
  // A disclosure need not be publicly selected. Only a lagging terminal removal expects absence.
  const removalDelay = terminal && publicRead?.state === 'pending' ? (removalChecks[checks] ?? null) : null;
  useVisibleRead(current, busy || uncertain || reload ? null : removalDelay, () => {
    void refreshPublic(observation.current, actionEpoch.current, true);
  });
  async function refreshPublic(expectedObservation: number, expectedEpoch: number, automatic = false) {
    if (!lifetime.active()) return;
    if (
      expectedObservation !== observation.current ||
      expectedEpoch !== actionEpoch.current ||
      running.current ||
      request.current ||
      !current
    )
      return;
    renewAction();
    if (!automatic) {
      focus.cancel();
      setBusy(true);
    }
    running.current = true;
    try {
      const observed = await transport.public(session.current, !!terminal);
      if (!lifetime.active()) return;
      const next = terminal && observed.state === 'present' ? { state: 'pending' as const } : observed;
      setResult((previous) => (previous ? { ...previous, public: next } : previous));
      setRead((previous) => (previous?.ok ? { ...previous, public: next } : previous));
    } catch {
      if (!lifetime.active()) return;
      setResult((previous) => (previous ? { ...previous, public: { state: 'unavailable' } } : previous));
      setRead((previous) => (previous?.ok ? { ...previous, public: { state: 'unavailable' } } : previous));
    } finally {
      if (!lifetime.active()) return;
      renewAction();
      running.current = false;
      if (automatic) setChecks((value) => value + 1);
      else setBusy(false);
    }
  }
  const leaveUnchanged = attempt && canDisclose && assertion?.identified && !confirmation && !reload;
  const back = (
    <a className={consentDestination} href={backHref} referrerPolicy="no-referrer">
      {leaveUnchanged ? m.statement_consent_leave({}, options) : m.sources_back({}, options)}
    </a>
  );
  // A pending command may already have taken effect. Do not present either earlier read as current.
  const publicResult = publicRead && !uncertain && !reload && (
    <PublicResult
      value={publicRead}
      checking={removalDelay !== null}
      locale={locale}
      disclosed={attempt && actions?.state === 'available' ? actions.disclosed : undefined}
    >
      <nav
        aria-label={m.statement_consent_title({}, options)}
        className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1"
      >
        {removalDelay === null && (
          <Button
            variant="outline"
            className={consentAction}
            disabled={busy}
            onClick={() => void refreshPublic(observedAtRender, actionEpochAtRender)}
          >
            {m.statement_consent_refresh_public({}, options)}
          </Button>
        )}
        {explanation && (
          <a className={consentDestination} href={explanation} referrerPolicy="no-referrer">
            {m.value_why({}, options)}
          </a>
        )}
        {!leaveUnchanged && back}
      </nav>
    </PublicResult>
  );
  return (
    <article
      lang={locale}
      className="mx-auto flex min-w-0 w-full max-w-2xl flex-col gap-5 p-4 text-start break-words [overflow-wrap:anywhere] sm:p-6"
    >
      <StatementConsentNavigation active={uncertain && lifetime.active()} locale={locale} />
      <SubjectEditHeading
        title={m.statement_consent_title({}, options)}
        identity={
          !read && !failure
            ? {
                href: backHref,
                label: publicLabel || m.sources_back({}, options),
              }
            : undefined
        }
      >
        {!candidate && !terminal && !failure && !read && !busy && (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {m.statement_consent_intro({}, options)}
          </p>
        )}
      </SubjectEditHeading>
      {busy && (
        <ContentItemFrame as="div" data-consent-part="loading" className="py-3">
          <p role="status">{m.candidate_loading({}, options)}</p>
        </ContentItemFrame>
      )}
      {!read && !failure && !busy && (
        <Button
          className={`${consentAction} self-start`}
          onClick={(event) => void load(undefined, event, observedAtRender, actionEpochAtRender)}
        >
          {m.statement_consent_open({}, options)}
        </Button>
      )}
      {terminal ? (
        <ContentItemFrame as="div" data-consent-part="terminal" className="py-3">
          <p
            ref={setReadFocusTarget}
            tabIndex={-1}
            className="focus:outline-2 focus:outline-offset-2 focus:outline-ring"
            role="status"
          >
            {m.statement_consent_terminal({}, options)}
          </p>
        </ContentItemFrame>
      ) : (
        <>
          {current && !candidate && (
            <ContentItemFrame
              as="div"
              data-consent-part="empty"
              className="flex min-w-0 flex-col gap-3 border-t border-border pt-4"
            >
              <p
                ref={setReadFocusTarget}
                tabIndex={-1}
                className="focus:outline-2 focus:outline-offset-2 focus:outline-ring"
              >
                {current.next ? m.statement_consent_empty_page({}, options) : m.statement_consent_empty({}, options)}
              </p>
              {current.next && (
                <Button
                  variant="outline"
                  className={`${consentAction} self-start`}
                  disabled={busy}
                  onClick={(event) =>
                    void load(
                      { cursor: current.next!, session: session.current },
                      event,
                      observedAtRender,
                      actionEpochAtRender,
                    )
                  }
                >
                  {m.statement_consent_continue({}, options)}
                </Button>
              )}
            </ContentItemFrame>
          )}
          {candidate && current && (
            <section
              ref={setReadFocusTarget}
              tabIndex={-1}
              className="focus:outline-2 focus:outline-offset-2 focus:outline-ring"
              aria-label={pickText(current.field, locale).text || m.subject_value_unlabelled({}, options)}
            >
              <ContentItemFrame
                as="div"
                data-consent-part="assertion"
                className="flex min-w-0 flex-col gap-4 text-sm leading-relaxed"
              >
                <ContentItemHeading lang={assertion?.relationship.lang ?? undefined} className="sr-only">
                  {pickText(current.field, locale).text || m.subject_value_unlabelled({}, options)}
                </ContentItemHeading>
                {refused && <ConsentError reason={refused.reason} locale={locale} />}
                {!confirmation && assertionView}
                {!confirmation && publicResult}
                {!current.disclosure ? (
                  <p>{m.statement_consent_not_applicable({}, options)}</p>
                ) : candidate.statement.references.length ? (
                  <p>{m.statement_consent_sourced({}, options)}</p>
                ) : null}
                {attempt && !reload && (
                  <>
                    {actions?.state === 'refused' && (
                      <div role="status" className="space-y-1">
                        <p className="font-medium">{m.statement_consent_denied({}, options)}</p>
                        <p>{m.statement_consent_authority({}, options)}</p>
                      </div>
                    )}
                    {actions?.state === 'unavailable' && (
                      <p role="status">{m.statement_consent_actions_unavailable({}, options)}</p>
                    )}
                    {actions?.state === 'available' && !assertion?.identified && (
                      <p>{m.statement_consent_identity_help({}, options)}</p>
                    )}
                    {(!assertion?.identified || actions?.state === 'refused' || actions?.state === 'unavailable') && (
                      <Button
                        variant="outline"
                        className={`${consentAction} self-start`}
                        disabled={busy}
                        onClick={(event) => void load(undefined, event, observedAtRender, actionEpochAtRender)}
                      >
                        {m.candidate_reload({}, options)}
                      </Button>
                    )}
                    {!confirmation && canDisclose && (
                      <div className="space-y-3">
                        <p id={shareHelp} className="max-w-prose text-base">
                          {m.statement_consent_share_help({}, options)}
                        </p>
                        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
                          <Button
                            aria-describedby={shareHelp}
                            className={consentAction}
                            ref={(node) => {
                              actionButtons.current.disclose = node;
                            }}
                            disabled={busy || !assertion?.identified}
                            onClick={(event) =>
                              openConfirmation('disclose', event, observedAtRender, actionEpochAtRender)
                            }
                          >
                            {m.statement_consent_share({}, options)}
                          </Button>
                          {leaveUnchanged && back}
                        </div>
                      </div>
                    )}
                    {!confirmation && canRetract && (
                      <div
                        className={`flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 ${canDisclose ? 'mt-2 border-t border-border pt-4' : ''}`}
                      >
                        <p id={retractHelp} className="min-w-0 flex-[1_1_16rem]">
                          {m.statement_consent_retract_help({}, options)}
                        </p>
                        <Button
                          aria-describedby={retractHelp}
                          variant="outline"
                          className={consentAction}
                          ref={(node) => {
                            actionButtons.current.retract = node;
                          }}
                          disabled={busy || !assertion?.identified}
                          onClick={(event) => openConfirmation('retract', event, observedAtRender, actionEpochAtRender)}
                        >
                          {m.statement_consent_retract({}, options)}
                        </Button>
                      </div>
                    )}
                    {confirmation && (
                      <section aria-labelledby={confirmationId}>
                        <ContentItemFrame
                          as="div"
                          data-consent-part="confirmation"
                          className="flex min-w-0 flex-col gap-4"
                        >
                          <h3
                            id={confirmationId}
                            ref={confirmationHeading}
                            tabIndex={-1}
                            className="scroll-mt-24 text-lg font-semibold focus:outline-2 focus:outline-offset-2 focus:outline-ring"
                          >
                            {confirmation.operation === 'disclose'
                              ? m.statement_consent_share({}, options)
                              : m.statement_consent_retract({}, options)}
                          </h3>
                          {assertionView}
                          <p className="max-w-prose text-base">
                            {confirmation.operation === 'disclose'
                              ? m.statement_consent_share_help({}, options)
                              : m.statement_consent_retract_help({}, options)}
                          </p>
                          {confirmation.operation === 'retract' && (
                            <p>{m.statement_consent_retract_note({}, options)}</p>
                          )}
                          <Field
                            orientation="horizontal"
                            className="min-w-0 items-start focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring"
                          >
                            <Checkbox
                              id={ownershipId}
                              checked={own}
                              disabled={busy || uncertain}
                              onCheckedChange={(checked) =>
                                acknowledgeOwnership(confirmation, actionEpochAtRender, checked === true)
                              }
                            />
                            <FieldLabel
                              className="min-w-0 max-w-full flex-1 leading-relaxed whitespace-normal [overflow-wrap:anywhere]"
                              htmlFor={ownershipId}
                            >
                              {m.statement_consent_own({}, options)}
                            </FieldLabel>
                          </Field>
                          {!uncertain && (
                            <div className="flex min-w-0 flex-wrap gap-2">
                              <Button
                                className={consentAction}
                                variant={confirmation.operation === 'retract' ? 'destructive' : 'default'}
                                disabled={busy || !own || !assertion?.identified}
                                onClick={(event) => void change(event, confirmation, actionEpochAtRender)}
                              >
                                {confirmation.operation === 'retract'
                                  ? m.statement_consent_confirm_retract({}, options)
                                  : m.statement_consent_confirm({}, options)}
                              </Button>
                              <Button
                                variant="outline"
                                className={consentAction}
                                disabled={busy}
                                onClick={(event) => cancelConfirmation(confirmation, actionEpochAtRender, event)}
                              >
                                {m.candidate_cancel({}, options)}
                              </Button>
                            </div>
                          )}
                        </ContentItemFrame>
                      </section>
                    )}
                  </>
                )}
              </ContentItemFrame>
            </section>
          )}
        </>
      )}
      {error && (
        <section
          ref={recoveryFocusTarget}
          tabIndex={-1}
          className="focus:outline-2 focus:outline-offset-2 focus:outline-ring"
          aria-label={recoveryLabel}
        >
          <ContentItemFrame
            as="div"
            data-consent-part="recovery"
            className="flex min-w-0 flex-col gap-3 border-t border-border pt-4"
          >
            {uncertain ? (
              <p role="alert">{m.statement_consent_uncertain({}, options)}</p>
            ) : (
              <ConsentError reason={error.reason} locale={locale} />
            )}
            {error.reason === 'denied' ? (
              <p className="text-sm text-muted-foreground">{m.statement_consent_authority({}, options)}</p>
            ) : null}
            <Button
              variant={request.current?.operation === 'retract' ? 'destructive' : 'outline'}
              className={`${consentAction} self-start`}
              disabled={busy}
              onClick={(event) =>
                void (uncertain
                  ? change(event, confirmation, actionEpochAtRender)
                  : load(page.current, event, observedAtRender, actionEpochAtRender))
              }
            >
              {recoveryLabel}
            </Button>
            {!uncertain && !terminal && page.current.cursor && (
              <Button
                variant="outline"
                className={`${consentAction} self-start`}
                disabled={busy}
                onClick={(event) => void load(undefined, event, observedAtRender, actionEpochAtRender)}
              >
                {m.statement_consent_restart({}, options)}
              </Button>
            )}
          </ContentItemFrame>
        </section>
      )}
      {(!candidate || confirmation) && publicResult}
      {!publicResult && error && <nav aria-label={m.statement_consent_title({}, options)}>{back}</nav>}
    </article>
  );
}
