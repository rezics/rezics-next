import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { choiceLabels, Reference, ChoiceHint, searchPrefixes } from './references';
import { identityPeers } from '@rezics/ui/short-identifier';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  RestoreField,
  RestoreRequest,
  Entry,
  HistoryPage,
  HistoryChoices,
  KnownDevice,
  Moment,
  View,
} from '@rezics/vault';
import { folderPath, organization, restorable, selectableFields } from '@rezics/vault/view';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { FormFields } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { ChoiceField } from '@rezics/ui/choice-field';
import { date, Field, kinds, useClient } from './ui';
import { group, writable, type Groups } from './model';
import { Destroy } from './access';
import { useEntries, ReadStatus } from './entries';
import { Fields } from './details';
import { RestoreDialog, fieldNames } from './restore-dialog';
import { items, timeline } from './messages';

function stamp(moment: Moment) {
  return (moment.seq === null ? timeline.local : '#' + moment.seq) + ' · ' + date(moment.recorded);
}

function subject(moment: Moment) {
  const first = moment.entries[0];
  if (!first) return 'Vault created';
  const count = new Set(moment.entries.map((e) => e.item)).size;
  const account = moment.entries.find((e) => e.value.kind === 'login');
  if (account && count > 1 && moment.entries.every((e) => e === account || e.value.account === account.item))
    return account.value.title + ' · Login and methods';
  return count === 1 ? first.value.title : count + ' items changed';
}

function verb(row: Entry) {
  if (row.destroyed) return 'Destroyed';
  if (row.deleted) return 'Moved to trash';
  if (row.restoredFrom) return 'Restored';
  if (row.parents.length > 1) return 'Merged';
  return row.parents.length ? 'Updated' : 'Added';
}

