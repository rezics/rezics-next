import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  action,
  Amount,
  Check,
  grid,
  heading,
  help,
  instant,
  line,
  localInput,
  localZone,
  minor,
  section,
  Text,
  value,
} from '../openings/shared';
import { m } from '../paraglide/messages.js';
import { validScenario, type Scenario } from './scenario';

function rows<T extends { id: string }>(items?: T[]) {
  return (items ?? [undefined]).map((initial) => ({ id: initial?.id ?? crypto.randomUUID(), initial }));
}

type Props = {
  initial: Scenario | undefined;
  changed: () => void;
  cancel: () => void;
  apply: (scenario: Scenario) => void;
};

export function SupplyEditor({ initial, changed, cancel, apply }: Props) {
  const [activities, setActivities] = useState(() => rows(initial?.activities));
  const [dates, setDates] = useState(() => rows(initial?.windows));
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [currency, setCurrency] = useState(initial?.currency ?? 'CNY');
  const [exponent, setExponent] = useState(initial?.exponent ?? 2);
  const [error, setError] = useState('');
  const [at] = useState(() => initial?.at ?? Date.now());
  const unit = { currency, exponent };
  const timezone = initial?.timezone ?? localZone();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const read = (key: string) => value(data, key);
    const amount = (key: string) => minor(data, key, exponent);
    const zone = read('timezone');
    const region = read('region');
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
    } catch {
      return setError(m.opening_zone());
    }
    const scenario: Scenario = {
      format: 'rezics-opening-scenario/1',
      title: read('title'),
      venue: read('venue'),
      ...(region ? { region } : {}),
      at: instant(data, 'at', zone),
      timezone: zone,
      currency,
      exponent,
      activities: activities.map(({ id }) => ({
        id,
        title: read('title' + id),
        room: read('room' + id),
        version: read('version' + id),
        price: amount('price' + id),
        cost: amount('cost' + id),
        min: Number(read('min' + id)),
        capacity: Number(read('capacity' + id)),
        authorized: data.has('authorized' + id),
        ready: data.has('ready' + id),
      })),
      windows: dates.map(({ id }) => ({
        id,
        start: instant(data, 'start' + id, zone),
        end: instant(data, 'end' + id, zone),
        cost: amount('shift' + id),
        available: data.has('available' + id),
        activityIds: data.getAll('activity' + id).map(String),
      })),
      groups: (initial?.groups ?? []).map((group) => ({
        ...group,
        choices: group.choices.filter((c) => activities.some((row) => row.id === c.activityId)),
        dates: group.dates.filter((d) => dates.some((row) => row.id === d.windowId)),
      })),
    };
    if (!Number.isFinite(scenario.at) || scenario.windows.some((w) => !(w.start < w.end)))
      return setError(m.opening_bad_time());
    if (scenario.windows.some((w) => !w.activityIds.length)) return setError(m.opening_choose());
    if (scenario.activities.some((a) => a.min > a.capacity)) return setError(m.opening_limits());
    if (!validScenario(scenario)) return setError(m.opening_invalid());
    apply(scenario);
  }

  function remove(label: string, run: () => void) {
    return (
      <Button
        type="button"
        variant="ghost"
        className={action}
        onClick={() => {
          changed();
          run();
        }}
        aria-label={m.bd_names_remove({ name: label })}
      >
        <Trash2 aria-hidden />
        {m.condition_remove()}
      </Button>
    );
  }
  return (
    <form onSubmit={submit} onChange={changed} className="grid min-w-0 gap-4">
      <h2 className={heading}>{initial ? m.opening_lab_supply() : m.opening_lab_new()}</h2>
      <div className={grid}>
        <Text name="title" label={m.collection_review_title()} maxLength={120} defaultValue={initial?.title} />
        <Text name="venue" label={m.opening_venue()} maxLength={160} defaultValue={initial?.venue} />
        <Text
          name="region"
          label={m.opening_region() + ' · ' + m.rfm_optional()}
          maxLength={100}
          required={false}
          defaultValue={initial?.region}
        />
        <Text name="timezone" label={m.opening_zone()} maxLength={80} defaultValue={timezone} />
        <Text name="at" label={m.opening_lab_at()} type="datetime-local" defaultValue={localInput(at, timezone)} />
        {!initial && (
          <>
            <Text
              name="currency"
              label={m.creator_sale_currency()}
              value={currency}
              maxLength={3}
              pattern="[A-Z]{3}"
              onChange={(e) => {
                const code = e.target.value.toUpperCase();
                setCurrency(code);
                if (/^[A-Z]{3}$/.test(code)) {
                  const digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
                    .maximumFractionDigits;
                  setExponent(Math.min(3, digits ?? 2));
                }
              }}
            />
            <ChoiceField
              label={m.opening_decimals()}
              value={String(exponent)}
              onValueChange={(v) => {
                changed();
                setExponent(Number(v));
              }}
              items={['0', '1', '2', '3'].map((value) => ({ value, label: value }))}
            />
          </>
        )}
      </div>
      <div className="grid min-w-0 items-start gap-5 @3xl:grid-cols-2">
        {activities.map(({ id, initial: a }, i) => {
          const label = m.opening_activity({ n: String(i + 1) });
          const title = titles[id] ?? a?.title;
          const version = versions[id] ?? a?.version;
          const original = title === a?.title && version === a?.version;
          return (
            <section key={id} className={section}>
              <div className={line + ' justify-between'}>
                <h3 className={heading}>{label}</h3>
                {activities.length > 1 && remove(label, () => setActivities(activities.filter((row) => row.id !== id)))}
              </div>
              <Text
                name={'title' + id}
                label={m.collection_review_title()}
                maxLength={120}
                defaultValue={a?.title}
                onChange={(e) => setTitles({ ...titles, [id]: e.target.value })}
              />
              <div className={grid}>
                <Text
                  name={'version' + id}
                  label={m.definition_publication_version()}
                  maxLength={100}
                  defaultValue={a?.version}
                  onChange={(e) => setVersions({ ...versions, [id]: e.target.value })}
                />
                <Text name={'room' + id} label={m.opening_room()} maxLength={80} defaultValue={a?.room} />
                <Text
                  name={'min' + id}
                  label={m.opening_min()}
                  type="number"
                  min={1}
                  max={2000}
                  defaultValue={a?.min ?? 1}
                />
                <Text
                  name={'capacity' + id}
                  label={m.opening_capacity()}
                  type="number"
                  min={1}
                  max={2000}
                  defaultValue={a?.capacity}
                />
                <Amount name={'price' + id} label={m.opening_price()} unit={unit} initial={a?.price} />
                <Amount name={'cost' + id} label={m.opening_cost()} unit={unit} initial={a?.cost ?? 0} />
              </div>
              <div key={JSON.stringify([title, version])}>
                <Check name={'authorized' + id} defaultChecked={original && !!a?.authorized}>
                  {m.opening_lab_authorized()}
                </Check>
                <Check name={'ready' + id} defaultChecked={original && !!a?.ready}>
                  {m.opening_lab_ready()}
                </Check>
              </div>
            </section>
          );
        })}
      </div>
      {activities.length < 6 && (
        <Button
          variant="outline"
          type="button"
          className={action + ' justify-self-start'}
          onClick={() => {
            changed();
            setActivities([...activities, { id: crypto.randomUUID(), initial: undefined }]);
          }}
        >
          <Plus aria-hidden />
          {m.opening_add_activity()}
        </Button>
      )}
      <section className={section}>
        <h3 className={heading}>{m.opening_windows()}</h3>
        <p className={help}>
          {m.opening_lab_dates_help()} {m.opening_lab_once()}
        </p>
        {dates.map(({ id, initial: w }, i) => {
          const label = m.opening_window({ n: String(i + 1) });
          return (
            <div key={id} className="grid min-w-0 gap-3 border-t py-3">
              <div className={line + ' justify-between'}>
                <h4 className="font-medium">{label}</h4>
                {dates.length > 1 && remove(label, () => setDates(dates.filter((row) => row.id !== id)))}
              </div>
              <div className="grid min-w-0 gap-3 @3xl:grid-cols-3">
                <Text
                  type="datetime-local"
                  name={'start' + id}
                  label={m.opening_start()}
                  defaultValue={localInput(w?.start, timezone)}
                />
                <Text
                  type="datetime-local"
                  name={'end' + id}
                  label={m.opening_end()}
                  defaultValue={localInput(w?.end, timezone)}
                />
                <Amount name={'shift' + id} label={m.opening_shift()} unit={unit} initial={w?.cost ?? 0} />
              </div>
              <div className="grid min-w-0 gap-x-4 @xl:grid-cols-2">
                <Check name={'available' + id} defaultChecked={w?.available ?? true}>
                  {m.economy_available()}
                </Check>
                {activities.map(({ id: aid, initial: a }, j) => (
                  <Check
                    key={aid}
                    name={'activity' + id}
                    value={aid}
                    defaultChecked={!w || w.activityIds.includes(aid)}
                  >
                    {[m.opening_activity({ n: String(j + 1) }), titles[aid] ?? a?.title].filter(Boolean).join(' · ')}
                  </Check>
                ))}
              </div>
            </div>
          );
        })}
        {dates.length < 16 && (
          <Button
            variant="outline"
            className={action + ' justify-self-start'}
            type="button"
            onClick={() => {
              changed();
              setDates([...dates, { id: crypto.randomUUID(), initial: undefined }]);
            }}
          >
            <Plus aria-hidden />
            {m.opening_add_window()}
          </Button>
        )}
      </section>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className={line}>
        <Button type="submit" className={action}>
          {m.editor_apply()}
        </Button>
        <Button type="button" variant="outline" className={action} onClick={cancel}>
          {m.action_cancel()}
        </Button>
      </div>
    </form>
  );
}
