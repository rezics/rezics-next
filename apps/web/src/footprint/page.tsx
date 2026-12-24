import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { LauncherImport } from './launcher-import';
import { LockKeyhole, Plus } from 'lucide-react';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { FootprintSubjectPicker, type ProgressPickerSubject } from './subject-picker';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { sessionStateSnapshot } from '../session/browser-state';
import { PageHeading } from '../shell/page-heading';
import {
  afterFootprintWrite,
  footprintAddress,
  footprintDays,
  subjectRoles,
  type FootprintAddress,
  type SubjectRole,
} from './model';
import {
  changeFootprint,
  previewSteamTotal,
  type EntryInput,
  type FootprintCommand,
  type FootprintLoad,
  type ProviderInput,
} from './server';

type Loaded = Extract<FootprintLoad, { kind: 'ready' }>;
type Entry = Loaded['page']['entries'][number];
type Correction = { id: string; previousRevision: number; focus: boolean };
// Restarting the timeline replaces its route. Carry only the locator into that exact session and entry.
const restarts = new WeakMap<object, { key: string; correction?: Correction; heading?: string }>();
type Selection = Partial<Record<SubjectRole, ProgressPickerSubject>>;
const label = (role: SubjectRole) => {
  switch (role) {
    case 'targetId':
      return m.footprint_target();
    case 'deviceId':
      return m.footprint_device();
    case 'softwareId':
      return m.footprint_software();
    case 'platformId':
      return m.footprint_platform();
  }
};

function selected(values: Partial<Record<SubjectRole, string | undefined>>, titles: Record<string, string>): Selection {
  const result: Selection = {};
  for (const role of subjectRoles) {
    const id = values[role];
    if (id)
      result[role] = { id, title: titles[id] || m.footprint_unknown_subject(), types: [], typeLabel: '', cover: null };
  }
  return result;
}

function RolePickers({
  value,
  change,
  disabled,
}: {
  value: Selection;
  change: (value: Selection) => void;
  disabled: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {subjectRoles.map((role) => (
        <FootprintSubjectPicker
          key={role}
          label={label(role)}
          disabled={disabled}
          value={value[role] ? [value[role]] : []}
          onValueChange={(next) => {
            const chosen = next.at(-1);
            const updated = { ...value };
            if (chosen) updated[role] = chosen;
            else delete updated[role];
            change(updated);
          }}
        />
      ))}
    </div>
  );
}

function utc(value: FormDataEntryValue | null): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  return new Date(value).toISOString();
}

function local(instant: string | undefined): string {
  if (!instant) return '';
  const date = new Date(instant);
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 23);
}

function duration(seconds: string | number) {
  const value = BigInt(seconds);
  const format = new Intl.NumberFormat(getLocale());
  return m.footprint_duration({
    hours: format.format(value / 3600n),
    minutes: format.format((value % 3600n) / 60n),
    seconds: format.format(value % 60n),
  });
}

function timestamp(instant: string) {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(instant));
}

