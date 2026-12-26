import { PreviewSubjectFields, previewTargets } from './preview-subject-fields';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { profileDigest, UI_LOCALES, VIEWS, type PresentationProfile, type View } from '@rezics/composition';
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../../paraglide/messages.js';
import { presentationMessageOptions } from './curate-view-editor-messages';
import { presentationViewNames } from './curate-view-editor';
import type { CurationAdmissionLease } from './curation-reader-admission';
import {
  captureDraftPreview,
  isSupportedDraftPreviewTarget,
  type DraftPreviewInput,
  type DraftPreviewRead,
  type DraftPreviewResult,
  type DraftPreviewTarget,
} from './draft-preview';
import { PublishedPresentationPage } from './presentation-preview-view';

type Owner = { lease: CurationAdmissionLease; read: DraftPreviewRead };
type Capture = { owner: Owner; input: DraftPreviewInput; digest: string };
type Kind = 'subject' | 'account' | 'route';
const sameOwner = (a: Owner, b: Owner) => a.lease === b.lease && a.read === b.read;
const control = 'ui-control';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const accountPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function kindOf(target: DraftPreviewTarget): Kind {
  if ('subject' in target) return 'subject';
  if ('account' in target) return 'account';
  return 'route';
}

function kindName(target: DraftPreviewTarget, options: ReturnType<typeof presentationMessageOptions>) {
  const kind = kindOf(target);
  return kind === 'subject'
    ? m.presentation_preview_subject({}, options)
    : kind === 'account'
      ? m.draft_preview_account({}, options)
      : m.presentation_preview_route({}, options);
}

function identityOf(target: DraftPreviewTarget) {
  if ('subject' in target) return target.subject;
  if ('account' in target) return target.account;
  return target.route;
}

function viewOf(target: DraftPreviewTarget) {
  return 'view' in target ? (target.view ?? 'overview') : null;
}

function realmOf(target: DraftPreviewTarget) {
  return 'subject' in target ? target.realm?.trim() || null : null;
}

function targetFromFields(kind: Kind, address: string, realm: string, view: View): DraftPreviewTarget {
  const entered = address.trim();
  if (kind === 'route') return { route: entered };
  if (kind === 'account') return { account: entered, view };
  const selectedRealm = realm.trim();
  return { subject: entered, ...(selectedRealm ? { realm: selectedRealm } : {}), view };
}

function CapturedTarget({
  target,
  locale,
  options,
  page,
}: {
  target: DraftPreviewTarget;
  locale: string;
  options: ReturnType<typeof presentationMessageOptions>;
  page?: Extract<DraftPreviewResult, { ok: true }>['page'];
}) {
  const kind = kindOf(target);
  const identity = identityOf(target);
  const nativeIdentity =
    page && kind === 'subject' && typeof page.subject === 'string'
      ? page.subject
      : page && 'account' in target && page.account?.handle === target.account
        ? page.account.handle
        : page && 'route' in target && page.template.scope === 'route' && page.template.key === target.route
          ? page.template.key
          : null;
  const nativeLabel =
    kind === 'subject'
      ? m.draft_preview_native_subject({}, options)
      : kind === 'account'
        ? m.draft_preview_native_account({}, options)
        : m.draft_preview_native_route({}, options);
  const viewNames = presentationViewNames(locale);
  const confirmed = kind === 'subject' && page ? previewTargets(locale, page) : undefined;
  const renderSubject = (id: string) =>
    confirmed?.entry?.id === id ? (
      <bdi>{confirmed.entry.title}</bdi>
    ) : (
      <ResourceIdentifier value={id} locale={locale} label={m.draft_preview_subject_id({}, options)} />
    );
  const realm = realmOf(target);

  return (
    <dl className="grid min-w-0 gap-x-5 gap-y-3 border-y py-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      <div className="min-w-0">
        <dt className="text-muted-foreground">
          {nativeIdentity === identity ? (
            nativeLabel
          ) : (
            <>
              {m.draft_preview_entered_intent({}, options)} · {kindName(target, options)}
            </>
          )}
        </dt>
        <dd className="mt-1 wrap-anywhere font-medium">{kind === 'subject' ? renderSubject(identity) : identity}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-muted-foreground">{m.draft_preview_locale_label({}, options)}</dt>
        <dd className="mt-1 break-all font-medium">{locale}</dd>
      </div>
      {kind !== 'route' && (
        <div className="min-w-0">
          <dt className="text-muted-foreground">{m.draft_preview_view({}, options)}</dt>
          <dd className="mt-1 break-words font-medium [overflow-wrap:anywhere]">
            {viewNames[viewOf(target) ?? 'overview']}
          </dd>
        </div>
      )}
      {kind === 'subject' && (
        <div className="min-w-0">
          <dt className="text-muted-foreground">{m.realm_resource_label({}, options)}</dt>
          <dd className="mt-1 wrap-anywhere font-medium">
            {realm ? (
              confirmed?.population?.realmId === realm ? (
                <bdi>{confirmed.population.title}</bdi>
              ) : (
                <ResourceIdentifier value={realm} locale={locale} label={m.realm_resource_label({}, options)} />
              )
            ) : (
              m.draft_preview_global_realm({}, options)
            )}
          </dd>
        </div>
      )}
      {page && nativeIdentity !== identity && (
        <div className="min-w-0">
          <dt className="text-muted-foreground">{nativeLabel}</dt>
          <dd className="mt-1 break-all font-medium">
            {nativeIdentity && kind === 'subject'
              ? renderSubject(nativeIdentity)
              : (nativeIdentity ?? m.draft_preview_native_identity_unavailable({}, options))}
          </dd>
        </div>
      )}
    </dl>
  );
}

