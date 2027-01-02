import { QUOTA_CATEGORIES, type DriveCategory, type DriveRequest, type DriveResponse } from '@rezics/operations/drive';
import { ChoiceField } from '@rezics/ui/choice-field';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, Settings2, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { useSubjectLabels } from '../subject/public-labels';
import { contentSubjectSearch } from '../threads/content-subject-search';
import type { Address } from './address';
import { ChargePolicy } from './charge-policy';
import { idPattern } from './links';
import { QuotaPolicy, quotaMode } from './quota-policy';
import { bytes, category, Pages, Reference, useDrive, useRead, Waiting } from './state';
import { purposeLabel, subjectBytes, SubjectStorage } from './subject-storage';

type Scope = NonNullable<DriveRequest['usage']['scope']>;
type Usage = DriveResponse['usage'];
type Item = Usage['items'][number];
const platform = '00000000-0000-0000-0000-000000000000';

function owner(kind: Scope['ownerKind']) {
  return {
    account: m.access_account,
    realm: m.library_following_kind_realm,
    zone: m.drive_zone,
    platform: m.drive_platform,
    subject: m.creator_editions_subject,
  }[kind]();
}
function OwnerPicker({
  account,
  scope,
  select,
}: {
  account: string;
  scope: Scope | undefined;
  select: (input: DriveRequest['usage']) => void;
}) {
  const [kind, choose] = useState<Scope['ownerKind']>(scope?.ownerKind ?? 'account');
  const [subjects, pick] = useState<EntityPickerSubject[]>([]);
  const [open, toggle] = useState(false);
  const { can } = useDrive();
  const admin = can('admin');
  const kinds: Scope['ownerKind'][] = admin
    ? ['account', 'subject', 'realm', 'zone', 'platform']
    : ['account', 'subject'];
  function close() {
    toggle(false);
    choose(scope?.ownerKind ?? 'account');
    pick([]);
  }
  function view(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin && kind !== 'subject') {
      select({});
      close();
      return;
    }
    const id =
      kind === 'platform'
        ? platform
        : kind === 'subject'
          ? subjects[0]?.id
          : String(new FormData(event.currentTarget).get('owner'));
    if (!id) return;
    select(kind === 'account' && id === account ? {} : { scope: { ownerId: id, ownerKind: kind } });
    close();
  }
  return (
    <>
      <ToolbarButton
        label={m.drive_scope()}
        icon={<Settings2 />}
        aria-expanded={open}
        onClick={() => (open ? close() : toggle(true))}
      />
      {open && (
        <form className="grid w-full min-w-0 gap-3 border-y py-3 sm:grid-cols-2" onSubmit={view}>
          <ChoiceField<Scope['ownerKind']>
            label={m.catalogue_create_type()}
            items={kinds.map((value) => ({ value, label: owner(value) }))}
            value={kind}
            onValueChange={(next) => {
              pick([]);
              choose(next);
            }}
          />
          {kind === 'subject' ? (
            <div className="grid min-w-0 gap-1 text-sm">
              <span className="font-medium">{m.creator_editions_subject()}</span>
              <EntityPicker
                label={m.creator_editions_subject()}
                src={coverSrc}
                search={contentSubjectSearch()}
                value={subjects}
                onValueChange={pick}
              />
            </div>
          ) : (
            admin &&
            kind !== 'platform' && (
              <label className="grid gap-1 text-sm">
                {m.drive_scope()} · ID
                <Input
                  key={kind}
                  name="owner"
                  required
                  pattern={idPattern}
                  defaultValue={scope?.ownerKind === kind ? scope.ownerId : kind === 'account' ? account : ''}
                  maxLength={36}
                />
              </label>
            )
          )}
          <ActionBar label={m.drive_scope()} className="sm:col-span-2">
            <ToolbarButton
              label={m.editor_apply()}
              type="submit"
              variant="default"
              disabled={kind === 'subject' && !subjects.length}
            />
            <ToolbarButton label={m.action_cancel()} onClick={close} />
          </ActionBar>
        </form>
      )}
    </>
  );
}