function RecordForm({
  current,
  initial,
  progressSessionId,
  busy,
  onSave,
  onClose,
}: {
  current: Entry | null;
  initial: Selection;
  progressSessionId?: string;
  busy: boolean;
  onSave: (command: FootprintCommand) => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [selection, setSelection] = useState(initial);
  const [kind, setKind] = useState(current?.startedAt || !current ? 'interval' : current.day ? 'day' : 'duration');
  const [invalid, setInvalid] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetId = selection.targetId?.id;
    if (!targetId) return setInvalid(true);
    const values = new FormData(event.currentTarget);
    const ownerSession = current ? current.progressSessionId : progressSessionId;
    const body: EntryInput = { targetId, ...(ownerSession ? { progressSessionId: ownerSession } : {}) };
    for (const role of ['deviceId', 'softwareId', 'platformId'] as const) {
      const id = selection[role]?.id;
      if (id) body[role] = id;
    }
    try {
      if (kind === 'interval') {
        const startedAt = utc(values.get('startedAt'));
        const endedAt = utc(values.get('endedAt'));
        if (!startedAt || !endedAt || startedAt >= endedAt) return setInvalid(true);
        body.startedAt = startedAt;
        body.endedAt = endedAt;
      }
      const day = values.get('day');
      if (kind === 'day' && typeof day === 'string' && day) body.day = day;
      const seconds = values.get('seconds');
      if (seconds) body.durationSeconds = Number(seconds);
      setInvalid(false);
      onSave(
        current
          ? { action: 'replace', id: current.id, body: { ...body, revision: current.revision } }
          : { action: 'create', body },
      );
    } catch {
      setInvalid(true);
    }
  }
  return (
    <form onSubmit={submit} className="min-w-0 space-y-4 border-b border-border pb-5">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold">
        {current ? m.footprint_edit() : m.footprint_add()}
      </h2>
      <RolePickers value={selection} change={setSelection} disabled={busy} />
      <label className="grid gap-1">
        {m.footprint_time_type()}
        <NativeSelect
          value={kind}
          className="w-full min-w-0"
          disabled={busy}
          onChange={(event) => setKind(event.target.value)}
        >
          <NativeSelectOption value="interval">{m.footprint_interval()}</NativeSelectOption>
          {current?.measurement !== 'process_elapsed' && (
            <>
              <NativeSelectOption value="day">{m.footprint_day()}</NativeSelectOption>
              <NativeSelectOption value="duration">{m.footprint_only_duration()}</NativeSelectOption>
            </>
          )}
        </NativeSelect>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {kind === 'interval' && (
          <>
            <label className="grid gap-1">
              {m.footprint_local_start()}
              <Input
                type="datetime-local"
                name="startedAt"
                step="0.001"
                required
                defaultValue={local(current?.startedAt)}
                disabled={busy}
              />
            </label>
            <label className="grid gap-1">
              {m.footprint_local_end()}
              <Input
                type="datetime-local"
                name="endedAt"
                step="0.001"
                required
                defaultValue={local(current?.endedAt)}
                disabled={busy}
              />
            </label>
          </>
        )}
        {kind === 'day' && (
          <label className="grid gap-1">
            {m.footprint_day()}
            <Input type="date" name="day" required defaultValue={current?.day} disabled={busy} />
          </label>
        )}
        <label className="grid gap-1">
          {m.footprint_seconds()}
          <Input
            type="number"
            name="seconds"
            min="0"
            max="2678400"
            step="1"
            required={kind === 'duration'}
            defaultValue={current?.durationSeconds}
            disabled={busy}
          />
        </label>
      </div>
      {invalid && <p role="alert">{m.footprint_invalid()}</p>}
      <div className="flex gap-2">
        <Button className="ui-control" type="submit" disabled={busy}>
          {m.footprint_save()}
        </Button>
        <Button className="ui-control" type="button" variant="outline" disabled={busy} onClick={onClose}>
          {m.footprint_cancel()}
        </Button>
      </div>
    </form>
  );
}

const providerLabels = { steam: 'Steam', xbox: 'Xbox', playstation: 'PlayStation', epic: 'Epic Games' };

