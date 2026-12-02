import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { LauncherImport } from './launcher-import';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Link } from '@tanstack/react-router';
import { FootprintSubjectPicker, type ProgressPickerSubject } from './subject-picker';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { subjectRoles, type FootprintAddress, type SubjectRole } from './model';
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
    <form onSubmit={submit} className="space-y-4">
      <h2 className="text-xl font-semibold">{current ? m.footprint_edit() : m.footprint_add()}</h2>
      <RolePickers value={selection} change={setSelection} disabled={busy} />
      <label className="grid gap-1">
        {m.footprint_time_type()}
        <select
          value={kind}
          className="rounded-md border bg-background px-2 py-1"
          disabled={busy}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="interval">{m.footprint_interval()}</option>
          {current?.measurement !== 'process_elapsed' && (
            <>
              <option value="day">{m.footprint_day()}</option>
              <option value="duration">{m.footprint_only_duration()}</option>
            </>
          )}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {kind === 'interval' && (
          <>
            <label className="grid gap-1">
              {m.footprint_local_start()}
              <Input
                type="datetime-local"
                name="startedAt"
                step="1"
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
                step="1"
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
        <Button type="submit" disabled={busy}>
          {m.footprint_save()}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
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
      <NativeDisclosureSummary className="cursor-pointer font-medium">
        {m.footprint_add_provider()}
      </NativeDisclosureSummary>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          {m.footprint_platform()}
          <select className="rounded-md border bg-background px-2" name="provider" disabled={busy}>
            {Object.entries(providerLabels).map(([key, title]) => (
              <option value={key} key={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          {m.footprint_window()}
          <select className="rounded-md border bg-background px-2" name="window" disabled={busy}>
            <option value="lifetime">{m.footprint_lifetime()}</option>
            <option value="recent_two_weeks">{m.footprint_recent()}</option>
          </select>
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
        <Button type="submit" className="justify-self-start" disabled={busy}>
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
      <NativeDisclosureSummary className="cursor-pointer font-medium">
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
        <Button type="submit" variant="outline" className="justify-self-start" disabled={pending || disabled}>
          {m.footprint_lookup_steam()}
        </Button>
      </form>
      {failed && <p role="alert">{m.footprint_steam_unavailable()}</p>}
      {value && (
        <div className="flex items-center gap-3" role="status">
          <span>{duration(value.durationSeconds)}</span>
          <Button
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
  const [filters, setFilters] = useState(() => selected(address, titles));
  const [editor, setEditor] = useState<Entry | 'new' | null>(address.add ? 'new' : null);
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<'retryable' | 'rejected' | null>(null);
  const [intent, setIntent] = useState<{ command: FootprintCommand; key: string } | null>(null);
  const [confirm, setConfirm] = useState<FootprintCommand | null>(null);
  const busy = pending || failure === 'retryable';
  const csrfToken = data.csrfToken;
  async function apply(command: FootprintCommand, key: string = crypto.randomUUID()) {
    if (!csrfToken || running.current) return;
    running.current = true;
    setPending(true);
    setIntent({ command, key });
    setFailure(null);
    try {
      const result = await changeFootprint({ data: { viewer: data.viewer, csrfToken, mutation: command, key } });
      if (result.saved) {
        setEditor(null);
        setConfirm(null);
        setIntent(null);
        if (address.add || address.cursor || address.providerCursor)
          await navigate({ ...address, add: undefined, cursor: undefined, providerCursor: undefined });
        else await reload();
      } else {
        setFailure(result.retryable ? 'retryable' : 'rejected');
      }
    } catch {
      setFailure('retryable');
    } finally {
      running.current = false;
      setPending(false);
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
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-5 pb-8 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <PageHeading>{m.footprint_title()}</PageHeading>
        {csrfToken && !editor && (
          <Button type="button" disabled={busy} onClick={() => setEditor('new')}>
            {m.footprint_add()}
          </Button>
        )}
      </div>
      {editor && (
        <section className="rounded-lg border p-4">
          <RecordForm
            key={editor === 'new' ? 'new' : editor.id}
            current={editor === 'new' ? null : editor}
            initial={selected(editor === 'new' ? address : editor, titles)}
            busy={busy}
            {...(address.progressSessionId ? { progressSessionId: address.progressSessionId } : {})}
            onSave={(command) => void apply(command)}
            onClose={() => setEditor(null)}
          />
        </section>
      )}
      {failure && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <span>{failure === 'retryable' ? m.footprint_failed_retryable() : m.footprint_failed()}</span>
          {failure === 'retryable' && intent && (
            <Button type="button" onClick={() => void apply(intent.command, intent.key)}>
              {m.footprint_retry()}
            </Button>
          )}
        </div>
      )}
      {confirm && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <span>{m.footprint_confirm()}</span>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void apply(confirm)}>
            {m.footprint_delete()}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(null)}>
            {m.footprint_cancel()}
          </Button>
        </div>
      )}
      <details className="space-y-3 border-b border-border pb-2">
        <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center rounded-sm text-sm font-medium">
          {m.footprint_filters()}
          {subjectRoles.flatMap((role) => {
            const id = address[role];
            return id
              ? [
                  <span key={role} className="ml-2 text-sm font-normal text-muted-foreground">
                    {label(role)} · {titles[id] || m.footprint_unknown_subject()}
                  </span>,
                ]
              : [];
          })}
        </NativeDisclosureSummary>
        <form className="space-y-4" onSubmit={search}>
          <RolePickers value={filters} change={setFilters} disabled={busy} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              {m.footprint_from()}
              <Input type="date" name="fromDay" defaultValue={address.fromDay} disabled={busy} />
            </label>
            <label className="grid gap-1">
              {m.footprint_before()}
              <Input type="date" name="beforeDay" defaultValue={address.beforeDay} disabled={busy} />
            </label>
          </div>
          <Button type="submit" variant="outline" disabled={busy}>
            {m.footprint_filter()}
          </Button>
        </form>
      </details>
      <section className="space-y-2" aria-labelledby="footprint-totals">
        <h2 id="footprint-totals" className="text-xl font-semibold">
          {address.fromDay && address.beforeDay ? m.footprint_selected_time() : m.footprint_all_time()}
        </h2>
        {data.totals === null ? (
          <p>{m.footprint_unavailable()}</p>
        ) : data.totals.length === 0 ? (
          <p>{m.footprint_empty()}</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
            {data.totals.map((total) => (
              <li
                key={total.measurement}
                className="min-w-0 space-y-1 border-s-2 border-primary/45 bg-muted/40 px-3 py-2"
              >
                <div className="text-sm text-muted-foreground">
                  {total.measurement === 'reported' ? m.footprint_reported() : m.footprint_process()}
                </div>
                <strong className="text-lg leading-tight tabular-nums">
                  {total.measuredEntries === '0' ? m.footprint_unknown_duration() : duration(total.seconds)}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2" aria-labelledby="footprint-timeline">
        <h2 id="footprint-timeline" className="text-xl font-semibold">
          {m.footprint_timeline()}
        </h2>
        {data.page.entries.length === 0 && <p>{m.footprint_empty()}</p>}
        <ul className="divide-y">
          {data.page.entries.map((entry) => (
            <li key={entry.id} className="grid min-w-0 gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                {entry.targetId ? (
                  <Link
                    to="/subjects/$id"
                    params={{ id: entry.targetId }}
                    className="rounded-sm text-base font-semibold underline decoration-border underline-offset-4 hover:decoration-current"
                  >
                    {titles[entry.targetId] || m.footprint_unknown_subject()}
                  </Link>
                ) : (
                  <strong>{m.footprint_unknown_subject()}</strong>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {entry.startedAt && entry.endedAt
                  ? `${timestamp(entry.startedAt)} – ${timestamp(entry.endedAt)}`
                  : entry.day || m.footprint_undated()}
                {' · '}
                {entry.durationSeconds === undefined ? m.footprint_unknown_duration() : duration(entry.durationSeconds)}
                {entry.measurement === 'process_elapsed' && <> · {m.footprint_process()}</>}
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-2 text-sm">
                {subjectRoles.slice(1).map((role) => {
                  const id = entry[role];
                  return (
                    id && (
                      <Link
                        key={role}
                        to="/my/footprints"
                        search={{
                          ...address,
                          [role]: id,
                          cursor: undefined,
                          providerCursor: undefined,
                          add: undefined,
                        }}
                        className="underline"
                      >
                        {label(role)} · {titles[id] || m.footprint_unknown_subject()}
                      </Link>
                    )
                  );
                })}
              </div>
              {csrfToken && (
                <div className="flex min-w-0 flex-wrap gap-1 sm:col-start-2 sm:row-start-1 sm:row-span-3 sm:self-start">
                  {entry.targetId && (
                    <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setEditor(entry)}>
                      {m.footprint_edit()}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirm({ action: 'retire', id: entry.id, revision: entry.revision })}
                  >
                    {m.footprint_delete()}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          {address.cursor && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void navigate({ ...address, cursor: undefined, add: undefined })}
            >
              {m.footprint_first()}
            </Button>
          )}
          {data.page.next && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void navigate({ ...address, cursor: data.page.next ?? undefined, add: undefined })}
            >
              {m.footprint_next()}
            </Button>
          )}
        </div>
      </section>
      {address.targetId && (
        <section className="space-y-3" aria-labelledby="footprint-providers">
          <h2 id="footprint-providers" className="text-xl font-semibold">
            {m.footprint_provider_totals()}
          </h2>
          {data.providers === null && <p>{m.footprint_unavailable()}</p>}
          {data.providers?.observations.length === 0 && <p>{m.footprint_empty()}</p>}
          <ul className="divide-y">
            {data.providers?.observations.map((item) => (
              <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={item.id}>
                <div>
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
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setConfirm({ action: 'remove-provider', id: item.id })}
                  >
                    {m.footprint_delete()}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {address.providerCursor && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void navigate({ ...address, providerCursor: undefined, add: undefined })}
            >
              {m.footprint_first()}
            </Button>
          )}
          {data.providers?.next && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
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
              disabled={busy}
              onSave={(command) => void apply(command)}
            />
          )}
          {csrfToken && (
            <ProviderForm targetId={address.targetId} busy={busy} onSave={(command) => void apply(command)} />
          )}
        </section>
      )}
      {csrfToken && !address.add && (
        <LauncherImport viewer={data.viewer} csrfToken={csrfToken} disabled={busy} reload={reload} />
      )}
    </div>
  );
}
