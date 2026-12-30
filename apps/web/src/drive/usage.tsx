import type { DriveCategory, DriveRequest, DriveResponse } from '@rezics/operations/drive';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, Settings2, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { idPattern } from './links';
import { bytes, category, Pages, Reference, useCommand, useDrive, useRead, Waiting } from './state';

type Scope = NonNullable<DriveRequest['usage']['scope']>;
type Usage = DriveResponse['usage'];
type Item = Usage['items'][number];
type Policy = DriveRequest['policy'];
const platform = '00000000-0000-0000-0000-000000000000';

function owner(kind: Scope['ownerKind']) {
  return {
    account: m.access_account,
    realm: m.library_following_kind_realm,
    zone: m.drive_zone,
    platform: m.drive_platform,
  }[kind]();
}
function mode(value: Policy['mode']) {
  return { observe: m.drive_observe, warn: m.drive_warn, enforce: m.drive_enforce }[value]();
}

function OwnerPicker({ account, select }: { account: string; select: (input: DriveRequest['usage']) => void }) {
  const [kind, choose] = useState<Scope['ownerKind']>('account');
  const [open, toggle] = useState(false);
  const kinds = ['account', 'realm', 'zone', 'platform'] as const;
  function view(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = kind === 'platform' ? platform : String(new FormData(event.currentTarget).get('owner'));
    select(kind === 'account' && id === account ? {} : { scope: { ownerId: id, ownerKind: kind } });
    toggle(false);
  }
  return (
    <>
      <ToolbarButton label={m.drive_scope()} icon={<Settings2 />} aria-expanded={open} onClick={() => toggle(!open)} />
      {open && (
        <form className="grid w-full min-w-0 gap-3 border-y py-3 sm:grid-cols-2" onSubmit={view}>
          <ChoiceField<Scope['ownerKind']>
            label={m.catalogue_create_type()}
            items={kinds.map((value) => ({ value, label: owner(value) }))}
            value={kind}
            onValueChange={choose}
          />
          {kind !== 'platform' && (
            <label className="grid gap-1 text-sm">
              {m.drive_scope()} · ID
              <Input
                key={kind}
                name="owner"
                required
                pattern={idPattern}
                defaultValue={kind === 'account' ? account : ''}
                maxLength={36}
              />
            </label>
          )}
          <ActionBar label={m.drive_scope()} className="sm:col-span-2">
            <ToolbarButton label={m.editor_apply()} type="submit" variant="default" />
            <ToolbarButton label={m.action_cancel()} onClick={() => toggle(false)} />
          </ActionBar>
        </form>
      )}
    </>
  );
}

export function Storage({ account }: { account: string }) {
  const { can } = useDrive();
  const [input, select] = useState<DriveRequest['usage']>({});
  const result = useRead('usage', input);
  const usage = result.value;
  return (
    <>
      <ActionBar
        label={m.drive_scope()}
        context={
          usage && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              {owner(usage.ownerKind)} <Reference label={m.drive_scope()} value={usage.ownerId} full={!!input.scope} />
            </div>
          )
        }
      >
        {can('admin') && <OwnerPicker account={account} select={select} />}
      </ActionBar>
      {usage ? (
        <Breakdown key={usage.ownerKind + usage.ownerId} usage={usage} input={input} />
      ) : (
        <Waiting result={result} />
      )}
    </>
  );
}

