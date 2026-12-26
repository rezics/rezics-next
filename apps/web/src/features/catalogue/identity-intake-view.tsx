import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import {
  identityIntentKey,
  normalizeIdentityQuery,
  readIdentityIntake,
  validIdentityLanguage,
  type CreateAuthority,
  type IdentityIntakeInput,
  type IdentityIntakePage,
} from './identity-intake';

type Viewer = 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
type PanelState =
  | { intentKey: string | null; phase: 'idle' | 'loading' }
  | { intentKey: string | null; phase: 'page'; page: IdentityIntakePage }
  | { intentKey: string | null; phase: 'failure' };
type IntakeReader = typeof readIdentityIntake;

export function CreateAuthorityStatus({
  locale,
  authority,
  pending,
  href,
  onRetry,
}: {
  locale: string;
  authority: CreateAuthority | null | undefined;
  pending?: boolean;
  href: string;
  onRetry?: () => void;
}) {
  const options = { locale: locale as never };
  const reasonId = useId();
  const signIn = (
    <a
      className="inline-flex font-medium underline underline-offset-4"
      href={`/auth/sign-in?return_to=${encodeURIComponent(href)}`}
    >
      {m.account_sign_in({}, options)}
    </a>
  );
  const retry =
    onRetry && (pending || authority?.state === 'unknown' || authority?.state === 'refused') ? (
      <Button className="ui-control" type="button" variant="outline" onClick={onRetry} aria-describedby={reasonId}>
        {m.identity_intake_authority_retry({}, options)}
      </Button>
    ) : null;
  if (pending && !authority)
    return (
      <div className="space-y-2">
        <p id={reasonId} role="status">
          {m.identity_intake_authority_reading({}, options)}
        </p>
        {retry}
      </div>
    );
  if (!authority) return null;
  if (authority.state === 'allowed')
    return (
      <p className="sr-only" role="status">
        {m.identity_intake_authority_allowed({}, options)}
      </p>
    );
  if (authority.state === 'guest')
    return (
      <p role="status">
        {m.identity_intake_authority_guest({}, options)} {signIn}
      </p>
    );
  const text =
    authority.state === 'refused'
      ? authority.reason === 'gate'
        ? m.identity_intake_authority_refused_gate({}, options)
        : authority.reason === 'suspended'
          ? m.identity_intake_authority_refused_suspended({}, options)
          : m.identity_intake_authority_refused_permission({}, options)
      : authority.reason === 'dependency'
        ? m.identity_intake_authority_dependency({}, options)
        : m.identity_intake_authority_unknown({}, options);
  return (
    <div className="space-y-2">
      <p id={reasonId} role="alert">
        {text}
      </p>
      {retry}
    </div>
  );
}