export function Storage({
  account,
  subjectId,
  go,
}: {
  account: string;
  subjectId: string | undefined;
  go: (search: Address) => void;
}) {
  const { can } = useDrive();
  const [otherScope, setOtherScope] = useState<DriveRequest['usage']>({});
  const input: DriveRequest['usage'] = subjectId
    ? { scope: { ownerKind: 'subject', ownerId: subjectId } }
    : can('admin')
      ? otherScope
      : {};
  function select(next: DriveRequest['usage']) {
    if (next.scope?.ownerKind === 'subject') return go({ view: 'storage', subject: next.scope.ownerId });
    setOtherScope(next);
    if (subjectId) go({ view: 'storage' });
  }

  const memberView = !!subjectId && !can('admin');
  const result = useRead('usage', memberView ? null : input);
  const capacity = useRead('subjectCapacity', memberView ? { subjectId } : null);
  const usage = result.value;
  const current = memberView ? capacity : result;
  const labels = useSubjectLabels(subjectId ? [subjectId] : [], account);
  const title = subjectId && labels.get(subjectId);
  const scope = input.scope ?? { ownerKind: 'account', ownerId: account };
  return (
    <>
      <ActionBar
        label={m.drive_scope()}
        context={
          current.value && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {owner(scope.ownerKind)}
              {title && <bdi className="font-medium text-foreground">{title}</bdi>}
              {scope.ownerKind !== 'platform' && (
                <Reference label={m.drive_scope()} value={scope.ownerId} full={!!input.scope && !title} />
              )}
            </div>
          )
        }
      >
        <OwnerPicker key={JSON.stringify(input)} account={account} scope={input.scope} select={select} />
      </ActionBar>
      {!current.value ? (
        <Waiting result={current} />
      ) : subjectId && !current.value.subject ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.drive_display_none()}
        </p>
      ) : (
        <>
          {current.value.subject && (
            <SubjectStorage
              current={!!current.current}
              key={current.value.subject.subjectId}
              subject={current.value.subject}
              title={title}
            />
          )}
          {!memberView && usage && <Breakdown key={usage.ownerKind + usage.ownerId} usage={usage} input={input} />}
        </>
      )}
    </>
  );
}

function Sponsored({
  value,
  format = bytes,
}: {
  value: Pick<Item, 'distributionBytes' | 'archiveBytes'>;
  format?: typeof bytes;
}) {
  return (
    <>
      {value.distributionBytes > 0 && (
        <span>
          {m.drive_distribution()} · {format(value.distributionBytes)}
        </span>
      )}
      {value.archiveBytes > 0 && (
        <span>
          {m.drive_archive()} · {format(value.archiveBytes)}
        </span>
      )}
    </>
  );
}

