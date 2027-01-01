import { ArrowRight } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import {
  AuthoringDepartureProvider,
  useAuthoringDeparture,
  type AuthoringLocation,
} from '../threads/authoring-departure';
import { IdentifierDetail } from '../resource-identifier';
import { ConsentToExposure, RealmPolicyFields, realmPolicySummary } from './realm-policy-fields';
import {
  hasPublicIntroduction,
  realmPolicyOf,
  realmPresets,
  sameRealmPolicy,
  validRealmPolicy,
  widensAudience,
  type RealmPolicy,
} from './realm-policy';
import { RealmMembersLink } from './members/entry';
import { ManagementReferences } from './members/management-ui';
import { isRealmContextId } from './realm-context';
import { ContextIdentity, SetupContextPickerField } from './setup-context-picker-field';
import {
  createSetupContextPicker,
  unavailableContextChoiceSource,
  type ContextChoiceSource,
} from './setup-context-picker';
import {
  applySetupResult,
  setupAttempt,
  setupMetadataChanges,
  retainSetupAttempt,
  type SetupRealm,
  type SetupSnapshot,
  type SetupFailure,
  type SetupCommand,
  type SetupDraftCommand,
  type SetupChoice,
  type SetupResult,
} from './realm-setup';
import {
  RealmSetupCallerLifetimeContext,
  standaloneRealmSetupLifetime,
  type RealmSetupCallerLifetime,
} from './realm-setup-lifetime';

const useCallerLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const setupNavigationContext = ({ pathname, search }: AuthoringLocation) =>
  JSON.stringify([pathname, typeof search.realmId === 'string' ? search.realmId : null]);
const unavailable: SetupFailure = { kind: 'failure', reason: 'unavailable', status: 503 };

export type SetupTransport = {
  contexts?: ContextChoiceSource;
  command(command: SetupCommand): Promise<SetupResult>;
  read(realmId?: string): Promise<SetupSnapshot | SetupFailure>;
  choice(kind: 'context', id: string): Promise<SetupChoice | SetupFailure>;
};

export const emptySetup: SetupSnapshot = {
  kind: 'ready',
  realm: null,
  permitted: { address: false, settings: false },
};

function problemText(problem: SetupFailure) {
  switch (problem.reason) {
    case 'conflict':
      return m.realm_setup_conflict();
    case 'denied':
      return m.realm_setup_denied();
    case 'invalid':
      return m.realm_setup_invalid();
    case 'unavailable':
      return m.realm_setup_unavailable();
  }
}

type RealmSetupFormProps = {
  initial: SetupSnapshot | SetupFailure;
  transport: SetupTransport;
  settingsOrigin?: (realm: SetupRealm) => string | undefined;
};

export function RealmSetupForm(props: RealmSetupFormProps) {
  const { initial, transport } = props;
  const inherited = useContext(RealmSetupCallerLifetimeContext);
  const initialIdentity = JSON.stringify(initial);
  const standalone = useMemo(() => standaloneRealmSetupLifetime(), [initialIdentity, transport]);
  const caller = inherited ?? standalone;
  return (
    <AuthoringDepartureProvider
      key={caller.id}
      navigationContext={setupNavigationContext}
      onNavigationLeave={() => caller.retire()}
      navigationMessages={{
        title: m.realm_setup_leave_title(),
        unsaved: m.realm_setup_leave_unsaved(),
        pending: m.realm_setup_leave_pending(),
      }}
    >
      <RealmSetupFormVisit {...props} caller={caller} />
    </AuthoringDepartureProvider>
  );
}