function ProviderForm({
  targetId,
  busy,
  onSave,
}: {
  targetId: string;
  busy: boolean;
  onSave: (command: FootprintCommand) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const provider = data.get('provider') as ProviderInput['provider'];
    const observedAt = utc(data.get('observedAt')) ?? new Date().toISOString();
    onSave({
      action: 'put-provider',
      body: {
        targetId,
        provider,
        sourceAccount: String(data.get('sourceAccount')),
        externalTitle: String(data.get('externalTitle')),
        window: data.get('window') === 'recent_two_weeks' ? 'recent_two_weeks' : 'lifetime',
        observedAt,
        durationSeconds: Number(data.get('seconds')),
      },
    });
  }
  return (
    <details className="space-y-3">
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium">
        {m.footprint_add_provider()}
      </NativeDisclosureSummary>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          {m.footprint_platform()}
          <NativeSelect className="w-full min-w-0" name="provider" disabled={busy}>
            {Object.entries(providerLabels).map(([key, title]) => (
              <NativeSelectOption value={key} key={key}>
                {title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1">
          {m.footprint_window()}
          <NativeSelect className="w-full min-w-0" name="window" disabled={busy}>
            <NativeSelectOption value="lifetime">{m.footprint_lifetime()}</NativeSelectOption>
            <NativeSelectOption value="recent_two_weeks">{m.footprint_recent()}</NativeSelectOption>
          </NativeSelect>
        </label>
        <label className="grid gap-1">
          {m.footprint_account()}
          <Input name="sourceAccount" maxLength={128} required disabled={busy} />
        </label>
        <label className="grid gap-1">
          {m.footprint_external_title()}
          <Input name="externalTitle" maxLength={128} required disabled={busy} />
        </label>
        <label className="grid gap-1">
          {m.footprint_observed()}
          <Input type="datetime-local" name="observedAt" step="1" disabled={busy} />
        </label>
        <label className="grid gap-1">
          {m.footprint_seconds()}
          <Input type="number" name="seconds" min="0" max="31557600000" step="1" required disabled={busy} />
        </label>
        <Button type="submit" className="ui-control justify-self-start" disabled={busy}>
          {m.footprint_save()}
        </Button>
      </form>
    </details>
  );
}

function SteamLookup({
  viewer,
  csrfToken,
  targetId,
  disabled,
  onSave,
}: {
  viewer: string;
  csrfToken: string;
  targetId: string;
  disabled: boolean;
  onSave: (command: FootprintCommand) => void;
}) {
  const [value, setValue] = useState<ProviderInput | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFailed(false);
    setValue(null);
    setPending(true);
    try {
      const result = await previewSteamTotal({
        data: { viewer, csrfToken, targetId, steamId: String(form.get('steamId')), appId: String(form.get('appId')) },
      });
      setValue(result);
      setFailed(!result);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="space-y-3">
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium">
        {m.footprint_lookup_steam()}
      </NativeDisclosureSummary>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => void lookup(event)}
        onChange={() => setValue(null)}
      >
        <label className="grid gap-1">
          Steam ID
          <Input
            name="steamId"
            inputMode="numeric"
            pattern="[1-9][0-9]{16,19}"
            required
            disabled={pending || disabled}
          />
        </label>
        <label className="grid gap-1">
          Steam App ID
          <Input name="appId" inputMode="numeric" pattern="[1-9][0-9]{0,9}" required disabled={pending || disabled} />
        </label>
        <Button
          type="submit"
          variant="outline"
          className="ui-control justify-self-start"
          disabled={pending || disabled}
        >
          {m.footprint_lookup_steam()}
        </Button>
      </form>
      {failed && <p role="alert">{m.footprint_steam_unavailable()}</p>}
      {value && (
        <div className="flex items-center gap-3" role="status">
          <span>{duration(value.durationSeconds)}</span>
          <Button
            className="ui-control"
            type="button"
            disabled={disabled || pending}
            onClick={() => {
              onSave({ action: 'put-provider', body: value });
              setValue(null);
            }}
          >
            {m.footprint_save()}
          </Button>
        </div>
      )}
    </details>
  );
}

function DeleteRecord({ busy, onDelete }: { busy: boolean; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="contents">
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm"
        disabled={busy}
        aria-expanded={confirm}
        onClick={() => setConfirm(!confirm)}
      >
        {m.footprint_delete()}
      </Button>
      {confirm && (
        <div className="flex basis-full flex-wrap items-center gap-2 text-sm">
          <p role="status">{m.footprint_confirm()}</p>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setConfirm(false);
              trigger.current?.focus();
            }}
          >
            {m.footprint_cancel()}
          </Button>
          <Button
            className="ui-control"
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() => {
              setConfirm(false);
              onDelete();
            }}
          >
            {m.rw_personal_confirm()}
          </Button>
        </div>
      )}
    </div>
  );
}