function Breakdown({ usage, input }: { usage: Usage; input: DriveRequest['usage'] }) {
  const [opened, expand] = useState<DriveCategory>();
  const format = usage.subject ? subjectBytes : bytes;
  const sum = (
    field:
      | 'chargedBytes'
      | 'usedBytes'
      | 'reservedBytes'
      | 'files'
      | 'resources'
      | 'distributionBytes'
      | 'archiveBytes',
  ) => usage.items.reduce((value, row) => value + row[field], 0);
  const { can } = useDrive();
  const sorted = usage.items
    .filter(
      (item) =>
        item.category !== 'gallery_pending' ||
        (usage.ownerKind === 'account' && can('admin')) ||
        item.files ||
        item.reservedFiles ||
        item.physicalBytes ||
        item.reservedBytes,
    )
    .sort(
      (a, b) =>
        Number(b.warning) - Number(a.warning) || b.chargedBytes + b.reservedBytes - (a.chargedBytes + a.reservedBytes),
    );
  const used = sum('usedBytes');
  const counted = sum('chargedBytes');
  const pools = {
    distributionBytes: sum('distributionBytes'),
    archiveBytes: sum('archiveBytes'),
  };
  return (
    <>
      {!usage.subject && (
        <section className="grid gap-2">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-10">
            {[
              [m.drive_used(), bytes(counted)],
              [m.drive_reserved(), bytes(sum('reservedBytes'))],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums sm:text-2xl">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
            <span>
              {m.drive_logical()} · {bytes(used)}
            </span>
            <span>
              {m.drive_count()} · {sum('files')}
            </span>
            <span>
              {m.drive_items()} · {sum('resources')}
            </span>
          </div>
          {usage.platformPools ? (
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
              <span>
                {m.drive_distribution()} · {bytes(Number(usage.platformPools.distributionBytes))}
              </span>
              <span>
                {m.drive_archive()} · {bytes(Number(usage.platformPools.archiveBytes))}
              </span>
            </div>
          ) : (
            (pools.distributionBytes > 0 || pools.archiveBytes > 0) && (
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
                <Sponsored value={pools} />
              </div>
            )
          )}
          {usage.ownerKind === 'account' && <p className="text-sm text-muted-foreground">{m.drive_owner_help()}</p>}
        </section>
      )}
      {usage.contributions.length > 0 && (
        <NativeDisclosure label={m.drive_contributions()}>
          <p className="text-muted-foreground">{m.drive_contribution_help()}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {usage.contributions.map((row) => (
              <li key={row.category}>
                {category(row.category)} · {m.drive_count()} · {row.files} · {format(row.bytes)}
              </li>
            ))}
          </ul>
        </NativeDisclosure>
      )}
      <section>
        <div className="grid grid-cols-[1fr_6rem_1.5rem] gap-x-3 border-b px-1 py-2 text-xs font-medium text-muted-foreground sm:grid-cols-[1fr_1fr_7rem_7rem_1.5rem]">
          <h2>{m.catalogue_create_type()}</h2>
          <span className="hidden sm:block">{usage.subject ? m.drive_reserved() : m.drive_policy()}</span>
          <span className="hidden text-end sm:block">{m.drive_count()}</span>
          <span className="text-end">{m.drive_used()}</span>
        </div>
        <ul className="divide-y">
          {sorted.map((row) => {
            const active = row.category === opened;
            const categoryRule = QUOTA_CATEGORIES.find((kind) => kind === row.category);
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
                    {usage.subject ? (
                      <>
                        <span className="sm:hidden">{m.drive_reserved()} · </span>
                        {format(row.reservedBytes)}
                      </>
                    ) : (
                      <>
                        {quotaMode(row.mode)}
                        {row.reservedBytes > 0 && (
                          <span className="block text-xs">
                            {m.drive_reserved()} · {format(row.reservedBytes)}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                  <span className="hidden text-end tabular-nums sm:block">
                    {row.files}
                    {row.mode !== 'observe' && row.limitFiles !== null && ' / ' + row.limitFiles}
                  </span>
                  <span className="col-start-2 row-span-2 row-start-1 text-end tabular-nums sm:col-auto sm:row-auto">
                    {format(row.chargedBytes)}
                    {row.mode !== 'observe' && row.limitBytes !== null && (
                      <span className="block text-xs text-muted-foreground">/ {format(row.limitBytes)}</span>
                    )}
                  </span>
                  <Chevron
                    className="col-start-3 row-span-2 row-start-1 size-4 text-muted-foreground sm:col-auto sm:row-auto"
                    aria-hidden
                  />
                </button>
                {active && (
                  <div className="grid gap-3 bg-muted/30 p-3 text-sm">
                    <div
                      className="grid scroll-mt-44 scroll-mb-24 gap-3"
                      onFocus={(event) => {
                        // A saved policy can reorder the list while the mobile sheet holds the scroll lock.
                        const panel = event.currentTarget;
                        const trigger = event.target;
                        if (!panel.contains(trigger) || trigger.getAttribute('aria-haspopup') !== 'dialog') return;
                        requestAnimationFrame(() => {
                          if (document.activeElement === trigger) panel.scrollIntoView({ block: 'nearest' });
                        });
                      }}
                    >
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
                        <span>
                          {m.drive_logical()} · {format(row.usedBytes)}
                        </span>
                        <Sponsored value={row} format={format} />
                        {row.mode === 'enforce' && row.limitBytes !== null && (
                          <span>
                            {m.drive_available()} ·{' '}
                            {format(Math.max(0, row.limitBytes - row.chargedBytes - row.reservedBytes))}
                          </span>
                        )}
                        <span>
                          {m.drive_reserved()} · {format(row.reservedBytes)} · {m.drive_count()} · {row.reservedFiles}
                        </span>
                        <span>
                          {m.drive_physical()} · {format(row.physicalBytes)}
                        </span>
                        <span>
                          {m.drive_count()} · {row.files}
                          {row.mode !== 'observe' && row.limitFiles !== null && ' / ' + row.limitFiles}
                        </span>
                        <span>
                          {m.drive_items()} · {row.resources}
                        </span>
                      </div>
                      {can('admin') && usage.ownerKind === 'account' && categoryRule && (
                        <ActionBar label={category(row.category)}>
                          <QuotaPolicy kind={categoryRule} account={usage.ownerId} />
                          <ChargePolicy account={usage.ownerId} category={row.category} />
                        </ActionBar>
                      )}
                    </div>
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
                                {resource.purpose && (
                                  <span className="font-medium">{purposeLabel(resource.purpose)}</span>
                                )}
                                <Reference
                                  value={resource.resourceId}
                                  label={(!input.scope && can('read') && resource.name) || category(row.category)}
                                />
                              </div>
                              <div className="text-end tabular-nums">
                                {m.drive_count()} · {resource.files} · {format(resource.chargedBytes)}
                                {resource.usedBytes !== resource.chargedBytes && (
                                  <p className="text-muted-foreground">
                                    {m.drive_logical()} · {format(resource.usedBytes)}
                                  </p>
                                )}
                                <div className="grid text-muted-foreground">
                                  <Sponsored value={resource} format={format} />
                                </div>
                                {can('admin') &&
                                  usage.ownerKind === 'account' &&
                                  row.category !== 'gallery_pending' && (
                                    <p className="text-xs text-muted-foreground">
                                      {m.drive_rule_version()} · {resource.ruleRevision}
                                    </p>
                                  )}
                                {(resource.reservedBytes > 0 || resource.reservedFiles > 0) && (
                                  <p className="text-muted-foreground">
                                    {m.drive_reserved()} · {format(resource.reservedBytes)} · {m.drive_count()} ·{' '}
                                    {resource.reservedFiles}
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
