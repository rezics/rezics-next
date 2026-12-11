import { Link } from '@tanstack/react-router';
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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
import { SetupContextPickerField } from './setup-context-picker-field';
import {
  createSetupContextPicker,
  unavailableContextChoiceSource,
  type ContextChoiceSource,
} from './setup-context-picker';
import {
  applySetupResult,
  setupAttempt,
  retainSetupAttempt,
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

type RealmSetupFormProps = { initial: SetupSnapshot | SetupFailure; transport: SetupTransport };

export function RealmSetupForm({ initial, transport }: RealmSetupFormProps) {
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
      <RealmSetupFormVisit initial={initial} transport={transport} caller={caller} />
    </AuthoringDepartureProvider>
  );
}

function RealmSetupFormVisit({
  initial,
  transport,
  caller,
}: RealmSetupFormProps & { caller: RealmSetupCallerLifetime }) {
  const revision = useSyncExternalStore(caller.subscribe, caller.snapshot, caller.snapshot);
  useCallerLayoutEffect(() => caller.connect(), [caller]);
  const controlsId = useId();
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [snapshot, setSnapshot] = useState(initial.kind === 'ready' ? initial : emptySetup);
  const [loaded, setLoaded] = useState(initial.kind === 'ready');
  const [problem, setProblem] = useState<SetupFailure | null>(initial.kind === 'failure' ? initial : null);
  const [busy, setBusy] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [pending, setPending] = useState<SetupCommand | null>(null);
  const [created, setCreated] = useState(false);
  const [saved, setSaved] = useState(false);
  const inFlight = useRef(false);
  const { realm, permitted } = snapshot;
  const [title, setTitle] = useState(realm?.title ?? '');
  const [summary, setSummary] = useState(realm?.summary ?? '');
  const [address, setAddress] = useState(realm?.address ?? '');
  const [visibility, setVisibility] = useState<'public' | 'protected'>(realm?.visibility ?? 'public');
  const source = useMemo(
    () => transport.contexts ?? unavailableContextChoiceSource((id) => transport.choice('context', id)),
    [transport],
  );
  const picker = useMemo(() => createSetupContextPicker(source, realm?.contextId), [source]);
  const context = useSyncExternalStore(picker.subscribe, picker.getSnapshot, picker.getSnapshot);
  const selectionVersion = picker.selectionVersion();
  useCallerLayoutEffect(() => picker.connect(), [picker]);
  useCallerLayoutEffect(() => {
    void picker.current(realm?.contextId ?? null, realm?.head);
  }, [picker, realm?.contextId, realm?.head]);
  const contextId =
    context.selected === null ? realm?.contextId : context.selected.phase === 'ready' ? context.selected.id : undefined;
  const changed =
    title !== (realm?.title ?? '') ||
    summary !== (realm?.summary ?? '') ||
    address !== (realm?.address ?? '') ||
    visibility !== (realm?.visibility ?? 'public') ||
    context.reference !== (realm?.contextId ?? '') ||
    (context.selected !== null && context.selected.id !== realm?.contextId);
  const active = caller.current();
  const readReady = caller.binding.readReady ?? caller.binding.ready;
  const commandReady = caller.binding.commandReady ?? caller.binding.ready;
  const locked = busy || pending !== null || needsRefresh || !active || !commandReady;
  const departure = useAuthoringDeparture(
    active && loaded && (changed || pending !== null),
    pending !== null,
    JSON.stringify([title, summary, address, visibility, context.reference, contextId, pending?.key, revision]),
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
    if (created) resultHeading.current?.focus();
  }, [created]);

  function adoptDraft(current: SetupSnapshot) {
    setTitle(current.realm?.title ?? '');
    setSummary(current.realm?.summary ?? '');
    setAddress(current.realm?.address ?? '');
    setVisibility(current.realm?.visibility ?? 'public');
    picker.reference(current.realm?.contextId ?? '');
  }

  async function refresh() {
    if (inFlight.current || !readReady || !caller.current()) return;
    const ticket = caller.ticket();
    inFlight.current = true;
    setBusy(true);
    try {
      const current = await transport.read(realm?.id);
      if (!caller.owns(ticket)) return;
      if (current.kind === 'failure') {
        setProblem(current);
        if (current.reason === 'denied') setLoaded(false);
        return;
      }
      if (!loaded) adoptDraft(current);
      setSnapshot(current);
      setLoaded(true);
      setProblem(null);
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
    if (
      !pending &&
      command.step !== 'address' &&
      command.contextId !== realm?.contextId &&
      !picker.selection(command.contextId, selectionVersion)
    )
      return;
    const ticket = caller.ticket();
    inFlight.current = true;
    setPending(command);
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await transport.command(command);
      if (!caller.owns(ticket)) return;
      if (!retainSetupAttempt(result)) setPending(null);
      if (result.kind === 'failure') {
        setProblem(result);
        setNeedsRefresh(result.reason === 'conflict' || result.reason === 'denied');
        return;
      }
      setSnapshot((current) => applySetupResult(current, result));
      if (command.step === 'address') setAddress(result.realm.address ?? '');
      else {
        setTitle(result.realm.title);
        setSummary(result.realm.summary);
        setVisibility(result.realm.visibility);
        picker.reference(result.realm.contextId);
      }
      if (command.step === 'realm') setCreated(true);
      else setSaved(true);
    } catch {
      if (caller.owns(ticket)) setProblem(unavailable);
    } finally {
      inFlight.current = false;
      if (caller.owns(ticket)) setBusy(false);
    }
  }

  if (caller.isRetired()) return <p role="status">{m.realm_setup_unavailable()}</p>;
  return (
    <div className="max-w-2xl space-y-6 [overflow-wrap:anywhere]" aria-busy={busy}>
      {problem ? <p role="alert">{problemText(problem)}</p> : null}
      {saved ? <p role="status">{m.realm_setup_saved_hint()}</p> : null}
      {pending && !busy ? (
        <Button type="button" onClick={() => void submit(pending)} disabled={!active || !commandReady}>
          {m.realm_setup_retry()}
        </Button>
      ) : null}
      {(!loaded || needsRefresh) && !pending ? (
        <Button type="button" onClick={() => void refresh()} disabled={!active || !readReady || busy}>
          {m.realm_setup_refresh()}
        </Button>
      ) : null}
      {created && realm ? (
        <h2 ref={resultHeading} tabIndex={-1}>
          {realm.title}
        </h2>
      ) : null}
      {realm ? (
        <div className="flex flex-wrap gap-4">
          <Link className="text-primary underline underline-offset-4" to="/realms/$id" params={{ id: realm.id }}>
            {m.realm_setup_home()}
          </Link>
          {created ? (
            <Link className="text-primary underline underline-offset-4" to="/realms/new" search={{ realmId: realm.id }}>
              {m.realm_setup_entry()}
            </Link>
          ) : null}
        </div>
      ) : null}
      {loaded && !created && (!realm || permitted.settings) ? (
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!contextId || locked) return;
            const settings = { title, summary, visibility, contextId };
            void submit(
              realm
                ? { step: 'settings', realmId: realm.id, head: realm.head, ...settings }
                : { step: 'realm', ...settings },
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
              value={summary}
              onChange={(event) => setSummary(event.currentTarget.value)}
              maxLength={4096}
              disabled={locked}
            />
          </Field>
          <fieldset className="space-y-2" disabled={locked}>
            <legend className="mb-2 font-medium">{m.realm_setup_visibility()}</legend>
            {(['public', 'protected'] as const).map((value) => (
              <label key={value} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`${controlsId}-visibility`}
                  checked={visibility === value}
                  onChange={() => setVisibility(value)}
                />
                {value === 'public' ? m.realm_setup_public() : m.realm_setup_protected()}
              </label>
            ))}
          </fieldset>
          <SetupContextPickerField picker={picker} disabled={locked} />
          <Button type="submit" disabled={locked || !contextId}>
            {realm ? m.realm_setup_save_settings() : m.realm_setup_create_realm()}
          </Button>
        </form>
      ) : null}
      {loaded && realm && permitted.address ? (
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
          <Button type="submit" disabled={locked || !address.trim() || address.trim() === realm.address}>
            {m.realm_setup_save_address()}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