/** Only deliberate capture sends a candidate; edits keep one frozen result available for review. */
export function DraftPreviewPanel({
  profile,
  locale,
  lease,
  read,
  focusHandoff,
  onReturn,
}: {
  profile: PresentationProfile;
  locale: string;
  lease: CurationAdmissionLease;
  read: DraftPreviewRead;
  focusHandoff?: Set<string>;
  onReturn?: () => void;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const options = presentationMessageOptions(locale);
  const [kind, setKind] = useState<Kind>('subject');
  const [addresses, setAddresses] = useState({ account: '', route: '' });
  const [targets, setTargets] = useState(() => previewTargets(locale));
  const [choosing, setChoosing] = useState(false);
  const address = kind === 'subject' ? targets.subject : addresses[kind];
  const realm = targets.realm;
  const [view, setView] = useState<View>('overview');
  const [capture, setCapture] = useState<Capture | null>(null);
  const [output, setOutput] = useState<DraftPreviewResult | null>(null);
  const [pending, setPending] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(true);
  const [attempted, setAttempted] = useState(false);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const pendingRef = useRef(false);
  const visit = useRef<AbortController | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const captureButton = useRef<HTMLButtonElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const restoreCaptureFocus = useRef(false);
  const focusCapture = useRef(false);
  const owner = { lease, read };
  const currentOwner = useRef(owner);
  const previousOwner = useRef(owner);
  currentOwner.current = owner;

  const profileRevision = useRef({ profile, value: 0 });
  if (profileRevision.current.profile !== profile)
    profileRevision.current = { profile, value: profileRevision.current.value + 1 };
  const localeRevision = useRef({ locale, value: 0 });
  if (localeRevision.current.locale !== locale)
    localeRevision.current = { locale, value: localeRevision.current.value + 1 };
  const observedProfile = useRef(profile);
  const observedLocale = useRef(locale);

  const candidateTarget = useMemo(() => targetFromFields(kind, address, realm, view), [kind, address, realm, view]);
  const localErrors = useMemo(() => {
    const localeError = !(UI_LOCALES as readonly string[]).includes(locale);
    const entered = address.trim();
    const addressError = !entered
      ? 'required'
      : kind === 'subject'
        ? uuidPattern.test(entered)
          ? null
          : 'subject'
        : kind === 'account'
          ? accountPattern.test(entered)
            ? null
            : 'account'
          : isSupportedDraftPreviewTarget(candidateTarget, locale)
            ? null
            : 'route';
    const realmError = kind === 'subject' && realm.trim() && !uuidPattern.test(realm.trim()) ? 'realm' : null;
    return { localeError, addressError, realmError };
  }, [address, candidateTarget, kind, locale, realm]);
  const candidateInput = useMemo(() => {
    if (
      localErrors.localeError ||
      localErrors.addressError ||
      localErrors.realmError ||
      !isSupportedDraftPreviewTarget(candidateTarget, locale)
    )
      return null;
    return captureDraftPreview({ expectedReader: lease.reader, profile, locale, target: candidateTarget });
  }, [candidateTarget, lease.reader, locale, localErrors, profile]);
  function abortVisit() {
    visit.current?.abort();
    visit.current = null;
  }
  const currentProfileDigest = useMemo(() => {
    try {
      return profileDigest(profile);
    } catch {
      return null;
    }
  }, [profile]);

  function stopPendingForCandidateChange() {
    if (!pendingRef.current) return;
    sequence.current++;
    abortVisit();
    pendingRef.current = false;
    setPending(false);
    setOutput({ ok: false, reason: 'interrupted' });
  }

  function retire() {
    const document = sectionRef.current?.ownerDocument;
    if (document && outputRef.current?.contains(document.activeElement)) restoreCaptureFocus.current = true;
    sequence.current++;
    abortVisit();
    pendingRef.current = false;
    setCapture(null);
    setOutput(null);
    setPending(false);
  }

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sequence.current++;
      abortVisit();
      pendingRef.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    const section = sectionRef.current;
    const document = section?.ownerDocument;
    if (!section || !document) return;
    if (focusHandoff?.has(lease.reader)) {
      focusHandoff.delete(lease.reader);
      const active = document.activeElement;
      if (active === document.body || !active?.isConnected) captureButton.current?.focus();
    }
    return () => {
      if (section.contains(document.activeElement)) focusHandoff?.add(lease.reader);
    };
  }, [focusHandoff, lease.reader]);
  useLayoutEffect(() => {
    if (focusCapture.current && reviewOpen) {
      focusCapture.current = false;
      captureButton.current?.focus();
    }
  }, [reviewOpen, addresses]);
  useLayoutEffect(() => {
    if (!restoreCaptureFocus.current) return;
    restoreCaptureFocus.current = false;
    const document = sectionRef.current?.ownerDocument;
    const active = document?.activeElement;
    if (document && (active === document.body || !active?.isConnected)) captureButton.current?.focus();
  }, [capture, output, pending]);
  useLayoutEffect(() => {
    if (!sameOwner(previousOwner.current, owner)) retire();
    previousOwner.current = owner;
  }, [lease, read]);
  useLayoutEffect(() => {
    if (observedLocale.current !== locale) {
      observedLocale.current = locale;
      stopPendingForCandidateChange();
    }
  }, [locale]);
  useLayoutEffect(() => {
    if (observedProfile.current !== profile) {
      observedProfile.current = profile;
      stopPendingForCandidateChange();
    }
  }, [profile]);
  useLayoutEffect(
    () =>
      lease.onRetire((silent) => {
        sequence.current++;
        abortVisit();
        pendingRef.current = false;
        if (!silent && mounted.current) {
          setCapture(null);
          setOutput(null);
          setPending(false);
        }
      }),
    [lease],
  );
  // The admission lease owns reader health. Credential rotation retires only preview work.
  useLayoutEffect(() => {
    const credential = () => queryClient.getQueryData<{ csrfToken?: string | null }>(['session'])?.csrfToken;
    let previous = credential();
    return queryClient.getQueryCache().subscribe(() => {
      const next = credential();
      if (next === previous) return;
      previous = next;
      retire();
    });
  }, [queryClient]);

  const active = capture && sameOwner(capture.owner, owner) && lease.isCurrent() ? capture : null;
  const result = active ? output : null;
  const busy = !!active && pending;
  const candidateChanged = active
    ? currentProfileDigest !== active.digest ||
      locale !== active.input.locale ||
      kindOf(candidateTarget) !== kindOf(active.input.target) ||
      identityOf(candidateTarget) !== identityOf(active.input.target) ||
      viewOf(candidateTarget) !== viewOf(active.input.target) ||
      realmOf(candidateTarget) !== realmOf(active.input.target)
    : false;
  const views = presentationViewNames(locale);
  const failures = {
    invalid: m.presentation_preview_invalid,
    denied: m.draft_preview_native_refusal,
    missing: m.presentation_preview_missing,
    unavailable: m.draft_preview_dependency_failure,
    interrupted: m.draft_preview_interrupted,
    redirect: m.presentation_preview_redirect,
  };
  const addressLabel =
    kind === 'account' ? m.draft_preview_account({}, options) : m.presentation_preview_route({}, options);
  const addressHelp =
    kind === 'account' ? m.draft_preview_account_help({}, options) : m.draft_preview_route_help({}, options);
  const addressError =
    attempted && localErrors.addressError
      ? localErrors.addressError === 'required'
        ? m.draft_preview_address_required({}, options)
        : localErrors.addressError === 'subject'
          ? m.draft_preview_subject_invalid({}, options)
          : localErrors.addressError === 'account'
            ? m.draft_preview_account_invalid({}, options)
            : m.draft_preview_route_invalid({}, options)
      : null;
  const realmError = attempted && localErrors.realmError ? m.draft_preview_realm_invalid({}, options) : null;
  const localeError = attempted && localErrors.localeError ? m.draft_preview_locale_invalid({}, options) : null;
  const currentCandidateInvalid = attempted && !candidateInput && !addressError && !realmError && !localeError;

  async function execute(captured: Capture) {
    if (!lease.isCurrent()) return;
    const document = sectionRef.current?.ownerDocument;
    if (document && outputRef.current?.contains(document.activeElement)) restoreCaptureFocus.current = true;
    const serial = ++sequence.current;
    abortVisit();
    const controller = new AbortController();
    visit.current = controller;
    const profileAtStart = profileRevision.current.value;
    const localeAtStart = localeRevision.current.value;
    pendingRef.current = true;
    setPending(true);
    setOutput(null);
    let next: DraftPreviewResult;
    try {
      next = await captured.owner.read(structuredClone(captured.input), controller.signal);
    } catch {
      next = { ok: false, reason: 'unavailable' };
    }
    if (
      !mounted.current ||
      controller.signal.aborted ||
      visit.current !== controller ||
      serial !== sequence.current ||
      !captured.owner.lease.isCurrent() ||
      !sameOwner(captured.owner, currentOwner.current) ||
      profileAtStart !== profileRevision.current.value ||
      localeAtStart !== localeRevision.current.value
    )
      return;
    visit.current = null;
    pendingRef.current = false;
    setPending(false);
    setOutput(next);
  }

  function takeCapture(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (localErrors.localeError || localErrors.addressError || localErrors.realmError || !candidateInput) return;
    if (!lease.isCurrent() || choosing) return;
    const captured = { owner, input: candidateInput, digest: profileDigest(candidateInput.profile) };
    setCapture(captured);
    setOutput(null);
    void execute(captured);
  }

  function interrupt() {
    if (!active || !busy) return;
    sequence.current++;
    abortVisit();
    pendingRef.current = false;
    setPending(false);
    setOutput({ ok: false, reason: 'interrupted' });
  }

  function returnToEditor() {
    setReviewOpen(false);
    setChoosing(false);
    onReturn?.();
  }

  function reopenReview() {
    focusCapture.current = true;
    setReviewOpen(true);
  }

  return (
    <section ref={sectionRef} aria-labelledby={`${id}-title`} className="min-w-0 space-y-4">
      <header className="space-y-2">
        <h2 id={`${id}-title`} className="text-xl font-semibold">
          {m.draft_preview_title({}, options)}
        </h2>
        {reviewOpen && <p className="text-sm text-muted-foreground">{m.draft_preview_help({}, options)}</p>}
      </header>

      {!reviewOpen ? (
        <Button type="button" className={control} onClick={reopenReview}>
          {m.draft_preview_reopen({}, options)}
        </Button>
      ) : (
        <>
          <form onSubmit={takeCapture} aria-busy={busy} className="space-y-4">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel className={kind === 'subject' ? 'sm:min-h-8' : undefined} htmlFor={`${id}-kind`}>
                  {m.presentation_preview_target({}, options)}
                </FieldLabel>
                <SharedSelect.Select
                  value={kind}
                  items={[
                    { value: 'subject', label: m.presentation_preview_subject({}, options) },
                    { value: 'account', label: m.draft_preview_account({}, options) },
                    { value: 'route', label: m.presentation_preview_route({}, options) },
                  ]}
                  onValueChange={(value) => {
                    if (!value || value === kind) return;
                    setKind(value as Kind);
                    setChoosing(false);
                    setAttempted(false);
                  }}
                >
                  <SharedSelect.SelectTrigger id={`${id}-kind`} className="w-full min-w-0">
                    <SharedSelect.SelectValue />
                  </SharedSelect.SelectTrigger>
                  <SharedSelect.SelectContent>
                    <SharedSelect.SelectGroup>
                      <SharedSelect.SelectItem value="subject">
                        {m.presentation_preview_subject({}, options)}
                      </SharedSelect.SelectItem>
                      <SharedSelect.SelectItem value="account">
                        {m.draft_preview_account({}, options)}
                      </SharedSelect.SelectItem>
                      <SharedSelect.SelectItem value="route">
                        {m.presentation_preview_route({}, options)}
                      </SharedSelect.SelectItem>
                    </SharedSelect.SelectGroup>
                  </SharedSelect.SelectContent>
                </SharedSelect.Select>
              </Field>
              {kind === 'subject' ? (
                <PreviewSubjectFields
                  locale={locale}
                  addressId={id + '-address'}
                  realmId={id + '-realm'}
                  value={targets}
                  verifiedPage={result?.ok && active?.input.locale === locale ? result.page : undefined}
                  change={(next) => {
                    if (next.subject !== targets.subject || next.realm !== targets.realm) setAttempted(false);
                    setTargets(next);
                  }}
                  onEditingChange={setChoosing}
                  subjectError={addressError}
                  realmError={realmError}
                />
              ) : (
                <Field data-invalid={!!addressError}>
                  <FieldLabel htmlFor={`${id}-address`}>{addressLabel}</FieldLabel>
                  <Input
                    id={`${id}-address`}
                    value={address}
                    maxLength={kind === 'route' ? 512 : 64}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={!!addressError}
                    aria-describedby={`${id}-address-help${addressError ? ` ${id}-address-error` : ''}`}
                    onChange={(event) => setAddresses({ ...addresses, [kind]: event.target.value })}
                  />
                  <p id={`${id}-address-help`} className="text-sm text-muted-foreground">
                    {addressHelp}
                  </p>
                  {addressError && (
                    <p id={`${id}-address-error`} className="text-sm text-destructive" role="alert">
                      {addressError}
                    </p>
                  )}
                </Field>
              )}
              {kind !== 'route' && (
                <Field>
                  <FieldLabel htmlFor={`${id}-view`}>{m.draft_preview_view({}, options)}</FieldLabel>
                  <SharedSelect.Select
                    value={view}
                    items={VIEWS.map((name) => ({ value: name, label: views[name] }))}
                    onValueChange={(value) => value !== null && setView(value as View)}
                  >
                    <SharedSelect.SelectTrigger id={`${id}-view`} className="w-full min-w-0">
                      <SharedSelect.SelectValue />
                    </SharedSelect.SelectTrigger>
                    <SharedSelect.SelectContent>
                      <SharedSelect.SelectGroup>
                        {VIEWS.map((name) => (
                          <SharedSelect.SelectItem key={name} value={name}>
                            {views[name]}
                          </SharedSelect.SelectItem>
                        ))}
                      </SharedSelect.SelectGroup>
                    </SharedSelect.SelectContent>
                  </SharedSelect.Select>
                </Field>
              )}
            </div>
            {localeError && (
              <p role="alert" className="text-sm text-destructive">
                {localeError}
              </p>
            )}
            {currentCandidateInvalid && (
              <p role="alert" className="text-sm text-destructive">
                {m.draft_preview_profile_invalid({}, options)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-muted-foreground">
                {m.draft_preview_locale_label({}, options)} · {locale}
              </span>
              <Button ref={captureButton} type="submit" className={control} disabled={!lease.isCurrent() || choosing}>
                {active ? m.draft_preview_recapture({}, options) : m.draft_preview_capture({}, options)}
              </Button>
              {busy && (
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  onClick={(event) => {
                    if (sectionRef.current?.ownerDocument.activeElement === event.currentTarget)
                      restoreCaptureFocus.current = true;
                    interrupt();
                  }}
                >
                  {m.draft_preview_interrupt({}, options)}
                </Button>
              )}
              {active && !busy && (candidateChanged || result?.ok === false) && (
                <Button
                  type="button"
                  variant="outline"
                  className={control}
                  onClick={(event) => {
                    if (sectionRef.current?.ownerDocument.activeElement === event.currentTarget)
                      restoreCaptureFocus.current = true;
                    void execute(active);
                  }}
                >
                  {m.draft_preview_retry({}, options)}
                </Button>
              )}
            </div>
          </form>

          {active && (
            <section aria-labelledby={`${id}-captured`} className="min-w-0 space-y-3 border-t border-border pt-4">
              <h3 id={`${id}-captured`} className="font-semibold">
                {m.draft_preview_captured_summary({}, options)}
              </h3>
              <CapturedTarget
                target={active.input.target}
                locale={active.input.locale}
                options={options}
                {...(result?.ok ? { page: result.page } : {})}
              />
              {candidateChanged && (
                <div role="status" className="space-y-2 rounded-md bg-muted/40 p-3 text-sm">
                  <p>{m.draft_preview_changed({}, options)}</p>
                  {currentProfileDigest !== active.digest && <p>{m.draft_preview_profile_changed({}, options)}</p>}
                </div>
              )}
              <ResourceDetails label={m.draft_preview_technical_details({}, options)} locale={locale}>
                <dl className="grid min-w-0 gap-2 pt-2 sm:grid-cols-2">
                  <IdentifierDetail
                    label={m.draft_preview_digest_label({}, options)}
                    value={active.digest}
                    locale={locale}
                  />
                  {'subject' in active.input.target ? (
                    <IdentifierDetail
                      label={m.draft_preview_exact_target({}, options)}
                      value={active.input.target.subject}
                      locale={locale}
                    />
                  ) : (
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">{m.draft_preview_exact_target({}, options)}</dt>
                      <dd className="wrap-anywhere">{identityOf(active.input.target)}</dd>
                    </div>
                  )}
                  {'subject' in active.input.target && active.input.target.realm && (
                    <IdentifierDetail
                      label={m.realm_resource_label({}, options)}
                      value={active.input.target.realm}
                      locale={locale}
                    />
                  )}
                </dl>
              </ResourceDetails>
            </section>
          )}

          {busy && (
            <p role="status" aria-live="polite">
              {m.draft_preview_running({}, options)}
            </p>
          )}
          <div ref={outputRef} className="min-w-0 space-y-3">
            {result && !result.ok && (
              <div role="alert" className="space-y-2">
                <p>{failures[result.reason]({}, options)}</p>
                {result.reason === 'interrupted' && (
                  <p className="text-sm text-muted-foreground">{m.draft_preview_stop_request({}, options)}</p>
                )}
                {result.reason === 'redirect' && (
                  <Button
                    type="button"
                    variant="outline"
                    className={control}
                    onClick={() => {
                      focusCapture.current = true;
                      setChoosing(false);
                      setKind('account');
                      setAddresses({ ...addresses, account: result.handle });
                      setAttempted(false);
                    }}
                  >
                    {m.draft_preview_correct({ handle: result.handle }, options)}
                  </Button>
                )}
              </div>
            )}
            {active && result?.ok && (
              <div className="min-w-0 space-y-3">
                <div role="status" className="text-sm text-muted-foreground">
                  <span>{m.draft_preview_success({}, options)}</span>{' '}
                  <span>{m.draft_preview_not_publication({}, options)}</span>
                </div>
                <PublishedPresentationPage result={result} />
              </div>
            )}
          </div>
          {onReturn && (
            <Button type="button" variant="outline" className={control} onClick={returnToEditor}>
              {m.draft_preview_return_editor({}, options)}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
