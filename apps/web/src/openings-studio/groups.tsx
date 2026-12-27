import { OPENING_REQUEST_LIMIT, openingPrice } from '@rezics/openings';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  action,
  activityLabel,
  Amount,
  Check,
  grid,
  heading,
  help,
  line,
  minor,
  money,
  section,
  span,
  Text,
  value,
  when,
} from '../openings/shared';
import { m } from '../paraglide/messages.js';
import { compatible, population, type Group, type Scenario } from './scenario';

const label = (index: number) => m.opening_lab_group({ n: String(index + 1) });

export function GroupEditor({
  scenario,
  index,
  changed,
  apply,
  cancel,
}: {
  scenario: Scenario;
  index: number;
  changed: () => void;
  apply: (next: Scenario) => void;
  cancel: () => void;
}) {
  const { groups, activities, windows, timezone } = scenario;
  const initial = groups[index];
  const [error, setError] = useState('');
  const matches = initial && compatible(scenario, initial);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const group: Group = {
      count: Number(value(data, 'count')),
      missed: Number(value(data, 'missed')),
      ceiling: minor(data, 'ceiling', scenario.exponent),
      ...(value(data, 'bid') ? { bid: minor(data, 'bid', scenario.exponent) } : {}),
      noticeHours: Number(value(data, 'noticeHours')),
      choices: activities.filter((a) => data.has(a.id)).map((a) => ({ activityId: a.id, version: a.version })),
      dates: windows.flatMap((w) => {
        const status = value(data, 'date' + w.id);
        return status === 'outside' ? [] : [{ windowId: w.id, available: status === 'yes' }];
      }),
    };
    if (!group.choices.length || !group.dates.length) return setError(m.opening_lab_review());
    if (!Number.isFinite(group.ceiling)) return setError(m.opening_invalid());
    if (group.bid !== undefined && !Number.isFinite(group.bid)) return setError(m.opening_invalid());
    if (group.bid !== undefined && group.bid > group.ceiling) return setError(m.opening_bid_cap());
    const next = initial ? groups.with(index, group) : [...groups, group];
    if (group.missed > group.count || population(next) > OPENING_REQUEST_LIMIT) return setError(m.opening_lab_limit());
    apply({ ...scenario, groups: next });
  }
  return (
    <form
      className="grid min-w-0 max-w-3xl gap-4"
      onSubmit={submit}
      onChange={() => {
        setError('');
        changed();
      }}
    >
      <h2 className={heading}>{initial ? label(index) : m.opening_lab_add_group()}</h2>
      <p className={help}>{m.opening_lab_unique()}</p>
      <div className={grid}>
        <Text
          name="count"
          label={m.opening_lab_count()}
          type="number"
          min={1}
          max={OPENING_REQUEST_LIMIT}
          defaultValue={initial?.count ?? 1}
        />
        <Amount
          name="ceiling"
          label={m.opening_ceiling()}
          unit={scenario}
          initial={initial?.ceiling ?? activities[0]!.price}
        />
        <Text
          name="noticeHours"
          label={m.opening_notice()}
          type="number"
          min={0}
          max={87600}
          defaultValue={initial?.noticeHours ?? 0}
        />
        <Text
          name="missed"
          label={m.opening_lab_missed()}
          type="number"
          min={0}
          max={OPENING_REQUEST_LIMIT}
          defaultValue={initial?.missed ?? 0}
        />
        <Amount
          name="bid"
          label={m.opening_lab_bid() + ' · ' + m.rfm_optional()}
          unit={scenario}
          required={false}
          initial={initial?.bid}
        />
        <p className={help}>{m.opening_lab_bid_help()}</p>
      </div>
      <div className="divide-y border-y">
        {activities.map((a) => (
          <Check key={a.id} name={a.id} defaultChecked={matches ? matches.includes(a) : activities.length === 1}>
            {activityLabel(activities, a)} · {money(scenario, a.price)}
          </Check>
        ))}
      </div>
      <h3 className="font-semibold">
        {m.opening_windows()} · {timezone}
      </h3>
      <div className={grid}>
        {windows.map((w) => {
          const date = initial?.dates.find((d) => d.windowId === w.id);
          return (
            <ChoiceField
              key={w.id}
              name={'date' + w.id}
              label={span(w, timezone)}
              wrap
              defaultValue={!initial || date?.available ? 'yes' : date ? 'no' : 'outside'}
              onValueChange={changed}
              items={[
                { value: 'yes', label: m.opening_lab_available() },
                { value: 'no', label: m.opening_lab_conflict() },
                { value: 'outside', label: m.opening_lab_outside() },
              ]}
            />
          );
        })}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className={line}>
        <Button className={action} type="submit">
          {m.editor_apply()}
        </Button>
        <Button className={action} variant="outline" type="button" onClick={cancel}>
          {m.action_cancel()}
        </Button>
        {initial && (
          <Button
            className={action + ' ms-auto'}
            type="button"
            variant="destructive"
            onClick={() => apply({ ...scenario, groups: groups.filter((_, i) => i !== index) })}
          >
            {m.condition_remove()}
          </Button>
        )}
      </div>
    </form>
  );
}

