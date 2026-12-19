import { useMemo, useState } from 'react';
import type { Entry, KnownDevice, Moment, View } from '@rezics/vault';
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
  return before.length === after.length && before.every((row) => after.some((e) => e.id === row.id))
    ? timeline.same
    : timeline.change;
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
  if (a.secret !== b.secret) labels.push(items.secret);
  if (a.notes !== b.notes) labels.push(items.notes);
  if (a.folder !== b.folder) labels.push(items.folder);
  if (a.file?.name !== b.file?.name || a.file?.type !== b.file?.type || a.file?.data !== b.file?.data)
    labels.push(kinds.attachment);
  for (const key of ['fields', 'tags', 'links', 'spent', 'otp'] as const) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) labels.push(items[key]);
  }
  return labels;
}

type Preview = { expected: string[]; items?: string[] };
function Comparison({ view, moment, profile, focus }: { view: View; moment: Moment; profile: string; focus: string }) {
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
  const past = useMemo(() => group(client.at(view.directory.id, moment.id)), [client, view, moment]);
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
  function review(ids?: string[]) {
    setRestored(false);
    setPreview({ items: ids, expected: view.heads.map((row) => row.id) });
  }
  return (
    <>
      <NativeDisclosure label={stamp(moment)}>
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
      {changes.length ? (
        <div className="flex flex-wrap gap-2">
          <Button disabled={!picked.length} onClick={() => review(picked)}>
            {timeline.restore} ({picked.length})
          </Button>
          {writable(view, profile) && (
            <Button variant="outline" onClick={() => review()}>
              {timeline.all}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">{timeline.noChange}</p>
      )}
      <ul className="divide-y">
        {rows.map(({ id, first, change, actionable }) => (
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
                  <span>
                    {first.value.title}
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {change}
                      {first.deleted && ' · ' + items.deleted}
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
              <>
                {change === timeline.change && (
                  <p className="text-xs">{changedFields(past, current, id).join(' · ')}</p>
                )}
                <FormFields className="gap-6 rounded-xl bg-muted/50 p-4">
                  <Versions view={view} groups={past} id={id} historical owner={owner} />
                  <Versions view={view} groups={current} id={id} historical={false} owner={owner} />
                </FormFields>
              </>
            )}
          </li>
        ))}
      </ul>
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
  const [filters, setFilters] = useState({ item: '', device: '', actor: '' });
  const [time, setTime] = useState('');
  const choices = useMemo(() => {
    const item = new Map<string, string>(),
      device = new Map<string, string>(),
      actor = new Map<string, string>();
    const names = new Map(devices.map((d) => [d.id, d.name]));
    for (const m of view.history) {
      if (m.device)
        device.set(
          m.device,
          [m.actor === profile ? names.get(m.device) : undefined, m.device].filter(Boolean).join(' · '),
        );
      actor.set(m.actor, m.actor);
      for (const row of m.entries)
        if (!row.destroyed) {
          item.set(
            row.item,
            row.value.title + (row.deleted ? ' · ' + items.deleted : '') + ' · ' + row.item.slice(0, 8),
          );
        }
    }
    return { item, device, actor };
  }, [view, devices, profile]);
  const moments = useMemo(
    () =>
      view.history
        .filter(
          (m) =>
            (!filters.actor || m.actor === filters.actor) &&
            (!filters.device || m.device === filters.device) &&
            (!filters.item || m.entries.some((row) => row.item === filters.item)),
        )
        .reverse(),
    [view, filters],
  );
  // Pending commits acquire their server timestamp on sync. Re-evaluate a time selection
  // against every new timeline, keeping an explicit commit selection pinned by identity.
  const cutoff = Date.parse(time);
  const moment = time
    ? moments.find((m) => Date.parse(m.recorded) <= cutoff)
    : id === undefined
      ? moments[0]
      : moments.find((m) => m.id === id);
  return (
    <article className="mx-auto grid max-w-4xl gap-5 px-5 py-6 sm:p-8">
      <header className="grid gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{timeline.history}</h1>
        <p className="text-muted-foreground">{timeline.description}</p>
      </header>
      {!!view.history.length && (
        <FormFields className="sm:grid-cols-3">
          {(['item', 'actor', 'device'] as const).map((field) => (
            <Label key={field} className="grid min-w-0 gap-2">
              {timeline[field]}
              <NativeSelect
                className="w-full"
                value={filters[field]}
                onChange={(event) => {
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
        </FormFields>
      )}
      {moments.length ? (
        <>
          <FormFields>
            <Label className="grid gap-2">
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
                {moments.map((m) => (
                  <option value={m.id} key={m.id}>
                    {stamp(m)} · {m.id.slice(0, 8)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
            <Field
              label={timeline.time}
              type="datetime-local"
              step="0.001"
              value={time}
              onChange={(event) => {
                setTime(event.target.value);
                setId(undefined);
              }}
            />
          </FormFields>
          {moment ? (
            <Comparison
              key={moment.id + filters.item}
              view={view}
              profile={profile}
              moment={moment}
              focus={filters.item}
            />
          ) : (
            <p role="status">{timeline.before}</p>
          )}
        </>
      ) : (
        <p role="status">{view.history.length ? timeline.noMatches : timeline.empty}</p>
      )}
    </article>
  );
}