function Breakdown({ usage, input }: { usage: Usage; input: DriveRequest['usage'] }) {
  const [opened, expand] = useState<DriveCategory>();
  const sum = (field: 'usedBytes' | 'reservedBytes' | 'files' | 'resources') =>
    usage.items.reduce((value, row) => value + row[field], 0);
  const { can } = useDrive();
  const sorted = [...usage.items].sort(
    (a, b) => Number(b.warning) - Number(a.warning) || b.usedBytes + b.reservedBytes - (a.usedBytes + a.reservedBytes),
  );
  return (
    <>
      <section className="grid gap-2">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-10">
          {[
            [m.drive_used(), bytes(sum('usedBytes'))],
            [m.drive_reserved(), bytes(sum('reservedBytes'))],
            [m.drive_count(), sum('files')],
            [m.drive_items(), sum('resources')],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums sm:text-2xl">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">{m.drive_owner_help()}</p>
      </section>
      {usage.contributions.length > 0 && (
        <section className="grid gap-1 border-s-2 ps-3 text-sm">
          <h2 className="font-semibold">{m.drive_contributions()}</h2>
          <p className="text-muted-foreground">{m.drive_contribution_help()}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {usage.contributions.map((row) => (
              <li key={row.category}>
                {category(row.category)} · {row.files} {m.drive_count()} · {bytes(row.bytes)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <div className="grid grid-cols-[1fr_6rem_1.5rem] gap-x-3 border-b px-1 py-2 text-xs font-medium text-muted-foreground sm:grid-cols-[1fr_1fr_7rem_7rem_1.5rem]">
          <h2>{m.catalogue_create_type()}</h2>
          <span className="hidden sm:block">{m.drive_policy()}</span>
          <span className="hidden text-end sm:block">{m.drive_count()}</span>
          <span className="text-end">{m.drive_used()}</span>
        </div>
        <ul className="divide-y">
          {sorted.map((row) => {
            const active = row.category === opened;
            const Chevron = active ? ChevronDown : ChevronRight;
            return (
              <li key={row.category} className="min-w-0">
                <button
                  type="button"
                  aria-expanded={active}
                  onClick={() => expand(active ? undefined : row.category)}
                  className="grid w-full grid-cols-[1fr_6rem_1.5rem] items-center gap-x-3 rounded-sm px-1 py-3 text-start text-sm hover:bg-muted/50 focus-visible:outline-ring sm:grid-cols-[1fr_1fr_7rem_7rem_1.5rem]"
                >
                  <span className="font-medium">
                    {category(row.category)}
                    {row.warning && (
                      <span className="mt-1 flex items-center gap-1 text-xs text-destructive">
                        <TriangleAlert aria-hidden className="size-4 shrink-0" />
                        {m.drive_warning()}
                      </span>
                    )}
                  </span>
                  <span className="col-start-1 row-start-2 text-xs text-muted-foreground sm:col-auto sm:row-auto sm:text-sm">
                    {mode(row.mode)}
                  </span>
                  <span className="hidden text-end tabular-nums sm:block">
                    {row.files}
                    {row.mode !== 'observe' && row.limitFiles !== null && ' / ' + row.limitFiles}
                  </span>
                  <span className="col-start-2 row-span-2 row-start-1 text-end tabular-nums sm:col-auto sm:row-auto">
                    {bytes(row.usedBytes)}
                    {row.mode !== 'observe' && row.limitBytes !== null && (
                      <span className="block text-xs text-muted-foreground">/ {bytes(row.limitBytes)}</span>
                    )}
                  </span>
                  <Chevron
                    className="col-start-3 row-span-2 row-start-1 size-4 text-muted-foreground sm:col-auto sm:row-auto"
                    aria-hidden
                  />
                </button>
                {active && (
                  <div className="grid gap-3 bg-muted/30 p-3 text-sm">
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
                      <span>
                        {m.drive_reserved()} · {bytes(row.reservedBytes)} · {row.reservedFiles} {m.drive_count()}
                      </span>
                      <span>
                        {m.drive_physical()} · {bytes(row.physicalBytes)}
                      </span>
                      <span>
                        {m.drive_count()} · {row.files}
                        {row.mode !== 'observe' && row.limitFiles !== null && ' / ' + row.limitFiles}
                      </span>
                      <span>
                        {m.drive_items()} · {row.resources}
                      </span>
                    </div>
                    {can('admin') && usage.ownerKind === 'account' && <PolicyForm row={row} account={usage.ownerId} />}
                    {(row.category === 'book' ||
                      row.category === 'post' ||
                      row.category === 'game' ||
                      row.category === 'model' ||
                      row.category === 'package') && (
                      <p className="text-xs text-muted-foreground">{m.drive_files_only()}</p>
                    )}
                    <Pages
                      operation="resources"
                      input={{ ...input, category: row.category }}
                      title={category(row.category)}
                    >
                      {(page) => (
                        <ul className="divide-y">
                          {page.items.map((resource) => (
                            <li key={resource.resourceId} className="flex flex-wrap items-center gap-x-3 py-2">
                              <div className="me-auto flex min-w-0 flex-wrap items-center gap-2">
                                {!input.scope && can('read') && resource.name && (
                                  <Link
                                    to="/drive"
                                    search={{ item: resource.resourceId }}
                                    className="text-primary underline-offset-4 hover:underline"
                                  >
                                    <bdi>{resource.name}</bdi>
                                  </Link>
                                )}
                                <Reference
                                  value={resource.resourceId}
                                  label={(!input.scope && can('read') && resource.name) || category(row.category)}
                                />
                              </div>
                              <div className="text-end tabular-nums">
                                {resource.files} {m.drive_count()} · {bytes(resource.usedBytes)}
                                {(resource.reservedBytes > 0 || resource.reservedFiles > 0) && (
                                  <p className="text-muted-foreground">
                                    {m.drive_reserved()} · {bytes(resource.reservedBytes)} · {resource.reservedFiles}{' '}
                                    {m.drive_count()}
                                  </p>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Pages>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function PolicyForm({ row, account }: { row: Item; account: string }) {
  const command = useCommand();
  const [editing, setEditing] = useState(false);
  const [target, choose] = useState<'account' | 'global'>('account');
  const [proposal, stage] = useState<Policy>();
  const image = ['post', 'book', 'knowledge', 'avatar', 'realm', 'zone', 'wiki'].includes(row.category);
  const modes: Policy['mode'][] = image ? ['observe', 'warn'] : ['observe', 'warn', 'enforce'];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (proposal) {
      void command.run('policy', proposal, close);
      return;
    }
    const data = new FormData(event.currentTarget);
    const value = (key: string) => (data.get(key) ? Number(data.get(key)) : null);
    const limitBytes = value('bytes');
    const limitFiles = value('files');
    const selected = data.get('mode') as Policy['mode'];
    if (!modes.includes(selected) || (selected !== 'observe' && limitBytes === null && limitFiles === null))
      return command.report(m.drive_invalid());
    command.report(undefined);
    stage({
      accountId: target === 'account' ? account : null,
      category: row.category,
      mode: selected,
      limitBytes,
      limitFiles,
    });
  }
  function close() {
    stage(undefined);
    setEditing(false);
    choose('account');
  }
  return !editing ? (
    <div>
      <ToolbarButton label={m.drive_policy()} icon={<Settings2 />} onClick={() => setEditing(true)} />
    </div>
  ) : (
    <form className="grid gap-3 border-y py-3" onSubmit={submit}>
      <div hidden={!!proposal}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <ChoiceField<'account' | 'global'>
            label={m.drive_scope()}
            items={[
              { value: 'account', label: m.access_account() },
              { value: 'global', label: m.drive_default_policy() },
            ]}
            value={target}
            onValueChange={choose}
          />
          <ChoiceField
            key={target}
            name="mode"
            label={m.drive_policy()}
            wrap
            items={modes.map((value) => ({ value, label: mode(value) }))}
            defaultValue={target === 'account' ? row.mode : 'observe'}
          />
          <label className="grid gap-1">
            {m.drive_limit_bytes()}
            <Input
              key={target}
              name="bytes"
              type="number"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              defaultValue={target === 'account' ? (row.limitBytes ?? '') : ''}
            />
          </label>
          <label className="grid gap-1">
            {m.drive_limit_files()}
            <Input
              key={target}
              name="files"
              type="number"
              min={0}
              max={2147483647}
              defaultValue={target === 'account' ? (row.limitFiles ?? '') : ''}
            />
          </label>
        </div>
        <p className="mt-2 text-muted-foreground">{m.drive_missing_limit()}</p>
      </div>
      {proposal && (
        <div className="grid gap-1">
          <strong>
            {proposal.accountId ? (
              <Reference value={proposal.accountId} full label={m.drive_scope()} />
            ) : (
              m.drive_default_policy()
            )}
          </strong>
          <p>
            {category(proposal.category)} · {mode(proposal.mode)}
          </p>
          <p>
            {m.drive_limit_bytes()} · {proposal.limitBytes ?? m.book_reader_display_none()} · {m.drive_limit_files()} ·{' '}
            {proposal.limitFiles ?? m.book_reader_display_none()}
          </p>
        </div>
      )}
      <ActionBar label={m.drive_policy()}>
        <ToolbarButton
          type="submit"
          label={proposal ? m.contribution_confirm() : m.library_continue()}
          variant="default"
          disabled={command.busy}
        />
        <ToolbarButton
          label={m.action_cancel()}
          disabled={command.busy}
          onClick={proposal ? () => stage(undefined) : close}
        />
      </ActionBar>
      {command.feedback}
    </form>
  );
}

export function Traffic() {
  const [day, select] = useState(() => new Date().toISOString().slice(0, 10));
  const result = useRead('traffic', { day });
  return (
    <>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          select(String(new FormData(event.currentTarget).get('day')));
        }}
      >
        <label className="grid gap-1 text-sm">
          {m.correction_date()} (UTC)
          <Input required name="day" type="date" defaultValue={day} />
        </label>
        <Button type="submit">{m.editor_apply()}</Button>
      </form>
      {!result.value ? (
        <Waiting result={result} />
      ) : !result.value.items.length ? (
        <p>{m.drive_none()}</p>
      ) : (
        <ul className="divide-y text-sm">
          {result.value.items.map((row) => (
            <li key={row.category + row.operation} className="flex flex-wrap justify-between gap-2 py-3">
              <span>
                {category(row.category)} · {row.operation}
              </span>
              <span>
                {m.messaging_directory_requests()} · {row.requests} · {bytes(row.bytes)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