function TimelinePicker({
  options,
  selected,
  choose,
}: {
  options: Moment[];
  selected?: string;
  choose: (id: string) => void;
}) {
  const times = choiceLabels(options, (m) => m.id, stamp);
  return (
    <>
      <div className="min-w-0 min-[1120px]:hidden">
        <ChoiceField
          label={timeline.commit}
          value={selected ?? ''}
          onValueChange={choose}
          items={options.map((m) => ({ value: m.id, label: times.get(m.id) + ' · ' + subject(m) }))}
        />
      </div>
      <nav aria-label="Saved changes" className="hidden min-w-0 min-[1120px]:block">
        <h2 className="mb-3 text-sm font-medium">Saved changes</h2>
        <ol className="grid max-h-[68dvh] gap-1 overflow-y-auto pr-2">
          {options.map((m) => (
            <li key={m.id} className="min-w-0">
              <Button
                variant={m.id === selected ? 'secondary' : 'ghost'}
                className="h-auto w-full justify-start gap-3 px-3 py-3 text-left whitespace-normal"
                aria-current={m.id === selected ? 'step' : undefined}
                onClick={() => choose(m.id)}
              >
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="truncate">
                    <bdi>{subject(m)}</bdi>
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">{times.get(m.id)}</span>
                </span>
                {m.id === selected && <ChevronRight aria-hidden />}
              </Button>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

function OrganizationAtPoint({ view, groups, row }: { view: View; groups: Groups; row: Entry }) {
  const org = organization({ ...view, heads: Array.from(groups.values()).flat() }, 'shared');
  const data = row.value.organization;
  if (data && 'target' in data) {
    const target = groups.get(data.target)?.find((e) => !e.redacted && !e.deleted)?.value.title ?? items.missing;
    return (
      <p className="text-sm wrap-anywhere">
        <bdi>{target}</bdi> ·{' '}
        {data.type === 'location'
          ? data.folder
            ? (org.labels.get(data.folder)?.title ?? items.missing)
            : items.noFolder
          : data.type === 'membership'
            ? (data.active ? 'Tagged ' : 'Untagged ') + (org.labels.get(data.tag)?.title ?? items.missing)
            : data.active
              ? 'Favorite'
              : 'Removed from favorites'}
      </p>
    );
  }
  if (data && 'removed' in data && data.removed) return <p>Removed {data.type}</p>;
  const place = org.places.get(row.item);
  if (!place) return null;
  const path = folderPath(org, place.folder)
    .map((e) => e.title)
    .join(' / ');
  const tags = Array.from(place.tags, (id) => org.labels.get(id)?.title).filter(Boolean);
  return (
    <div className="grid gap-1 text-sm text-muted-foreground">
      {path && (
        <p>
          Shared folder · <bdi>{path}</bdi>
        </p>
      )}
      {tags.length > 0 && (
        <p>
          Shared tags · <bdi>{tags.join(', ')}</bdi>
        </p>
      )}
      {place.conflict && <p>Shared folder conflict</p>}
    </div>
  );
}

function Versions({
  view,
  groups,
  id,
  historical,
  heading,
  owner,
}: {
  view: View;
  groups: Groups;
  id: string;
  historical: boolean;
  heading?: string;
  owner: boolean;
}) {
  const rows = groups.get(id);
  return (
    <div className="grid min-w-0 content-start gap-4">
      <h3 className="text-xs text-muted-foreground">
        {heading ?? (historical ? timeline.selected : timeline.current)}
      </h3>
      {!rows && <p>{timeline.none}</p>}
      {rows?.map((row) => (
        <section key={row.id} className="grid min-w-0 gap-3">
          <h4 className="font-semibold">{row.value.title}</h4>
          <p>
            {kinds[row.value.kind]} · {row.deleted ? items.deleted : items.existing}
          </p>
          <Fields view={view} groups={groups} row={row} historical />
          {!row.redacted && !row.deleted && <OrganizationAtPoint view={view} groups={groups} row={row} />}
          <NativeDisclosure label={items.revision}>
            <Reference label={items.revision} value={row.id} full />
            {row.restoredFrom && (
              <p>
                {timeline.restoredFrom} <Reference label={timeline.restoredFrom} value={row.restoredFrom} full />
                {row.restoredFields && (
                  <span className="block">{row.restoredFields.map((f) => fieldNames[f]).join(', ')}</span>
                )}
              </p>
            )}
          </NativeDisclosure>
          {owner && historical && !row.redacted && !view.heads.some((e) => e.id === row.id) && (
            <Destroy view={view} kind="revision" target={row.id} name={row.value.title} />
          )}
        </section>
      ))}
    </div>
  );
}

function ChangeRecord({ view, moment, past }: { view: View; moment: Moment; past: Groups }) {
  const [chosen, select] = useState(moment.entries[0]?.item);
  const editions = moment.entries.filter((e) => e.item === chosen);
  const parents = [...new Set(editions.flatMap((e) => e.parents))];
  const ids = [...parents, ...editions.map((e) => e.id)];
  const { rows, failed, retry } = useEntries(view.directory.id, ids, view.heads);
  if (!chosen) return null;
  const earlier = parents.flatMap((id) => rows?.get(id) ?? []);
  const saved = editions.map((e) => rows?.get(e.id) ?? e);
  const before = new Map(past).set(chosen, earlier);
  const after = new Map(past).set(chosen, saved);
  const fields = changedFields(before, after, chosen);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {moment.entries.length > 1 && (
        <ChoiceField
          label="Item in this change"
          value={chosen}
          onValueChange={select}
          items={[...group(moment.entries)].map(([value, edits]) => {
            const row = edits[0]!;
            return { value, label: row.value.title + ' · ' + kinds[row.value.kind] + ' · ' + verb(row) };
          })}
        />
      )}
      {!rows ? (
        <ReadStatus retry={failed ? retry : undefined} />
      ) : (
        <>
          {!!fields.length && <p className="text-sm text-muted-foreground">{fields.join(' · ')}</p>}
          <div className="grid min-w-0 grid-cols-1 gap-5 rounded-xl bg-muted/50 p-4">
            {earlier.length !== parents.length ? (
              <p>Earlier version unavailable</p>
            ) : (
              parents.length > 0 && (
                <Versions
                  view={view}
                  groups={before}
                  id={chosen}
                  historical
                  heading="Before this change"
                  owner={false}
                />
              )
            )}
            <Versions view={view} groups={after} id={chosen} historical heading="Saved in this change" owner={false} />
          </div>
        </>
      )}
    </div>
  );
}

function difference(before: Entry[] | undefined, after: Entry[] | undefined) {
  if (!before) return timeline.later;
  if (!after) return timeline.earlier;
  if (before.length === after.length && before.every((row) => after.some((e) => e.id === row.id))) return timeline.same;
  if (before.length === 1 && after.length === 1 && before[0]!.deleted !== after[0]!.deleted)
    return after[0]!.deleted ? timeline.trashed : timeline.untrashed;
  return timeline.change;
}

function changedFields(groups: Groups, current: Groups, id: string) {
  const before = groups.get(id);
  const after = current.get(id);
  if (before?.length !== 1 || after?.length !== 1 || before[0]?.redacted || after[0]?.redacted) return [];
  const a = before[0]!.value,
    b = after[0]!.value;
  const labels = [];
  if (before[0]!.deleted !== after[0]!.deleted) labels.push(items.trash);
  if (a.title !== b.title) labels.push(items.title);
  if (a.account !== b.account) labels.push('Linked login');
  if (a.username !== b.username) labels.push(items.account);
  if (a.url !== b.url) labels.push(items.address);
  if (
    a.secret !== b.secret ||
    a.otpSecret !== b.otpSecret ||
    a.localOtp?.seed !== b.localOtp?.seed ||
    !!a.localOtp !== !!b.localOtp
  )
    labels.push(items.secret);
  if (a.notes !== b.notes) labels.push(items.notes);
  if (JSON.stringify(a.organization) !== JSON.stringify(b.organization)) labels.push(kinds.organization);
  if (a.file?.name !== b.file?.name || a.file?.type !== b.file?.type || a.file?.version !== b.file?.version)
    labels.push(kinds.attachment);
  for (const key of ['fields', 'links', 'spent', 'otp'] as const) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) labels.push(items[key]);
  }
  return labels;
}

function FieldRestore({
  prior,
  current,
  review,
}: {
  prior: Entry;
  current: Entry;
  review: (request: RestoreRequest) => void;
}) {
  const fields = selectableFields(prior, current);
  const [picked, select] = useState<RestoreField[]>([]);
  if (!fields.length) return null;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-semibold">Restore individual fields</legend>
      {fields.map((field) => (
        <Label key={field} className="min-h-10">
          <Checkbox
            checked={picked.includes(field)}
            onCheckedChange={(value) =>
              select((prev) => (value === true ? [...prev, field] : prev.filter((f) => f !== field)))
            }
          />
          {prior.value[field] === undefined && 'Remove '}
          {fieldNames[field]}
        </Label>
      ))}
      <Button
        variant="outline"
        className="ui-control justify-self-start"
        disabled={!picked.length}
        onClick={() => review({ mode: 'fields', source: prior.id, current: current.id, fields: picked })}
      >
        Review fields ({picked.length})
      </Button>
    </fieldset>
  );
}

function VersionsPanel({
  view,
  past,
  current,
  id,
  owner,
  changed,
  review,
}: {
  view: View;
  past: Groups;
  current: Groups;
  id: string;
  owner: boolean;
  changed: boolean;
  review?: (request: RestoreRequest) => void;
}) {
  const ids = [
    ...new Set([...(past.get(id) ?? []), ...(current.get(id) ?? [])].filter((e) => !e.redacted).map((e) => e.id)),
  ];
  const { rows, failed, retry } = useEntries(view.directory.id, ids, view.heads);
  if (ids.length && (!rows || ids.some((id) => !rows.has(id))))
    return <ReadStatus retry={failed || rows ? retry : undefined} />;
  function details(groups: Groups) {
    const result = new Map(groups);
    const entries = groups.get(id);
    if (entries)
      result.set(
        id,
        entries.map((e) => rows?.get(e.id) ?? e),
      );
    return result;
  }
  const before = details(past),
    now = details(current);
  const prior = before.get(id),
    live = now.get(id);
  return (
    <>
      {changed && <p className="text-xs">{changedFields(before, now, id).join(' · ')}</p>}
      <FormFields className="gap-6 rounded-xl bg-muted/50 p-4">
        <Versions view={view} groups={before} id={id} historical owner={owner} />
        <Versions view={view} groups={now} id={id} historical={false} owner={owner} />
      </FormFields>
      {review && prior?.length === 1 && live?.length === 1 && (
        <FieldRestore key={prior[0]!.id + live[0]!.id} prior={prior[0]!} current={live[0]!} review={review} />
      )}
    </>
  );
}

function CompareVersions({ defaultOpen, children }: { defaultOpen: boolean; children: ReactNode }) {
  const [expanded, setExpanded] = useState(defaultOpen);
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="ui-control-sm w-full justify-start"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ChevronRight aria-hidden className={expanded ? 'rotate-90' : ''} />
        {expanded ? timeline.hide : timeline.compare}
      </Button>
      {expanded && children}
    </>
  );
}