const pageSize = 10;

export function Groups({ scenario, edit }: { scenario: Scenario; edit: (index: number) => void }) {
  const { groups, timezone, windows } = scenario;
  const [page, setPage] = useState(0);
  const total = population(groups);
  const offset = Math.min(page, Math.max(0, Math.ceil(groups.length / pageSize) - 1)) * pageSize;
  return (
    <section className={section}>
      <div className={line + ' justify-between'}>
        <h2 className={heading}>
          {m.opening_lab_groups()} · {total} / {OPENING_REQUEST_LIMIT}
        </h2>
        <Button
          variant="outline"
          className={action}
          disabled={total >= OPENING_REQUEST_LIMIT}
          onClick={() => edit(groups.length)}
        >
          <Plus aria-hidden />
          {m.opening_lab_add_group()}
        </Button>
      </div>
      <p className={help}>{m.opening_lab_unique()}</p>
      <ul className="divide-y">
        {groups.slice(offset, offset + pageSize).map((g, i) => {
          const matches = compatible(scenario, g);
          const incomplete = !g.dates.length || !matches.length || matches.length !== g.choices.length;
          const group = label(offset + i);
          return (
            <li key={group} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 py-3 text-sm">
              <div className={line}>
                <strong>{group}</strong>
                <span>
                  {m.opening_lab_count()} · {g.count}
                </span>
                <span>
                  {m.opening_ceiling()} · {money(scenario, g.ceiling)}
                </span>
                {g.bid !== undefined && (
                  <span>
                    {m.opening_lab_bid()} · {money(scenario, g.bid)}
                  </span>
                )}
                {g.noticeHours > 0 && (
                  <span>
                    {m.opening_notice()} · {g.noticeHours}
                  </span>
                )}
                {g.missed > 0 && (
                  <span>
                    {m.opening_lab_missed()} · {g.missed}
                  </span>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="ui-touch-target"
                aria-label={m.library_collection_edit() + ' · ' + group}
                onClick={() => edit(offset + i)}
              >
                <Pencil aria-hidden />
              </Button>
              {incomplete && <p className="col-span-2 text-destructive">{m.opening_lab_review()}</p>}
              <p className="col-span-2">
                {matches
                  .map(
                    (a) =>
                      activityLabel(scenario.activities, a) +
                      (openingPrice(a, g) === null ? ' · ' + m.book_reader_step_unavailable() : ''),
                  )
                  .join(' / ')}
              </p>
              <p className={help + ' col-span-2'}>
                {g.dates
                  .map((d) => {
                    const w = windows.find((w) => w.id === d.windowId)!;
                    return when(w.start, timezone) + (d.available ? '' : ' (' + m.opening_lab_conflict() + ')');
                  })
                  .join(' · ')}
              </p>
            </li>
          );
        })}
      </ul>
      {groups.length > pageSize && (
        <div className={line + ' justify-between'}>
          <Button variant="outline" disabled={!offset} onClick={() => setPage(offset / pageSize - 1)}>
            {m.geography_previous()}
          </Button>
          <span>
            {offset + 1}–{Math.min(groups.length, offset + pageSize)} / {groups.length}
          </span>
          <Button
            variant="outline"
            disabled={offset + pageSize >= groups.length}
            onClick={() => setPage(offset / pageSize + 1)}
          >
            {m.geography_next()}
          </Button>
        </div>
      )}
    </section>
  );
}