export function IdentityIntakePanel({
  locale,
  intent,
  version,
  viewerKey,
  viewerState,
  hasType,
  typeLabel,
  typeCurrent,
  disabled,
  confirmed,
  confirmedUnverified,
  onContinue,
  onClear,
  onRefreshType,
  inputId,
  read = readIdentityIntake,
  authority,
  onAuthority,
  onRefreshAuthority,
  authorityPending,
  createHref,
}: {
  locale: string;
  intent: IdentityIntakeInput | null;
  version: number;
  viewerKey: string;
  viewerState: Viewer;
  hasType: boolean;
  typeLabel?: string;
  typeCurrent: boolean;
  disabled: boolean;
  confirmed: boolean;
  confirmedUnverified: boolean;
  onContinue: (intentKey: string, unverified: boolean) => void;
  onClear: () => void;
  onRefreshType: () => void;
  inputId: string;
  read?: IntakeReader;
  authority?: CreateAuthority | null;
  onAuthority?: (authority: CreateAuthority) => void;
  onRefreshAuthority?: () => void;
  authorityPending?: boolean;
  createHref?: string;
}) {
  const options = { locale: locale as never };
  const panelId = useId();
  const headingId = `${panelId}-heading`;
  const onAuthorityRef = useRef(onAuthority);
  onAuthorityRef.current = onAuthority;
  const intentKey = identityIntentKey(intent, version, viewerKey);
  const currentKey = useRef(intentKey);
  currentKey.current = intentKey;
  const generation = useRef(0);
  const controller = useRef<AbortController | undefined>(undefined);
  const running = useRef(false);
  const [state, setState] = useState<PanelState>({ intentKey, phase: 'idle' });
  const currentState = state.intentKey === intentKey ? state : { intentKey, phase: 'idle' as const };

  useEffect(() => {
    generation.current++;
    controller.current?.abort();
    controller.current = undefined;
    running.current = false;
    return () => controller.current?.abort();
  }, [intentKey]);

  const admission = useRef<HTMLDivElement>(null);
  const choice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!confirmed) return;
    const review = document.getElementById('create-subject-submit');
    if (review && !review.matches(':disabled')) review.focus();
    else (admission.current?.querySelector<HTMLElement>('button, a') ?? choice.current)?.focus();
  }, [confirmed]);

  const query = intent ? normalizeIdentityQuery(intent.q) : null;
  const language = intent?.language ?? '';
  const termsReady = !!intent?.q.trim() && !!language.trim();
  const validLanguage = validIdentityLanguage(language);
  const validIntent = !!intentKey && typeCurrent && validLanguage;

  async function search() {
    if (!intent || !intentKey || !query || !validIntent || disabled || running.current) return;
    // A new read may fail or surface different matches for the same name.
    if (confirmed) onClear();
    controller.current?.abort();
    const requestGeneration = ++generation.current;
    const requestController = new AbortController();
    controller.current = requestController;
    running.current = true;
    setState({ intentKey, phase: 'loading' });
    try {
      const page = await read(
        { ...intent, q: query, language: language.trim() },
        requestGeneration,
        requestController.signal,
      );
      if (
        !requestController.signal.aborted &&
        generation.current === requestGeneration &&
        currentKey.current === intentKey
      ) {
        setState({ intentKey, phase: 'page', page });
        onAuthorityRef.current?.(page.actions.createAuthority);
      }
    } catch {
      if (
        !requestController.signal.aborted &&
        generation.current === requestGeneration &&
        currentKey.current === intentKey
      )
        setState({ intentKey, phase: 'failure' });
    } finally {
      if (generation.current === requestGeneration) running.current = false;
    }
  }

  function returnToTerms() {
    controller.current?.abort();
    generation.current++;
    running.current = false;
    setState({ intentKey, phase: 'idle' });
    onClear();
    document.getElementById(inputId)?.focus();
  }

  const page = currentState.phase === 'page' ? currentState.page : undefined;
  const loading = currentState.phase === 'loading';
  const failedLocally = currentState.phase === 'failure';
  const retry = failedLocally || page?.actions.retry === true;
  const continueWithResults = page?.actions.continueWithResults === true;
  const continueUnverified = failedLocally || page?.actions.continueUnverified === true;
  const primaryLabel = (hit: IdentityIntakePage['results'][number]): { language?: string; value: string } =>
    hit.labels.find((label) => label.language === intent?.language.trim()) ??
    hit.labels.find((label) => label.language === locale) ??
    hit.summary?.label ??
    hit.labels[0] ?? { value: m.identity_intake_metadata_unavailable({}, options) };

  const namesakes = identityPeers(
    page?.results ?? [],
    (hit) => hit.id,
    (hit) => {
      const labels = new Set(hit.labels.map((label) => label.value));
      if (hit.summary?.label) labels.add(hit.summary.label.value);
      return [primaryLabel(hit).value, hit.typeLabel, !!hit.summary?.creativeWork, ...[...labels].sort()];
    },
  );
  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 scroll-mt-24 space-y-4 border-t border-border pt-4 wrap-anywhere"
    >
      <div className="min-w-0 space-y-2">
        <h2 id={headingId} className="text-lg font-semibold">
          {m.identity_intake_heading({}, options)}
        </h2>
        <p className="text-sm text-muted-foreground">{m.identity_intake_help({}, options)}</p>
        {typeLabel ? (
          <p className="break-words text-sm">
            <span className="font-medium">{m.catalogue_create_type({}, options)}:</span> {typeLabel}
          </p>
        ) : null}
      </div>

      {!hasType ? <p role="status">{m.identity_intake_choose_type({}, options)}</p> : null}
      {hasType && !typeCurrent ? <p role="alert">{m.identity_intake_changed({}, options)}</p> : null}
      {hasType && typeCurrent && !termsReady ? <p role="status">{m.identity_intake_enter_terms({}, options)}</p> : null}
      {hasType && typeCurrent && termsReady && (!query || !validLanguage) ? (
        <p role="alert">{m.identity_intake_invalid({}, options)}</p>
      ) : null}

      <div id={inputId + '-matches'} className="flex min-w-0 scroll-mt-24 flex-wrap gap-2">
        {!retry ? (
          <Button
            className="ui-control"
            variant={page ? 'outline' : 'default'}
            type="button"
            disabled={!validIntent || disabled || loading}
            onClick={() => void search()}
          >
            {loading ? m.identity_intake_searching({}, options) : m.identity_intake_search({}, options)}
          </Button>
        ) : null}
        {retry ? (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={disabled || loading}
            onClick={() => (page?.status === 'stale' ? onRefreshType() : void search())}
          >
            {m.identity_intake_retry({}, options)}
          </Button>
        ) : null}
      </div>
      {loading ? (
        <p role="status" aria-live="polite">
          {m.identity_intake_searching({}, options)}
        </p>
      ) : null}

      {(page?.viewer.state === 'signed-out' && page.status !== 'signed-out') ||
      (!page && failedLocally && viewerState === 'signed-out') ? (
        <p role="status">{m.identity_intake_signed_out({}, options)}</p>
      ) : null}
      {page?.status === 'empty' ? <p role="status">{m.identity_intake_empty({}, options)}</p> : null}
      {page?.status === 'partial' ? <p role="status">{m.identity_intake_partial({}, options)}</p> : null}
      {page?.status === 'unavailable' || failedLocally ? (
        <p role="alert">{m.identity_intake_unavailable({}, options)}</p>
      ) : null}
      {page?.status === 'denied' ? <p role="alert">{m.identity_intake_denied({}, options)}</p> : null}
      {page?.status === 'signed-out' ? <p role="alert">{m.identity_intake_signed_out({}, options)}</p> : null}
      {page?.status === 'stale' ? <p role="alert">{m.identity_intake_changed({}, options)}</p> : null}
      {page?.status === 'invalid' ? <p role="alert">{m.identity_intake_invalid({}, options)}</p> : null}
      {page?.viewer.state === 'unavailable' || viewerState === 'unavailable' ? (
        <p role="status">{m.catalogue_create_unavailable({}, options)}</p>
      ) : null}

      {page?.results.length ? (
        <div role="region" aria-label={m.identity_intake_results({}, options)} className="min-w-0 space-y-3">
          <h3 aria-live="polite" className="text-base font-semibold">
            {m.identity_intake_results({}, options)}
          </h3>
          <ul className="min-w-0 divide-y divide-border">
            {page.results.map((hit) => {
              const label = primaryLabel(hit);
              const summaryLabel = hit.summary?.label;
              const alternateLabels = hit.labels.filter(
                (entry) => entry.value !== label.value || entry.language !== label.language,
              );
              const typeLabel = hit.typeLabel ?? m.identity_intake_metadata_unavailable({}, options);
              const linkLabel = hit.labels[0]?.value ?? hit.summary?.label?.value ?? '';
              const candidateId = `${panelId}-candidate-${encodeURIComponent(hit.id)}`;
              const peers = namesakes.get(hit.id);
              const referenceId = `${candidateId}-reference`;
              const openActionId = `${candidateId}-open-action`;
              const newTabId = `${candidateId}-new-tab`;
              const href = subjectHref({ id: hit.id, label: linkLabel }, locale).href;
              return (
                <li key={hit.id} className="min-w-0 py-3 sm:py-4">
                  <article
                    aria-labelledby={`${candidateId} ${referenceId}`}
                    className="grid min-w-0 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)] sm:gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <h4 id={candidateId} lang={label.language} dir="auto" className="font-semibold">
                        {label.value}
                      </h4>
                      <div
                        id={referenceId}
                        className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
                      >
                        <span>
                          {typeLabel}
                          {hit.summary?.creativeWork && <> · {m.identity_intake_grain_work({}, options)}</>}
                        </span>
                        {(!linkLabel || peers) && (
                          <ResourceIdentifier
                            value={hit.id}
                            label={m.specialist_identity_subject_id({}, options)}
                            peers={peers}
                            locale={locale}
                          />
                        )}
                      </div>
                      {hit.summary?.description && (
                        <p
                          lang={hit.summary.description.language}
                          dir="auto"
                          className="max-w-prose text-sm wrap-anywhere"
                        >
                          {hit.summary.description.value}
                        </p>
                      )}
                      {summaryLabel &&
                        (summaryLabel.value !== label.value || summaryLabel.language !== label.language) &&
                        !alternateLabels.some(
                          (entry) => entry.value === summaryLabel.value && entry.language === summaryLabel.language,
                        ) && (
                          <p lang={summaryLabel.language} dir="auto" className="text-sm">
                            {summaryLabel.value}
                          </p>
                        )}
                      {alternateLabels.length ? (
                        <div className="min-w-0 text-sm">
                          <p className="font-medium">{m.identity_intake_other_labels({}, options)}</p>
                          <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
                            {alternateLabels.map((entry) => (
                              <li
                                key={`${entry.language}-${entry.value}`}
                                lang={entry.language}
                                className="break-words"
                              >
                                {entry.value} <span className="text-muted-foreground">({entry.language})</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>

                    <a
                      className={buttonVariants({ className: 'ui-control', variant: 'outline' })}
                      href={href}
                      aria-labelledby={`${candidateId} ${referenceId} ${openActionId} ${newTabId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span id={openActionId}>{m.identity_intake_open({}, options)}</span>
                      <span id={newTabId} className="sr-only">
                        {' · '}
                        {m.guide_new_tab({}, options)}
                      </span>
                    </a>
                  </article>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="contents" ref={admission}>
        <CreateAuthorityStatus
          locale={locale}
          authority={authority ?? page?.actions.createAuthority}
          href={createHref ?? `/${locale}/catalogue/new`}
          {...(authorityPending ? { pending: true } : {})}
          {...(onRefreshAuthority ? { onRetry: onRefreshAuthority } : {})}
        />
      </div>
      <div className="flex min-w-0 flex-wrap gap-2">
        {!confirmed && continueWithResults && intentKey ? (
          <Button
            className="ui-control"
            type="button"
            variant={page?.results.length ? 'outline' : 'default'}
            disabled={disabled}
            onClick={() => onContinue(intentKey, false)}
          >
            {m.identity_intake_continue({}, options)}
          </Button>
        ) : null}
        {!confirmed && continueUnverified && intentKey ? (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => onContinue(intentKey, true)}
          >
            {m.identity_intake_unverified({}, options)}
          </Button>
        ) : null}
        {/* A locked form can represent a pending or uncertain write. Its own receipt owns the outcome. */}
        {confirmed && !disabled ? (
          <p ref={choice} role="status" tabIndex={-1} className="content-center text-sm">
            {confirmedUnverified
              ? m.identity_intake_draft_unverified({}, options)
              : m.identity_intake_draft({}, options)}
          </p>
        ) : null}
        {currentState.phase !== 'idle' ? (
          <Button className="ui-control" type="button" variant="ghost" disabled={disabled} onClick={returnToTerms}>
            {m.identity_intake_return({}, options)}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