function RealmSetupFormVisit({
  initial,
  transport,
  settingsOrigin,
  caller,
}: RealmSetupFormProps & { caller: RealmSetupCallerLifetime }) {
  const revision = useSyncExternalStore(caller.subscribe, caller.snapshot, caller.snapshot);
  useCallerLayoutEffect(() => caller.connect(), [caller]);
  const controlsId = useId();
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const catalogueLink = useRef<HTMLAnchorElement>(null);
  const [snapshot, setSnapshot] = useState(initial.kind === 'ready' ? initial : emptySetup);
  const [loaded, setLoaded] = useState(initial.kind === 'ready');
  const [problem, setProblem] = useState<SetupFailure | null>(initial.kind === 'failure' ? initial : null);
  const [busy, setBusy] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [followUp, setFollowUp] = useState<SetupCommand | null>(null);
  const [compared, setCompared] = useState(false);
  const [pending, setPending] = useState<SetupCommand | null>(null);
  const [created, setCreated] = useState(false);
  const [saved, setSaved] = useState<'address' | 'settings' | 'catalogue' | null>(null);
  const inFlight = useRef(false);
  const { realm, permitted } = snapshot;
  const readOnly = realm?.governanceReadOnly;
  const showSettings = loaded && !created && !readOnly && (!realm || permitted.settings);
  const [title, setTitle] = useState(realm?.title ?? '');
  const [summary, setSummary] = useState(realm?.summary ?? '');
  const [address, setAddress] = useState(realm?.address ?? '');
  const [policy, setPolicy] = useState<RealmPolicy>(() => (realm ? realmPolicyOf(realm) : realmPresets.public));
  const [introduction, setIntroduction] = useState(realm?.publicDescription ?? '');
  const publicDescription = hasPublicIntroduction(policy) ? introduction : (realm?.publicDescription ?? '');
  const exposure = realm && widensAudience(realm, policy);
  const [consent, setConsent] = useState<string | null>(null);
  const audienceDraft = JSON.stringify([realm?.head, policy, title, summary, publicDescription]);
  const source = useMemo(
    () => transport.contexts ?? unavailableContextChoiceSource((id) => transport.choice('context', id)),
    [transport],
  );
  const catalogue = useRef<HTMLDetailsElement>(null);
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const picker = useMemo(() => createSetupContextPicker(source, realm?.contextId ?? ''), [source]);
  const context = useSyncExternalStore(picker.subscribe, picker.getSnapshot, picker.getSnapshot);
  const selectionVersion = picker.selectionVersion();
  useCallerLayoutEffect(() => picker.connect(), [picker]);
  useCallerLayoutEffect(() => {
    if (showSettings && catalogueOpen && realm) void picker.current(realm.contextId, realm.head);
  }, [showSettings, catalogueOpen, picker, realm]);
  const contextId = context.selected?.phase === 'ready' ? context.selected.id : undefined;
  const incomplete = context.edited && !contextId;
  const metadata = setupMetadataChanges(realm, { title, summary, ...policy, publicDescription });
  const settingsChanged = Object.keys(metadata).length > 0 || context.edited;
  const addressChanged = address !== (realm?.address ?? '');
  const changed = settingsChanged || addressChanged;
  const active = caller.current();
  const { readReady, commandReady } = caller.binding;
  const canReturn =
    loaded &&
    active &&
    !readOnly &&
    problem?.reason !== 'denied' &&
    (created || permitted.settings || permitted.address);
  const from = canReturn && realm && !needsRefresh && !pending ? settingsOrigin?.(realm) : undefined;
  const locked = busy || pending !== null || needsRefresh || !active || !commandReady;
  const settingsDisabled =
    locked ||
    !title.trim() ||
    incomplete ||
    (realm !== null && !settingsChanged) ||
    !validRealmPolicy(policy) ||
    [...publicDescription].length > 1024 ||
    (!!exposure && consent !== audienceDraft);
  const departure = useAuthoringDeparture(
    active && loaded && (changed || pending !== null),
    pending !== null,
    JSON.stringify([audienceDraft, address, selectionVersion, contextId, pending?.key, revision]),
  );
  useCallerLayoutEffect(() => {
    const unsubscribe = caller.subscribe(() => {
      if (caller.isRetired()) departure.release();
    });
    return () => {
      unsubscribe();
    };
  }, [caller, departure.release]);
  useCallerLayoutEffect(() => {
    if (!pending || busy || followUp || !caller.current()) return;
    const focus = document.activeElement;
    if (focus === document.body || focus?.matches(':disabled')) retryButton.current?.focus();
  }, [pending, busy, caller, followUp]);
  useCallerLayoutEffect(() => {
    if (created) resultHeading.current?.focus();
  }, [created]);
  useCallerLayoutEffect(() => {
    if (saved === 'catalogue' && caller.current()) catalogueLink.current?.focus();
  }, [saved, caller]);

  useVisibleRead(followUp, followUp && !busy && active && readReady ? 0 : null, () => {
    if (!followUp || !caller.current() || inFlight.current) return;
    setFollowUp(null);
    void refresh(followUp);
  });

  async function refresh(attempt?: SetupCommand) {
    if (inFlight.current || !readReady || !caller.current()) return;
    const ticket = caller.ticket();
    inFlight.current = true;
    setBusy(true);
    try {
      const current = await transport.read(realm?.id);
      if (!caller.owns(ticket)) return;
      if (current.kind === 'failure') {
        setProblem(current);
        if (current.reason === 'denied') {
          setCatalogueOpen(false);
          setPending(null);
          setLoaded(false);
        }
        return;
      }
      if (realm && current.realm?.id !== realm.id) {
        setProblem(unavailable);
        return;
      }
      setTitle(metadata.title ?? current.realm?.title ?? '');
      setSummary(metadata.summary ?? current.realm?.summary ?? '');
      if (metadata.visibility === undefined)
        setPolicy(current.realm ? realmPolicyOf(current.realm) : realmPresets.public);
      setIntroduction(metadata.publicDescription ?? current.realm?.publicDescription ?? '');
      setConsent(null);
      if (!addressChanged) setAddress(current.realm?.address ?? '');
      if (!picker.getSnapshot().edited) picker.reset(current.realm?.contextId ?? null);
      if (!current.permitted.settings && current.realm) setCatalogueOpen(false);
      setSnapshot(current);
      setLoaded(true);
      if (
        attempt &&
        (current.realm?.governanceReadOnly ||
          (attempt.step === 'address' ? !current.permitted.address : !current.permitted.settings))
      ) {
        setPending(null);
        setProblem({ kind: 'failure', reason: 'denied', status: 403 });
        setNeedsRefresh(true);
        return;
      }
      // The read establishes the next editable baseline, never a receipt for the prior write.
      if (!attempt) setProblem(null);
      setCompared(!!attempt);
      setNeedsRefresh(false);
    } catch {
      if (caller.owns(ticket)) setProblem(unavailable);
    } finally {
      inFlight.current = false;
      if (caller.owns(ticket)) setBusy(false);
    }
  }

  async function submit(draft: SetupDraftCommand | SetupCommand) {
    if (inFlight.current || !commandReady || !caller.current() || (needsRefresh && !pending)) return;
    const command = setupAttempt(pending, draft, crypto.randomUUID());
    if (!pending && command.step !== 'address') {
      if (picker.selectionVersion() !== selectionVersion) return;
      if (command.contextId === undefined) {
        if (picker.getSnapshot().edited) return;
      } else if (!picker.selection(command.contextId, selectionVersion)) return;
    }
    const ticket = caller.ticket();
    inFlight.current = true;
    setPending(command);
    setCompared(false);
    setBusy(true);
    setProblem(null);
    setSaved(null);
    try {
      const result = await transport.command(command);
      if (!caller.owns(ticket)) return;
      if (!retainSetupAttempt(result)) setPending(null);
      if (result.kind === 'failure') {
        setProblem(result);
        if (result.reason === 'denied') {
          setCatalogueOpen(false);
          setLoaded(false);
        }
        if (realm && command.step !== 'realm' && (result.reason === 'conflict' || retainSetupAttempt(result)))
          setFollowUp(command);
        setNeedsRefresh(!!realm && result.reason === 'conflict');
        return;
      }
      setSnapshot((current) => applySetupResult(current, result));
      if (command.step === 'address') setAddress(result.realm.address ?? '');
      else {
        setTitle(result.realm.title);
        setSummary(result.realm.summary);
        setPolicy(realmPolicyOf(result.realm));
        setIntroduction(result.realm.publicDescription);
        setConsent(null);
        picker.reset(result.realm.contextId);
      }
      if (command.step === 'realm') setCreated(true);
      else if (
        command.step === 'settings' &&
        result.realm.id === command.realmId &&
        isRealmContextId(command.contextId) &&
        result.realm.contextId === command.contextId
      )
        setSaved('catalogue');
      else setSaved(command.step);
    } catch {
      if (caller.owns(ticket)) {
        setProblem(unavailable);
        if (realm && command.step !== 'realm') setFollowUp(command);
      }
    } finally {
      inFlight.current = false;
      if (caller.owns(ticket)) setBusy(false);
    }
  }

  if (caller.isRetired()) return <p role="status">{m.realm_setup_unavailable()}</p>;
  return (
    <div className="max-w-2xl space-y-6 [overflow-wrap:anywhere]" aria-busy={busy}>
      {loaded && realm ? (
        <div className="space-y-2">
          {created && (
            <p role="status" className="text-sm font-medium">
              {m.realm_setup_created()}
            </p>
          )}
          <h2 ref={resultHeading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold">
            <Link
              className="inline-flex max-w-full items-start gap-2 underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current"
              to="/realms/$id"
              params={{ id: realm.id }}
              preload={false}
              title={m.realm_setup_home()}
            >
              <bdi className="min-w-0">{realm.title}</bdi>
              <ArrowRight aria-hidden className="mt-1.5 size-4 shrink-0 rtl:rotate-180" />
            </Link>
          </h2>
          {created && realm.summary && <p className="line-clamp-3 whitespace-pre-line">{realm.summary}</p>}
          <p className="text-sm text-muted-foreground">{realmPolicySummary(realm)}</p>
          {created && canReturn && (
            <p className="text-sm leading-6">
              {realm.joinPolicy === 'open' ? m.realm_setup_created_public() : m.realm_setup_created_protected()}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {created && canReturn && <RealmMembersLink realmId={realm.id} label={m.realm_members_add_member()} />}
            {canReturn && !needsRefresh && !pending && !context.edited && isRealmContextId(realm.contextId) ? (
              <Link
                ref={catalogueLink}
                className="ui-control inline-flex items-center text-primary underline underline-offset-4"
                to="/realms/$id"
                params={{ id: realm.id }}
                search={{ view: 'catalogue' }}
                preload={false}
              >
                {m.realm_view_catalogue()}
              </Link>
            ) : null}
            {canReturn ? (
              <Link
                className="ui-control inline-flex items-center text-primary underline underline-offset-4"
                to="/realms/$id/manage"
                params={{ id: realm.id }}
                search={{ section: 'settings', ...(from ? { from } : {}) }}
                preload={false}
              >
                {created ? m.realm_setup_entry() : m.realm_view_settings()}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
      {problem ? <p role="alert">{pending ? m.realm_setup_unconfirmed() : problemText(problem)}</p> : null}
      {saved ? <p role="status">{m.realm_setup_saved_hint()}</p> : null}
      {followUp || (busy && problem) ? <p role="status">{m.rw_realm_checking()}</p> : null}
      {compared && realm && loaded && (!context.edited || addressChanged || Object.keys(metadata).length > 0) && (
        <div role="status" className="space-y-2 border-s-2 ps-3 text-sm">
          <p className="font-semibold">{changed ? m.realm_appearance_current() : m.realm_appearance_matches()}</p>
          {showSettings && metadata.title !== undefined && (
            <p>
              {m.realm_setup_title()} · <bdi>{realm.title}</bdi>
            </p>
          )}
          {showSettings && metadata.summary !== undefined && (
            <p>
              {m.realm_setup_summary()} · <bdi>{realm.summary || '—'}</bdi>
            </p>
          )}
          {showSettings && metadata.publicDescription !== undefined && (
            <p>
              {m.realm_policy_description()} · <bdi>{realm.publicDescription || '—'}</bdi>
            </p>
          )}
          {showSettings && metadata.visibility !== undefined && <p>{realmPolicySummary(realm)}</p>}
          {permitted.address && addressChanged && (
            <p>
              {m.realm_setup_address()} · <bdi>{realm.address || '—'}</bdi>
            </p>
          )}
        </div>
      )}
      {pending && !busy && !followUp ? (
        <Button
          className="ui-control"
          type="button"
          ref={retryButton}
          onClick={() => void submit(pending)}
          disabled={!active || !commandReady}
        >
          {m.realm_setup_retry()}
        </Button>
      ) : null}
      {loaded && readOnly ? <p role="status">{m.realm_claim_orphaned()}</p> : null}
      {(!loaded || needsRefresh || readOnly) && !pending && !busy && !followUp ? (
        <Button
          className="ui-control"
          type="button"
          onClick={() => void refresh()}
          disabled={!active || !readReady || busy}
        >
          {m.realm_setup_refresh()}
        </Button>
      ) : null}
      {showSettings ? (
        <form
          className="space-y-3 sm:space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (settingsDisabled) return;
            const choice = contextId ? { contextId } : {};
            void submit(
              realm
                ? { step: 'settings', realmId: realm.id, head: realm.head, ...metadata, ...choice }
                : { step: 'realm', title, summary, ...policy, publicDescription, ...choice },
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor={`${controlsId}-title`}>{m.realm_setup_title()}</FieldLabel>
            <Input
              id={`${controlsId}-title`}
              value={title}
              onChange={(event) => setTitle(event.currentTarget.value)}
              required
              maxLength={1024}
              disabled={locked}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${controlsId}-summary`}>{m.realm_setup_summary()}</FieldLabel>
            <Textarea
              id={`${controlsId}-summary`}
              placeholder={m.realm_setup_summary_hint()}
              value={summary}
              onChange={(event) => setSummary(event.currentTarget.value)}
              maxLength={4096}
              disabled={locked}
            />
          </Field>
          <RealmPolicyFields
            policy={policy}
            change={(value) => {
              setConsent(null);
              setPolicy(value);
            }}
            publicDescription={publicDescription}
            describe={setIntroduction}
            disabled={locked}
          />
          {realm && !sameRealmPolicy(realm, policy) && (
            <p role="status" className="text-sm font-medium">
              {m.realm_policy_expire()}
            </p>
          )}
          <div className="min-w-0 space-y-2 border-y">
            <NativeDisclosure
              ref={catalogue}
              label={
                realm?.contextId
                  ? context.edited
                    ? m.realm_view_catalogue()
                    : m.setup_context_configured()
                  : m.setup_context_optional()
              }
              onToggle={(event) => {
                if (event.target === event.currentTarget) setCatalogueOpen(event.currentTarget.open);
              }}
            >
              <div className="space-y-4">
                <FieldDescription>{m.setup_context_hint()}</FieldDescription>
                {catalogueOpen ? (
                  <SetupContextPickerField savedId={realm?.contextId} picker={picker} disabled={locked} />
                ) : null}
              </div>
            </NativeDisclosure>
            {context.edited ? (
              <div className="flex flex-wrap items-start gap-2 pb-3">
                {incomplete ? (
                  <p role="status" className="text-sm">
                    {context.selected?.phase === 'loading' ? m.realm_setup_loading() : m.setup_context_incomplete()}
                  </p>
                ) : !catalogueOpen ? (
                  <div className="min-w-0 flex-1 basis-56 text-sm">
                    <p className="text-muted-foreground">{m.setup_context_selected()}</p>
                    {context.selected && (
                      <ContextIdentity
                        key={context.selected.id}
                        value={context.selected}
                        peers={realm?.contextId ? [realm.contextId] : []}
                      />
                    )}
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={locked}
                  onClick={(event) => {
                    picker.reset(realm?.contextId ?? null, selectionVersion);
                    if (event.detail === 0) catalogue.current?.querySelector('summary')?.focus();
                  }}
                >
                  {m.setup_context_discard()}
                </Button>
              </div>
            ) : null}
          </div>
          {!realm && (
            <div className="flex items-center gap-2 text-sm">
              <p>
                {policy.joinPolicy !== 'open'
                  ? m.realm_setup_protected_membership_hint()
                  : m.realm_setup_membership_hint()}
              </p>
              {caller.binding.subject && (
                <ManagementReferences>
                  <IdentifierDetail value={caller.binding.subject} label={m.lifecycle_account_id()} />
                </ManagementReferences>
              )}
            </div>
          )}
          {exposure && (
            <ConsentToExposure
              reason={exposure}
              disabled={locked}
              checked={consent === audienceDraft}
              onChange={(checked) => setConsent(checked ? audienceDraft : null)}
            />
          )}
          <Button className="ui-control scroll-mb-24" type="submit" disabled={settingsDisabled}>
            {realm ? m.realm_setup_save_settings() : m.realm_setup_create_realm()}
          </Button>
        </form>
      ) : null}
      {loaded && realm && !readOnly && permitted.address ? (
        <form
          className="space-y-4 border-t pt-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!locked) void submit({ step: 'address', realmId: realm.id, head: realm.head, address: address.trim() });
          }}
        >
          <Field>
            <FieldLabel htmlFor={`${controlsId}-address`}>{m.realm_setup_address()}</FieldLabel>
            <Input
              id={`${controlsId}-address`}
              value={address}
              onChange={(event) => setAddress(event.currentTarget.value)}
              required
              maxLength={64}
              disabled={locked}
            />
            <FieldDescription>{m.realm_setup_address_hint()}</FieldDescription>
          </Field>
          <Button
            className="ui-control"
            type="submit"
            disabled={locked || !address.trim() || address.trim() === realm.address}
          >
            {m.realm_setup_save_address()}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
