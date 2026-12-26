import { useEffect, useMemo, useState } from 'react';
import type { Entry, HistoryPage, HistoryChoices, KnownDevice, Moment, View } from '@rezics/vault';
import { restorable } from '@rezics/vault/view';
import { FormActions, FormFields } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { date, Failure, Field, kinds, Prompt, useClient, useTask } from './ui';
import { group, writable, type Groups } from './model';
import { Destroy } from './access';
import { useEntries, ReadStatus } from './entries';
import { Fields } from './details';
import { access, items, timeline } from './messages';

function stamp(moment: Moment) {
  return (moment.seq === null ? timeline.local : '#' + moment.seq) + ' · ' + date(moment.recorded);
}

function Versions({
  view,
  groups,
  id,
  historical,
  owner,
}: {
  view: View;
  groups: Groups;
  id: string;
  historical: boolean;
  owner: boolean;
}) {
  const rows = groups.get(id);
  return (
    <div className="grid min-w-0 content-start gap-4">
      <h3 className="text-xs text-muted-foreground">{historical ? timeline.selected : timeline.current}</h3>
      {!rows && <p>{timeline.none}</p>}
      {rows?.map((row) => (
        <section key={row.id} className="grid min-w-0 gap-3">
          <h4 className="font-semibold">{row.value.title}</h4>
          <p>
            {kinds[row.value.kind]} · {row.deleted ? items.deleted : items.existing}
          </p>
          <Fields view={view} groups={groups} row={row} historical />
          <p className="text-xs text-muted-foreground">
            {items.revision} · {row.id}
          </p>
          {row.restoredFrom && (
            <p className="text-xs text-muted-foreground">
              {timeline.restoredFrom} · {row.restoredFrom}
            </p>
          )}
          {owner && historical && !row.redacted && !view.heads.some((e) => e.id === row.id) && (
            <Destroy view={view} kind="revision" target={row.id} name={row.value.title} />
          )}
        </section>
      ))}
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
  if (a.file?.name !== b.file?.name || a.file?.type !== b.file?.type || a.file?.id !== b.file?.id)
    labels.push(kinds.attachment);
  for (const key of ['fields', 'links', 'spent', 'otp'] as const) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) labels.push(items[key]);
  }
  return labels;
}

function VersionsPanel({
  view,
  past,
  current,
  id,
  owner,
  changed,
}: {
  view: View;
  past: Groups;
  current: Groups;
  id: string;
  owner: boolean;
  changed: boolean;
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
  return (
    <>
      {changed && <p className="text-xs">{changedFields(before, now, id).join(' · ')}</p>}
      <FormFields className="gap-6 rounded-xl bg-muted/50 p-4">
        <Versions view={view} groups={before} id={id} historical owner={owner} />
        <Versions view={view} groups={now} id={id} historical={false} owner={owner} />
      </FormFields>
    </>
  );
}

type Preview = { expected: string[]; items?: string[] };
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
  const client = useClient();
  const [selected, setSelected] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(focus);
  const [preview, setPreview] = useState<Preview>();
  const stale =
    preview &&
    (preview.expected.length !== view.heads.length || view.heads.some((head) => !preview.expected.includes(head.id)));
  const [restored, setRestored] = useState(false);
  const { pending, error, run } = useTask();
  const owner = view.directory.owner === profile;

  const current = useMemo(() => group(view.heads), [view]);
  const rows = [...new Set([...past.keys(), ...current.keys()])].map((id) => {
    const before = past.get(id);
    const after = current.get(id);
    const first = (before ?? after)![0]!;
    const eligible = restorable(view, profile, id, before, after);
    const change = eligible ? difference(before, after) : timeline.unavailable;
    const actionable = eligible && change !== timeline.same && (!!before || !!after?.some((e) => !e.deleted));
    return { id, first, change, actionable };
  });
  if (focus) rows.sort((a, b) => Number(b.id === focus) - Number(a.id === focus));
  const changes = rows.filter((row) => row.actionable);
  const picked = changes.filter(({ id }) => selected.includes(id) && writable(view, profile, id)).map(({ id }) => id);
  const differences = rows.filter((row) => row.change !== timeline.same);
  const unchanged = rows.filter((row) => row.change === timeline.same);
  function list(entries: typeof rows) {
    return (
      <ul className="divide-y">
        {entries.map(({ id, first, change, actionable }) => (
          <li key={id} className="grid gap-4 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <Label className="min-h-10 leading-snug">
                  {actionable && writable(view, profile, id) && (
                    <Checkbox
                      checked={picked.includes(id)}
                      aria-label={timeline.select + ' ' + first.value.title}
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
                    </span>
                  </span>
                </Label>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                aria-expanded={expanded === id}
                onClick={() => setExpanded(expanded === id ? '' : id)}
              >
                {expanded === id ? timeline.hide : timeline.compare}
              </Button>
            </div>
            {expanded === id && (
              <VersionsPanel
                view={view}
                id={id}
                past={past}
                current={current}
                owner={owner}
                changed={change !== timeline.same && change !== timeline.unavailable && past.has(id) && current.has(id)}
              />
            )}
          </li>
        ))}
      </ul>
    );
  }
  function review(ids?: string[]) {
    setRestored(false);
    setPreview({ items: ids, expected: view.heads.map((row) => row.id) });
  }
  return (
    <>
      <NativeDisclosure label={timeline.details}>
        <p>
          {timeline.id} · {moment.id}
        </p>
        <p>
          {timeline.created} · {date(moment.created)}
        </p>
        <p>
          {timeline.actor} · {moment.actor}
        </p>
        {moment.device && (
          <p>
            {timeline.device} · {moment.device}
          </p>
        )}
        {moment.entries
          .filter((e) => e.destroyed)
          .map((e) => (
            <p key={e.id}>
              {timeline.erased} · {e.id}
            </p>
          ))}
      </NativeDisclosure>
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
        <Prompt
          title={preview.items ? timeline.restore : timeline.all}
          description={timeline.confirm}
          close={() => setPreview(undefined)}
        >
          <div className="grid gap-4">
            <strong>{stamp(moment)}</strong>
            <ul className="list-inside list-disc">
              {changes
                .filter(({ id }) => !preview.items || preview.items.includes(id))
                .map(({ id, first, change }) => (
                  <li key={id}>
                    {first.value.title} · {change}
                  </li>
                ))}
            </ul>
            <Failure message={stale ? access.targetChanged : error} />
            <FormActions>
              <Button
                disabled={pending || stale}
                onClick={() =>
                  run(async () => {
                    await client.restore(view.directory.id, moment.id, preview.expected, preview.items);
                    setRestored(true);
                    setSelected([]);
                    setPreview(undefined);
                  })
                }
              >
                {preview.items ? timeline.restore : timeline.all}
              </Button>
            </FormActions>
          </div>
        </Prompt>
      )}
    </>
  );
}