function Comparison({
  view,
  moment,
  profile,
  focus,
  past,
}: {
  past: Groups;
  view: View;
  moment: Moment;
  profile: string;
  focus: string;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<RestoreRequest>();
  const [inspect, inspectChange] = useState(false);
  const [restored, setRestored] = useState(false);
  const owner = view.directory.owner === profile;

  const current = useMemo(() => group(view.heads), [view]);
  const rows = [...new Set([...past.keys(), ...current.keys()])].map((id) => {
    const before = past.get(id);
    const after = current.get(id);
    const first = (before ?? after)![0]!;
    const eligible = restorable(view, profile, id, before, after);
    const change =
      difference(before, after) === timeline.same
        ? timeline.same
        : eligible
          ? difference(before, after)
          : first.value.kind === 'passkey'
            ? 'Passkey · kept unchanged'
            : timeline.unavailable;
    const actionable = eligible && change !== timeline.same && (!!before || !!after?.some((e) => !e.deleted));
    return { id, first, change, actionable };
  });
  if (focus) rows.sort((a, b) => Number(b.id === focus) - Number(a.id === focus));
  const changes = rows.filter((row) => row.actionable);
  const picked = changes.filter(({ id }) => selected.includes(id) && writable(view, profile, id)).map(({ id }) => id);
  const differences = rows.filter((row) => row.change !== timeline.same);
  const unchanged = rows.filter((row) => row.change === timeline.same);
  function list(entries: typeof rows) {
    const peers = identityPeers(
      entries,
      (row) => row.id,
      (row) => [
        row.first.value.title,
        row.first.value.kind,
        row.change,
        row.first.deleted && row.change !== timeline.untrashed,
      ],
    );
    const hints = searchPrefixes([...peers.keys()]);
    return (
      <ul className="divide-y">
        {entries.map(({ id, first, change, actionable }) => (
          <li key={id} className="grid min-w-0 gap-1 py-2">
            <Label className="min-h-10 leading-snug">
              {actionable && writable(view, profile, id) && (
                <Checkbox
                  checked={picked.includes(id)}
                  aria-label={[timeline.select, first.value.title, hints.get(id)].filter(Boolean).join(' ')}
                  onCheckedChange={(checked) =>
                    setSelected(checked ? [...selected, id] : selected.filter((i) => i !== id))
                  }
                />
              )}
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {first.value.title}
                <span className="mt-1 block text-xs text-muted-foreground">
                  {kinds[first.value.kind]} · {change}
                  {first.deleted && change !== timeline.untrashed && ' · ' + items.deleted}
                  {hints.has(id) && (
                    <>
                      {' '}
                      · <ChoiceHint item={hints.get(id)} />
                    </>
                  )}
                </span>
              </span>
            </Label>
            <CompareVersions defaultOpen={id === focus}>
              <VersionsPanel
                view={view}
                id={id}
                past={past}
                current={current}
                owner={owner}
                review={
                  actionable && writable(view, profile, id)
                    ? (request) => {
                        setRestored(false);
                        setPreview(request);
                      }
                    : undefined
                }
                changed={change !== timeline.same && change !== timeline.unavailable && past.has(id) && current.has(id)}
              />
            </CompareVersions>
          </li>
        ))}
      </ul>
    );
  }
  function review(ids?: string[]) {
    setRestored(false);
    setPreview({ mode: 'point', source: moment.id, items: ids, removeLater: !!ids });
  }
  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="grid min-w-0 flex-1 gap-1">
          <h2 className="text-lg font-semibold wrap-anywhere">
            <bdi>{subject(moment)}</bdi>
          </h2>
          <p className="text-sm text-muted-foreground">
            {moment.entries.length === 1
              ? verb(moment.entries[0]!) + ' · ' + kinds[moment.entries[0]!.value.kind]
              : moment.seq === null && view.published
                ? 'Waiting to sync'
                : 'Saved'}
            {moment.entries[0]?.value.username && (
              <>
                {' '}
                · <bdi className="wrap-anywhere">{moment.entries[0].value.username}</bdi>
              </>
            )}
          </p>
          {moment.entries.length > 1 && (
            <p className="text-sm wrap-anywhere">
              {moment.entries
                .slice(0, 3)
                .map((e) => e.value.title)
                .join(', ')}
              {moment.entries.length > 3 && '…'}
            </p>
          )}
        </div>
        {moment.entries.some(
          (e) => !e.destroyed && !e.invalid && e.value.kind !== 'passkey' && writable(view, profile, e.item),
        ) && (
          <Button
            className="ui-control-sm"
            onClick={() => {
              setRestored(false);
              setPreview({ mode: 'undo', source: moment.id });
            }}
          >
            <RotateCcw aria-hidden />
            Review undo
          </Button>
        )}
      </section>
      <div className="grid min-w-0 gap-1">
        <NativeDisclosure label={timeline.details}>
          <p>{stamp(moment)}</p>
          <p>
            {timeline.id} <Reference label={timeline.id} value={moment.id} full />
          </p>
          <p>
            {timeline.created} · {date(moment.created)}
          </p>
          <p>
            {timeline.actor} <Reference label={timeline.actor} value={moment.actor} full />
          </p>
          {moment.device && (
            <p>
              {timeline.device} <Reference label={timeline.device} value={moment.device} full />
            </p>
          )}
          {moment.entries
            .filter((e) => e.destroyed)
            .map((e) => (
              <p key={e.id}>
                {timeline.erased} <Reference label={timeline.erased} value={e.id} full />
              </p>
            ))}
        </NativeDisclosure>
        {moment.entries.length > 0 && (
          <Button
            variant="outline"
            className="ui-control w-full justify-start"
            aria-expanded={inspect}
            onClick={() => inspectChange(!inspect)}
          >
            <ChevronRight aria-hidden className={inspect ? 'rotate-90' : ''} />
            {inspect ? 'Hide edits' : 'See what changed'}
          </Button>
        )}
        {inspect && <ChangeRecord view={view} moment={moment} past={past} />}
      </div>
      {restored && <p role="status">{timeline.success}</p>}
      <section>
        <h2 className="text-lg font-semibold">{timeline.differences}</h2>
        {differences.length ? list(differences) : <p className="mt-2 text-muted-foreground">{timeline.noChange}</p>}
      </section>
      {changes.length > 0 && (
        <footer className="grid gap-3 border-t pt-4">
          <p className="text-muted-foreground">{timeline.description}</p>
          <div className="flex flex-wrap gap-2">
            <Button className="ui-control-sm" disabled={!picked.length} onClick={() => review(picked)}>
              {timeline.restore} ({picked.length})
            </Button>
            {writable(view, profile) && (
              <Button className="ui-control-sm" variant="outline" onClick={() => review()}>
                {timeline.all}
              </Button>
            )}
          </div>
        </footer>
      )}
      {unchanged.length > 0 && (
        <NativeDisclosure
          label={timeline.same + ' · ' + unchanged.length}
          open={unchanged.some((row) => row.id === focus)}
        >
          {list(unchanged)}
        </NativeDisclosure>
      )}
      {preview && (
        <RestoreDialog
          view={view}
          request={preview}
          when={stamp(moment)}
          close={() => setPreview(undefined)}
          done={() => {
            setRestored(true);
            setSelected([]);
            setPreview(undefined);
          }}
        />
      )}
    </>
  );
}