function OccurrenceTime({ entry }: { entry: Entry }) {
  if (!entry.startedAt || !entry.endedAt) return null;
  const format = new Intl.DateTimeFormat(getLocale(), {
    timeStyle: 'short',
    timeZone: 'UTC',
    ...(entry.startedAt.slice(0, 10) !== entry.endedAt.slice(0, 10) ? { dateStyle: 'medium' } : {}),
  });
  return <span>{format.formatRange(new Date(entry.startedAt), new Date(entry.endedAt))} UTC</span>;
}

export function FootprintPage({
  address,
  data,
  navigate,
  reload,
}: {
  address: FootprintAddress;
  data: Loaded;
  navigate: (address: FootprintAddress) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const { titles } = data.page;
  const router = useRouter();
  const client = useQueryClient();
  const session = sessionStateSnapshot(client);
  const [correction, setCorrection] = useState<Correction | undefined>(() => {
    const restart = session && restarts.get(session);
    return restart?.correction && restart.key === router.history.location.state.__TSR_key
      ? { ...restart.correction }
      : undefined;
  });
  useLayoutEffect(() => {
    if (!session) return;
    const restart = restarts.get(session);
    restarts.delete(session);
    if (restart?.heading && restart.key === router.history.location.state.__TSR_key)
      document.getElementById(restart.heading)?.focus();
  }, [session, router]);
  const timeline = useRef<HTMLHeadingElement>(null);
  const correctedRow = useRef<HTMLLIElement>(null);
  const correctedEdit = useRef<HTMLButtonElement>(null);
  const messageId = useId();
  const [filters, setFilters] = useState(() => selected(address, titles));
  const [editing, setEditor] = useState<Entry | 'new' | null>(address.add && data.csrfToken ? 'new' : null);
  const editor =
    !editing || editing === 'new'
      ? editing
      : data.page.entries.some(
            (entry) =>
              entry.id === editing.id &&
              entry.progressSessionId === editing.progressSessionId &&
              subjectRoles.every((role) => entry[role] === editing[role]),
          )
        ? editing
        : null;
  useEffect(() => {
    if (editing && !editor) setEditor(null);
  }, [editing, editor]);
  const running = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => running.current?.abort(), []);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<'retryable' | 'rejected' | 'refresh' | null>(null);
  const corrected =
    !failure && correction
      ? data.page.entries.find((entry) => entry.id === correction.id && entry.revision > correction.previousRevision)
      : undefined;
  const [intent, setIntent] = useState<{ command: FootprintCommand; key: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const error = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pending || editor || !opener.current) return;
    const button = opener.current;
    opener.current = null;
    if (document.activeElement === document.body) (button.isConnected ? button : add.current)?.focus();
  }, [pending, editor]);
  useEffect(() => {
    if (failure) error.current?.focus();
  }, [failure]);
  const filtered =
    address.progressSessionId || address.fromDay || address.beforeDay || subjectRoles.some((role) => address[role]);
  const dates = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long', timeZone: 'UTC' });
  const recorded = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
  function closeEditor() {
    setEditor(null);
    if (address.add) void navigate({ ...address, add: undefined });
    setFailure(null);
    setIntent(null);
  }
  const busy = pending || failure === 'retryable';
  const browsingDisabled = busy || !!editor;
  const csrfToken = data.csrfToken;
  function locateCorrection() {
    const target = correctedEdit.current ?? correctedRow.current ?? timeline.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: correctedRow.current ? 'center' : 'start' });
  }
  useEffect(() => {
    if (!correction?.focus || pending || failure || editor) return;
    setCorrection({ ...correction, focus: false });
    if (document.activeElement === document.body || document.activeElement?.id === 'main-content') locateCorrection();
  }, [correction, pending, failure, editor]);

  async function apply(command: FootprintCommand, key: string = crypto.randomUUID()) {
    if (!csrfToken || running.current) return;
    const request = new AbortController();
    running.current = request;
    setPending(true);
    setCorrection(undefined);
    setIntent({ command, key });
    setFailure(null);
    const locator =
      command.action === 'replace'
        ? { id: command.id, previousRevision: command.body.revision, focus: true }
        : undefined;
    const interrupt = () => {
      if (locator) locator.focus = false;
    };
    if (locator) {
      document.addEventListener('pointerdown', interrupt, true);
      document.addEventListener('keydown', interrupt, true);
      document.addEventListener('wheel', interrupt, true);
    }
    let saved = false;
    try {
      const result = await changeFootprint({
        data: { viewer: data.viewer, csrfToken, mutation: command, key },
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (result.saved) {
        saved = true;
        if (locator) opener.current = null;
        setEditor(null);
        setIntent(null);
        const provider = command.action === 'put-provider' || command.action === 'remove-provider';
        if (address.add || (provider ? address.providerCursor : address.cursor)) {
          const next = afterFootprintWrite(address, provider);
          let stop: (() => void) | undefined;
          const heading =
            command.action === 'retire'
              ? 'footprint-timeline'
              : command.action === 'remove-provider'
                ? 'footprint-providers'
                : undefined;
          if ((locator || heading) && session) {
            stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
              stop?.();
              const destination = toLocation.state.__TSR_key;
              if (
                destination &&
                !request.signal.aborted &&
                sessionStateSnapshot(client) === session &&
                fromLocation?.pathname === toLocation.pathname &&
                JSON.stringify(footprintAddress(toLocation.search)) === JSON.stringify(footprintAddress(next))
              )
                restarts.set(session, {
                  key: destination,
                  ...(locator ? { correction: locator } : {}),
                  ...(heading ? { heading } : {}),
                });
            });
          }
          try {
            await navigate(next);
          } finally {
            stop?.();
          }
        } else {
          await reload();
          if (locator && !request.signal.aborted && sessionStateSnapshot(client) === session) setCorrection(locator);
        }
        if (request.signal.aborted) return;
        if (command.action === 'retire' || command.action === 'remove-provider')
          document.getElementById(provider ? 'footprint-providers' : 'footprint-timeline')?.focus();
      } else {
        setFailure(result.retryable ? 'retryable' : 'rejected');
      }
    } catch {
      if (!request.signal.aborted) {
        // A failed read can be retried without submitting the confirmed edit again.
        if (saved && locator && sessionStateSnapshot(client) === session) setCorrection(locator);
        setFailure(saved ? 'refresh' : 'retryable');
      }
    } finally {
      document.removeEventListener('pointerdown', interrupt, true);
      document.removeEventListener('keydown', interrupt, true);
      document.removeEventListener('wheel', interrupt, true);
      running.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fromDay = form.get('fromDay');
    const beforeDay = form.get('beforeDay');
    void navigate({
      ...address,
      cursor: undefined,
      providerCursor: undefined,
      add: undefined,
      targetId: filters.targetId?.id,
      deviceId: filters.deviceId?.id,
      softwareId: filters.softwareId?.id,
      platformId: filters.platformId?.id,
      fromDay: typeof fromDay === 'string' && fromDay ? fromDay : undefined,
      beforeDay: typeof beforeDay === 'string' && beforeDay ? beforeDay : undefined,
    });
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-3 pb-8 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <PageHeading>{m.footprint_title()}</PageHeading>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <LockKeyhole className="size-3.5" aria-hidden="true" />
            {m.rw_personal_private()}
          </p>
        </div>
        {csrfToken && !editor && (
          <Button
            ref={add}
            type="button"
            className="ui-control"
            disabled={busy}
            onClick={(event) => {
              opener.current = event.currentTarget;
              setCorrection(undefined);
              setEditor('new');
            }}
          >
            <Plus aria-hidden="true" className="size-4" />
            {m.footprint_add()}
          </Button>
        )}
      </div>
      {editor && (
        <RecordForm
          key={editor === 'new' ? 'new' : editor.id}
          current={editor === 'new' ? null : editor}
          initial={selected(editor === 'new' ? address : editor, titles)}
          busy={busy}
          {...(address.progressSessionId ? { progressSessionId: address.progressSessionId } : {})}
          onSave={(command) => void apply(command)}
          onClose={closeEditor}
        />
      )}
      {failure && (
        <div ref={error} tabIndex={-1} role="alert" className="flex scroll-mt-24 flex-wrap items-center gap-2">
          <span>
            {failure === 'refresh'
              ? m.footprint_unavailable()
              : failure === 'retryable'
                ? m.footprint_failed_retryable()
                : m.footprint_failed()}
          </span>
          {failure === 'refresh' && (
            <Button
              className="ui-control"
              type="button"
              onClick={() =>
                void reload().then(
                  () => setFailure(null),
                  () => setFailure('refresh'),
                )
              }
            >
              {m.footprint_retry()}
            </Button>
          )}
          {failure === 'retryable' && intent && (
            <Button className="ui-control" type="button" onClick={() => void apply(intent.command, intent.key)}>
              {m.footprint_retry()}
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
        {filtered && (
          <div className="flex basis-full flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {subjectRoles.map((role) => {
              const id = address[role];
              return (
                id && (
                  <span key={role}>
                    {label(role)} · {titles[id] || m.footprint_unknown_subject()}
                  </span>
                )
              );
            })}
            {address.targetId && (
              <a
                className="ui-control inline-flex items-center underline underline-offset-4"
                href="#footprint-providers"
              >
                {m.footprint_provider_totals()}
              </a>
            )}
            {address.progressSessionId &&
              (data.page.entries.some((entry) => entry.progressSessionId === address.progressSessionId) ? (
                <Link
                  className="underline underline-offset-4"
                  to="/library/progress/$id"
                  params={{ id: address.progressSessionId }}
                >
                  {m.library_progress_open()}
                </Link>
              ) : (
                <span>{m.library_progress_heading()}</span>
              ))}
            {address.fromDay && (
              <span>
                {m.footprint_from()} · {address.fromDay}
              </span>
            )}
            {address.beforeDay && (
              <span>
                {m.footprint_before()} · {address.beforeDay}
              </span>
            )}
            <Button
              variant="link"
              className="ui-control px-0"
              disabled={browsingDisabled}
              onClick={() => void navigate({})}
            >
              {m.rw_personal_clear()}
            </Button>
          </div>
        )}
        <details className="min-w-0 space-y-3 open:basis-full">
          <NativeDisclosureSummary className="ui-control cursor-pointer content-center rounded-sm text-sm font-medium">
            {m.footprint_filters()}
          </NativeDisclosureSummary>
          <form className="space-y-4" onSubmit={search}>
            <RolePickers value={filters} change={setFilters} disabled={browsingDisabled} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                {m.footprint_from()}
                <Input type="date" name="fromDay" defaultValue={address.fromDay} disabled={browsingDisabled} />
              </label>
              <label className="grid gap-1">
                {m.footprint_before()}
                <Input type="date" name="beforeDay" defaultValue={address.beforeDay} disabled={browsingDisabled} />
              </label>
            </div>
            <Button className="ui-control" type="submit" variant="outline" disabled={browsingDisabled}>
              {m.footprint_filter()}
            </Button>
          </form>
        </details>
        {data.totals?.length !== 0 && (
          <section className="min-w-0 has-[details[open]]:basis-full" aria-labelledby="footprint-totals">
            <details open={data.totals === null}>
              <NativeDisclosureSummary
                id="footprint-totals"
                className="ui-control cursor-pointer content-center text-sm font-medium"
              >
                {address.fromDay && address.beforeDay ? m.footprint_selected_time() : m.footprint_all_time()}
              </NativeDisclosureSummary>
              {data.totals === null ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {m.footprint_totals_unavailable()}
                </p>
              ) : (
                <ul className="flex flex-wrap gap-x-10 gap-y-3">
                  {data.totals.map((total) => (
                    <li key={total.measurement} className="min-w-0 space-y-1">
                      <div className="text-sm text-muted-foreground">
                        {total.measurement === 'reported' ? m.footprint_reported() : m.footprint_process()}
                      </div>
                      <strong className="text-xl font-semibold leading-tight tabular-nums">
                        {total.measuredEntries === '0' ? m.footprint_unknown_duration() : duration(total.seconds)}
                      </strong>
                      {total.entries !== total.measuredEntries && (
                        <p className="text-sm text-muted-foreground">
                          {m.footprint_measured({ measured: total.measuredEntries, count: total.entries })}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </details>{' '}
          </section>
        )}
      </div>
      <section className="space-y-2 border-t pt-4" aria-labelledby="footprint-timeline">
        <h2
          ref={timeline}
          tabIndex={-1}
          id="footprint-timeline"
          aria-describedby={correction && !failure && !corrected ? messageId : undefined}
          className="scroll-mt-24 text-xl font-semibold"
        >
          {m.footprint_timeline()}
        </h2>
        {correction && !failure && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 text-sm">
            <span id={messageId}>{corrected ? m.rwfootlocate_saved() : m.rwfootlocate_missing()}</span>
            {corrected && (
              <Button type="button" variant="link" className="ui-control px-0" onClick={locateCorrection}>
                {m.rwfootlocate_show()}
              </Button>
            )}
          </div>
        )}
        {data.page.entries.length === 0 && (
          <p role="status" className="py-4 text-sm text-muted-foreground">
            {m.footprint_empty()}
          </p>
        )}
        {footprintDays(data.page.entries).map(({ day, entries }) => (
          <div
            key={day ?? 'undated'}
            className="grid items-start gap-x-5 pt-3 [&+div]:border-t md:grid-cols-[10rem_minmax(0,1fr)]"
          >
            <h3 className="text-sm font-semibold md:pt-3">
              {day ? <time dateTime={day}>{dates.format(new Date(day))}</time> : m.footprint_undated()}
            </h3>
            <ul className="min-w-0 divide-y">
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  ref={entry === corrected ? correctedRow : undefined}
                  tabIndex={entry === corrected ? -1 : undefined}
                  aria-describedby={entry === corrected && !entry.targetId ? messageId : undefined}
                  className={
                    'grid min-w-0 gap-x-4 gap-y-1 py-3 grid-cols-[minmax(0,1fr)_fit-content(44%)]' +
                    (entry === corrected ? ' bg-muted/50' : '')
                  }
                >
                  <div className="contents sm:row-span-2 sm:block sm:min-w-0 sm:space-y-1">
                    <h4 className="font-semibold">
                      {entry.targetId ? (
                        <Link
                          to="/subjects/$id"
                          params={{ id: entry.targetId }}
                          className="rounded-sm font-semibold underline-offset-4 hover:underline focus-visible:underline"
                        >
                          {titles[entry.targetId] || m.footprint_unknown_subject()}
                        </Link>
                      ) : (
                        <strong className="text-muted-foreground">{m.footprint_unknown_subject()}</strong>
                      )}
                    </h4>
                    <p className="col-span-full flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                      <OccurrenceTime entry={entry} />
                      {entry.measurement === 'process_elapsed' ? m.footprint_process() : m.footprint_reported()}
                    </p>
                    {(!entry.startedAt || !entry.targetId) && (
                      <p className="col-span-full text-sm text-muted-foreground">
                        <time dateTime={entry.recordedAt}>
                          {m.footprint_recorded_at({ time: recorded.format(new Date(entry.recordedAt)) + ' UTC' })}
                        </time>
                      </p>
                    )}
                    <div className="col-span-full flex flex-wrap gap-x-3 gap-y-1 text-sm empty:hidden">
                      {entry.progressSessionId && !address.progressSessionId && (
                        <Link
                          to="/library/progress/$id"
                          params={{ id: entry.progressSessionId }}
                          className="underline underline-offset-4"
                        >
                          {m.library_progress_open()}
                        </Link>
                      )}
                      {subjectRoles.slice(1).map((role) => {
                        const id = entry[role];
                        return (
                          id &&
                          address[role] !== id && (
                            <Link
                              key={role}
                              to="/my/footprints"
                              disabled={browsingDisabled}
                              search={{
                                ...address,
                                [role]: id,
                                cursor: undefined,
                                providerCursor: undefined,
                                add: undefined,
                              }}
                              className="underline underline-offset-4"
                            >
                              {label(role)} · {titles[id] || m.footprint_unknown_subject()}
                            </Link>
                          )
                        );
                      })}
                    </div>
                  </div>
                  <p className="col-start-2 row-start-1 text-end font-medium tabular-nums">
                    {entry.durationSeconds === undefined
                      ? m.footprint_unknown_duration()
                      : duration(entry.durationSeconds)}
                  </p>
                  {csrfToken && (
                    <div className="flex min-w-0 flex-wrap items-start col-span-full gap-1 sm:col-span-1 sm:col-start-2 sm:justify-end">
                      {entry.targetId && (
                        <Button
                          ref={entry === corrected ? correctedEdit : undefined}
                          aria-describedby={entry === corrected ? messageId : undefined}
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="ui-control-sm"
                          disabled={browsingDisabled}
                          onClick={(event) => {
                            opener.current = event.currentTarget;
                            setCorrection(undefined);
                            setEditor(entry);
                          }}
                        >
                          {m.footprint_edit()}
                        </Button>
                      )}
                      <DeleteRecord
                        key={entry.revision}
                        busy={browsingDisabled}
                        onDelete={() => void apply({ action: 'retire', id: entry.id, revision: entry.revision })}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 empty:hidden">
          {address.cursor && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={browsingDisabled}
              onClick={() => void navigate({ ...address, cursor: undefined, add: undefined })}
            >
              {m.footprint_first()}
            </Button>
          )}
          {data.page.next && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={browsingDisabled}
              onClick={() => void navigate({ ...address, cursor: data.page.next ?? undefined, add: undefined })}
            >
              {m.footprint_next()}
            </Button>
          )}
        </div>
      </section>
      {address.targetId && (
        <section className="space-y-3" aria-labelledby="footprint-providers">
          <h2 tabIndex={-1} id="footprint-providers" className="scroll-mt-24 text-xl font-semibold">
            {m.footprint_provider_totals()}
          </h2>
          {!data.providers ? (
            <p role="status">{m.footprint_totals_unavailable()}</p>
          ) : !data.providers.observations.length ? (
            <p className="text-sm text-muted-foreground">{m.footprint_empty()}</p>
          ) : (
            <ul className="divide-y">
              {data.providers.observations.map((item) => (
                <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={item.id}>
                  <div className="min-w-0">
                    <strong>
                      {providerLabels[item.provider]} · {duration(item.durationSeconds)}
                    </strong>
                    <p className="text-sm text-muted-foreground">
                      {item.sourceAccount} · {item.externalTitle} ·{' '}
                      {item.window === 'lifetime' ? m.footprint_lifetime() : m.footprint_recent()} ·{' '}
                      {timestamp(item.observedAt)}
                    </p>
                  </div>
                  {csrfToken && (
                    <DeleteRecord
                      busy={browsingDisabled}
                      onDelete={() => void apply({ action: 'remove-provider', id: item.id })}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {address.providerCursor && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={browsingDisabled}
              onClick={() => void navigate({ ...address, providerCursor: undefined, add: undefined })}
            >
              {m.footprint_first()}
            </Button>
          )}
          {data.providers?.next && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={browsingDisabled}
              onClick={() =>
                void navigate({ ...address, providerCursor: data.providers?.next ?? undefined, add: undefined })
              }
            >
              {m.footprint_next()}
            </Button>
          )}
          {csrfToken && data.providers?.steamLookup && (
            <SteamLookup
              viewer={data.viewer}
              csrfToken={csrfToken}
              targetId={address.targetId}
              disabled={browsingDisabled}
              onSave={(command) => void apply(command)}
            />
          )}
          {csrfToken && (
            <ProviderForm
              targetId={address.targetId}
              busy={browsingDisabled}
              onSave={(command) => void apply(command)}
            />
          )}
        </section>
      )}
      {csrfToken && !address.add && (
        <LauncherImport viewer={data.viewer} csrfToken={csrfToken} disabled={browsingDisabled} reload={reload} />
      )}
    </div>
  );
}