export function History({ view, profile, devices }: { view: View; profile: string; devices: KnownDevice[] }) {
  const [id, setId] = useState<string>();
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({ item: '', device: '', actor: '' });
  const [time, setTime] = useState('');
  const client = useClient();
  const vault = view.directory.id;
  const [pages, setPages] = useState<number[]>([]);
  const [attempt, retry] = useState(0);
  const [results, setResults] = useState<{ key: string; page: HistoryPage; choices: HistoryChoices; past?: Groups }>();
  const [failed, setFailed] = useState(false);
  const before = pages.at(-1);
  const key = JSON.stringify([vault, view.directory.epoch, filters, time, id, before]);
  useEffect(() => {
    let canceled = false;
    setFailed(false);
    async function read() {
      const [page, choices] = await Promise.all([
        client.history(vault, { ...filters, selected: id, cutoff: time ? Date.parse(time) : undefined, before }),
        client.choices(vault),
      ]);
      if (canceled) return;
      const moment = page.selected ?? page.moments[0];
      const past = moment ? group(await client.at(vault, moment.id)) : undefined;
      if (!canceled) setResults({ key, page, choices, past });
    }
    void read().catch(() => {
      if (!canceled) setFailed(true);
    });
    return () => {
      canceled = true;
    };
  }, [client, view, key, attempt]);
  const result = results?.key === key && !failed ? results : undefined;
  const choices = useMemo(() => {
    const item = new Map<string, string>(),
      device = new Map<string, string>(),
      actor = new Map<string, string>();
    for (const row of view.heads)
      if (!row.destroyed)
        item.set(row.item, row.value.title + (row.deleted ? ' · ' + items.deleted : '') + ' · ' + row.item.slice(0, 8));
    const names = new Map(devices.map((d) => [d.id, d.name]));
    for (const d of result?.choices.devices ?? []) device.set(d, [names.get(d), d].filter(Boolean).join(' · '));
    for (const a of result?.choices.actors ?? []) actor.set(a, a);
    return { item, device, actor };
  }, [view, devices, result]);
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
    <article className="mx-auto grid max-w-4xl gap-5 px-5 py-6 sm:p-8">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{timeline.history}</h1>
        {!!view.total && (
          <Button variant="outline" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
            {timeline.filters}
            {activeFilters > 0 && ' · ' + activeFilters}
          </Button>
        )}
      </header>
      {!!view.total && showFilters && (
        <FormFields className="sm:grid-cols-2">
          {(['item', 'actor', 'device'] as const).map((field) => (
            <Label key={field} className="grid min-w-0 gap-2">
              {timeline[field]}
              <NativeSelect
                className="w-full"
                value={filters[field]}
                onChange={(event) => {
                  setPages([]);
                  setFilters({ ...filters, [field]: event.target.value });
                  setTime('');
                  setId(undefined);
                }}
              >
                <option value="">{timeline.any}</option>
                {[...choices[field]].map(([value, title]) => (
                  <option key={value} value={value}>
                    {title}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          ))}
          <Field
            label={timeline.time}
            type="datetime-local"
            step="0.001"
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              turn([]);
            }}
          />
        </FormFields>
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
        <>
          <FormFields>
            <Label className="grid min-w-0 gap-2">
              {timeline.commit}
              <NativeSelect
                className="w-full"
                value={moment?.id ?? ''}
                onChange={(event) => {
                  setId(event.target.value);
                  setTime('');
                }}
              >
                {!moment && (
                  <option value="" disabled>
                    —
                  </option>
                )}
                {options.map((m) => (
                  <option value={m.id} key={m.id}>
                    {stamp(m)} · {m.id.slice(0, 8)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          </FormFields>
          {moment && result.past ? (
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
        </>
      ) : (
        <p role="status">{view.total ? (time ? timeline.before : timeline.noMatches) : timeline.empty}</p>
      )}
    </article>
  );
}