export function History({ view, profile, devices }: { view: View; profile: string; devices: KnownDevice[] }) {
  const [id, setId] = useState<string>();
  const [filters, setFilters] = useState({ item: '', device: '', actor: '' });
  const [time, setTime] = useState('');
  const [pendingOnly, local] = useState(false);
  const partitioned = view.published && !!view.queued;
  const stream = partitioned ? (pendingOnly && !time ? 'pending' : 'accepted') : undefined;
  const client = useClient();
  const vault = view.directory.id;
  const [pages, setPages] = useState<number[]>([]);
  const [attempt, retry] = useState(0);
  const [results, setResults] = useState<{
    key: string;
    list: string;
    page: HistoryPage;
    choices: HistoryChoices;
    past?: Groups;
  }>();
  const [failed, setFailed] = useState(false);
  const before = pages.at(-1);
  const list = JSON.stringify([vault, view.directory.epoch, filters, time, stream, before]);
  const key = JSON.stringify([list, id]);
  useEffect(() => {
    let canceled = false;
    setFailed(false);
    async function read() {
      const [page, choices] = await Promise.all([
        client.history(vault, {
          ...filters,
          stream,
          selected: id,
          cutoff: time ? Date.parse(time) : undefined,
          before,
        }),
        client.choices(vault),
      ]);
      if (canceled) return;
      const moment = page.selected ?? page.moments[0];
      const past = moment ? group(await client.at(vault, moment.id)) : undefined;
      if (!canceled) setResults({ key, list, page, choices, past });
    }
    void read().catch(() => {
      if (!canceled) setFailed(true);
    });
    return () => {
      canceled = true;
    };
  }, [client, view, key, attempt]);
  const result = results?.list === list && !failed ? results : undefined;
  const choices = useMemo(() => {
    const item = choiceLabels(
      view.heads.filter((row) => !row.destroyed),
      (row) => row.item,
      (row) =>
        [row.value.title, kinds[row.value.kind], row.value.username, row.deleted && items.deleted]
          .filter(Boolean)
          .join(' · '),
    );
    const names = new Map(devices.map((d) => [d.id, d.name]));
    const device = choiceLabels(
      result?.choices.devices ?? [],
      (id) => id,
      (id) => names.get(id),
    );
    const actor = choiceLabels(
      result?.choices.actors ?? [],
      (id) => id,
      (id) => (id === profile ? 'This profile' : id === view.directory.owner ? 'Vault owner' : undefined),
    );
    return { item, device, actor };
  }, [view, devices, result, profile]);
  const moments = result?.page.moments ?? [];
  const moment = result?.page.selected ?? moments[0];
  const options = moment && !moments.some((m) => m.id === moment.id) ? [moment, ...moments] : moments;
  const activeFilters = [...Object.values(filters), time].filter(Boolean).length;
  const next = result?.page.next;
  function turn(stack: number[]) {
    setPages(stack);
    setId(undefined);
  }
  return (
    <article className="mx-auto grid min-w-0 max-w-6xl grid-cols-1 gap-5 px-5 py-6 sm:p-8">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{timeline.history}</h1>
        {!!view.total && (
          <Popover>
            <PopoverTrigger render={<Button variant="outline" />}>
              {timeline.filters}
              {activeFilters > 0 && ' · ' + activeFilters}
            </PopoverTrigger>
            <PopoverContent
              align="end"
              aria-label={timeline.filters}
              className="max-h-[min(80dvh,var(--available-height))] w-lg max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain"
            >
              <FormFields className="sm:grid-cols-2">
                {(['item', 'actor', 'device'] as const).map((field) => (
                  <ChoiceField
                    key={field}
                    label={timeline[field]}
                    value={filters[field]}
                    items={[
                      { value: '', label: timeline.any },
                      ...[...choices[field]].map(([value, label]) => ({ value, label })),
                    ]}
                    onValueChange={(value) => {
                      setPages([]);
                      setFilters({ ...filters, [field]: value });
                      setTime('');
                      setId(undefined);
                    }}
                  />
                ))}
                <Field
                  label={timeline.time}
                  type="datetime-local"
                  step="0.001"
                  hint={
                    view.published
                      ? 'Uses the time each change reached Sync. Pending changes stay separate.'
                      : 'Uses the time saved on this device.'
                  }
                  value={time}
                  onChange={(event) => {
                    setTime(event.target.value);
                    local(false);
                    turn([]);
                  }}
                />
              </FormFields>
            </PopoverContent>
          </Popover>
        )}
      </header>
      {partitioned && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="History source">
          <Button
            variant={stream === 'accepted' ? 'secondary' : 'ghost'}
            aria-pressed={stream === 'accepted'}
            onClick={() => {
              local(false);
              turn([]);
            }}
          >
            Synced history
          </Button>
          <Button
            variant={stream === 'pending' ? 'secondary' : 'ghost'}
            aria-pressed={stream === 'pending'}
            onClick={() => {
              local(true);
              setTime('');
              turn([]);
            }}
          >
            On this device · {view.queued}
          </Button>
        </div>
      )}
      {(!!pages.length || next !== undefined) && (
        <div className="flex items-center gap-2">
          <Button variant="outline" disabled={!pages.length} onClick={() => turn(pages.slice(0, -1))}>
            {items.previous}
          </Button>
          <span className="text-sm tabular-nums">{pages.length + 1}</span>
          <Button
            variant="outline"
            disabled={next === undefined}
            onClick={() => {
              if (next !== undefined) turn([...pages, next]);
            }}
          >
            {items.next}
          </Button>
        </div>
      )}
      {!result ? (
        <ReadStatus
          retry={
            failed
              ? () => {
                  turn([]);
                  retry((a) => a + 1);
                }
              : undefined
          }
        />
      ) : options.length ? (
        <div className="grid min-w-0 grid-cols-1 items-start gap-5 min-[1120px]:grid-cols-[17rem_minmax(0,1fr)] min-[1120px]:gap-8">
          <TimelinePicker
            options={options}
            selected={id ?? moment?.id}
            choose={(id) => {
              setId(id);
              setTime('');
            }}
          />
          <div className="grid min-w-0 grid-cols-1 gap-5">
            {result.key !== key ? (
              <ReadStatus />
            ) : moment && result.past ? (
              <Comparison
                key={moment.id + filters.item}
                view={view}
                profile={profile}
                past={result.past}
                moment={moment}
                focus={filters.item}
              />
            ) : (
              <p role="status">{timeline.before}</p>
            )}
          </div>
        </div>
      ) : (
        <p role="status">{view.total ? (time ? timeline.before : timeline.noMatches) : timeline.empty}</p>
      )}
    </article>
  );
}
