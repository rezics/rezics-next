import type { OpeningDefinition, OpeningVisibility } from '@rezics/openings';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { SubjectField } from '../subject/choice-field';
import { useSubjectLabels } from '../subject/public-labels';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import {
  action,
  Amount,
  Check,
  grid,
  heading,
  help,
  OpeningLink,
  instant,
  line,
  link,
  localInput,
  localZone,
  minor,
  section,
  Text,
  value,
  type Actions,
} from './shared';

type Original = { id: string; version: number; definition: OpeningDefinition; visibility: OpeningVisibility };

function fields<T extends { id: string }>(initial: T[]) {
  return initial.map((item) => ({ id: item.id, initial: item }));
}

function fresh<T>() {
  return { id: crypto.randomUUID(), initial: undefined as T | undefined };
}

function useRows<T extends { id: string }>(initial: T[] | undefined, required = false) {
  const [rows, setRows] = useState<{ id: string; initial: T | undefined }[]>(() =>
    initial ? fields(initial) : required ? [fresh<T>()] : [],
  );
  const [labels, setLabels] = useState<Record<string, string>>({});
  return {
    rows,
    labels,
    add: () => setRows([...rows, fresh<T>()]),
    remove: (id: string) => setRows(rows.filter((row) => row.id !== id)),
    name: (id: string, label: string) => setLabels({ ...labels, [id]: label }),
  };
}

export function Editor({
  original,
  draft,
  subjectId,
  send,
  locked,
}: Actions & { original?: Original; draft?: OpeningDefinition | undefined; subjectId?: string | undefined }) {
  const initial = original?.definition ?? draft;
  const [automatic, setAutomatic] = useState(!!original?.definition.automatic);
  const activities = useRows(initial?.activities, true);
  const resources = useRows(initial?.resources);
  const windows = useRows(initial?.windows);
  const [dirty, setDirty] = useState(!!draft);
  const changed = () => setDirty(true);
  const [problem, setProblem] = useState('');
  const [currency, setCurrency] = useState(initial?.currency ?? 'CNY');
  const [exponent, setExponent] = useState(initial?.exponent ?? 2);
  const unit = { currency, exponent };
  const timezone = initial?.timezone ?? localZone();
  const departure = useAuthoringDeparture(dirty, false, 'opening-terms');
  const description = useId();
  const labels = useSubjectLabels(
    activities.rows.flatMap(({ initial }) => (initial?.subjectId ? [initial.subjectId] : subjectId ? [subjectId] : [])),
  );
  const activityLabel = (index: number) => m.opening_activity({ n: String(index + 1) });
  const resourceLabel = (index: number) => m.opening_resource({ n: String(index + 1) });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const data = new FormData(event.currentTarget);
    const read = (key: string) => value(data, key);
    const amount = (key: string) => minor(data, key, exponent);
    const zone = read('timezone');
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
    } catch {
      setProblem(m.opening_zone());
      return;
    }
    const definition: OpeningDefinition = {
      title: read('title'),
      venue: read('venue'),
      timezone: zone,
      description: read('description'),
      currency,
      exponent,
      ...(read('region') ? { region: read('region') } : {}),
      ...(automatic
        ? { automatic: { pollHours: Number(read('pollHours')), confirmHours: Number(read('confirmHours')) } }
        : {}),
      activities: activities.rows.map(({ id }) => {
        const subjectId = read('subject' + id);
        return {
          id,
          title: read('title' + id),
          version: read('version' + id),
          room: read('room' + id),
          ...(subjectId ? { subjectId } : {}),
          min: Number(read('min' + id)),
          capacity: Number(read('capacity' + id)),
          price: amount('price' + id),
          cost: amount('cost' + id),
          requirements: resources.rows.flatMap(({ id: resourceId }) => {
            const units = Number(read(resourceId + id));
            return units ? [{ resourceId, units }] : [];
          }),
        };
      }),
      resources: resources.rows.map(({ id }) => ({
        id,
        name: read('name' + id),
        cost: amount('cost' + id),
        capacity: Number(read('capacity' + id)),
        available: data.has('available' + id),
      })),
      windows: windows.rows.map(({ id }) => ({
        id,
        start: instant(data, 'start' + id, zone),
        end: instant(data, 'end' + id, zone),
        cost: amount('cost' + id),
        available: data.has('available' + id),
        activityIds: data.getAll('activity' + id).map(String),
      })),
    };
    if (definition.activities.some((a) => a.min > a.capacity)) return setProblem(m.opening_limits());
    if (definition.windows.some((w) => !(w.start < w.end))) return setProblem(m.opening_bad_time());
    if (definition.windows.some((w) => !w.activityIds.length)) return setProblem(m.opening_choose());
    setProblem('');
    const visibility = read('visibility') === 'listed' ? 'listed' : 'unlisted';
    send(
      original
        ? { kind: 'revise', id: original.id, version: original.version, definition, visibility }
        : { kind: 'create', definition, visibility },
      departure.release,
    );
  }

  function remove(label: string, run: () => void) {
    return (
      <Button
        type="button"
        variant="ghost"
        aria-label={m.condition_remove() + ' · ' + label}
        onClick={() => {
          changed();
          run();
        }}
      >
        {m.condition_remove()}
      </Button>
    );
  }
  function add(label: string, run: () => void) {
    return (
      <Button
        type="button"
        variant="outline"
        className={action + ' justify-self-start'}
        onClick={() => {
          changed();
          run();
        }}
      >
        <Plus aria-hidden />
        {label}
      </Button>
    );
  }

  return (
    <form onChange={changed} onSubmit={submit} className="max-w-3xl">
      <fieldset disabled={locked} className="grid min-w-0 gap-3">
        <div className={line + ' justify-between'}>
          <PageHeading>{original ? m.opening_revise() : m.opening_create()}</PageHeading>
          {!original && (
            <OpeningLink className={link} search={{ edit: 'studio' }}>
              {m.opening_lab_launch()}
            </OpeningLink>
          )}
        </div>
        <div className={grid}>
          <Text label={m.collection_review_title()} name="title" maxLength={120} defaultValue={initial?.title} />
          <Text label={m.opening_venue()} name="venue" maxLength={160} defaultValue={initial?.venue} />
          <Text
            label={m.opening_region() + ' · ' + m.rfm_optional()}
            name="region"
            maxLength={100}
            required={false}
            defaultValue={initial?.region}
          />
        </div>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={description}>{m.collection_review_description()}</FieldLabel>
          <Textarea id={description} name="description" rows={2} maxLength={2000} defaultValue={initial?.description} />
        </Field>
        <div className={grid}>
          <Text label={m.opening_zone()} name="timezone" defaultValue={timezone} maxLength={80} />
          <ChoiceField
            label={m.collection_review_visibility()}
            name="visibility"
            disabled={locked}
            defaultValue={original?.visibility ?? 'unlisted'}
            onValueChange={changed}
            items={[
              { value: 'listed', label: m.opening_listed() },
              { value: 'unlisted', label: m.opening_unlisted() },
            ]}
          />
          <Text
            label={m.creator_sale_currency()}
            name="currency"
            value={currency}
            maxLength={3}
            pattern="[A-Z]{3}"
            readOnly={!!original}
            onChange={(event) => {
              const code = event.target.value.toUpperCase();
              setCurrency(code);
              if (/^[A-Z]{3}$/.test(code))
                setExponent(
                  Math.min(
                    3,
                    new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
                      .maximumFractionDigits ?? 2,
                  ),
                );
            }}
          />
          <ChoiceField
            label={m.opening_decimals()}
            disabled={locked || !!original}
            value={String(exponent)}
            onValueChange={(v) => {
              changed();
              setExponent(Number(v));
            }}
            items={['0', '1', '2', '3'].map((value) => ({ value, label: value }))}
          />
        </div>
        <section className={section}>
          <h2 className={heading}>{m.opening_resources()}</h2>
          <p className={help}>{m.opening_resource_help()}</p>
          {resources.rows.map(({ id, initial: r }, i) => (
            <div className="grid min-w-0 gap-3 bg-muted/40 p-3 rounded-xl" key={id}>
              <div className={line + ' justify-between'}>
                <h3 className="font-medium">{resourceLabel(i)}</h3>
                {remove(resourceLabel(i), () => resources.remove(id))}
              </div>
              <Text
                name={'name' + id}
                label={m.catalogue_create_label()}
                maxLength={100}
                defaultValue={r?.name}
                onChange={(e) => resources.name(id, e.target.value)}
              />
              <div className={grid}>
                <Text
                  label={m.opening_capacity()}
                  name={'capacity' + id}
                  type="number"
                  min={1}
                  max={2000}
                  defaultValue={r?.capacity ?? 1}
                />
                <Amount label={m.opening_activation()} name={'cost' + id} unit={unit} initial={r?.cost ?? 0} />
              </div>
              <Check name={'available' + id} defaultChecked={r?.available ?? true}>
                {m.economy_available()}
              </Check>
            </div>
          ))}
          {resources.rows.length < 24 && add(m.opening_add_resource(), resources.add)}
        </section>
        {activities.rows.map(({ id, initial: a }, i) => {
          const selected = a?.subjectId ?? (i === 0 ? subjectId : undefined);
          return (
            <section key={id} className={section}>
              <div className={line + ' justify-between'}>
                <h2 className={heading}>{activityLabel(i)}</h2>
                {activities.rows.length > 1 && remove(activityLabel(i), () => activities.remove(id))}
              </div>
              <Text
                name={'title' + id}
                label={m.collection_review_title()}
                maxLength={120}
                defaultValue={a?.title}
                onChange={(e) => activities.name(id, e.target.value)}
              />
              <CatalogueField
                id={id}
                selected={selected}
                label={selected && labels.get(selected)}
                changed={changed}
                locked={locked}
              />
              <div className={grid}>
                <Text
                  name={'version' + id}
                  label={m.definition_publication_version()}
                  maxLength={100}
                  defaultValue={a?.version}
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
              {resources.rows.length > 0 && <p className={help}>{m.opening_units()}</p>}
              <div className={grid}>
                {resources.rows.map(({ id: rid, initial: r }, j) => (
                  <Text
                    key={rid}
                    name={rid + id}
                    label={resources.labels[rid] || r?.name || resourceLabel(j)}
                    type="number"
                    min={0}
                    max={2000}
                    defaultValue={a?.requirements.find((req) => req.resourceId === rid)?.units ?? 0}
                  />
                ))}
              </div>
            </section>
          );
        })}
        {activities.rows.length < 6 && add(m.opening_add_activity(), activities.add)}
        <section className={section}>
          <h2 className={heading}>{m.opening_windows()}</h2>
          <p className={help}>{m.opening_windows_help()}</p>
          {windows.rows.map(({ id, initial: w }, i) => (
            <div className="grid min-w-0 gap-3 rounded-xl bg-muted/40 p-3" key={id}>
              <div className={line + ' justify-between'}>
                <h3 className="font-medium">{m.opening_window({ n: String(i + 1) })}</h3>
                {remove(m.opening_window({ n: String(i + 1) }), () => windows.remove(id))}
              </div>
              <div className={grid}>
                <Text
                  label={m.opening_start()}
                  type="datetime-local"
                  name={'start' + id}
                  defaultValue={localInput(w?.start, timezone)}
                />
                <Text
                  label={m.opening_end()}
                  type="datetime-local"
                  name={'end' + id}
                  defaultValue={localInput(w?.end, timezone)}
                />
              </div>
              {activities.rows.map(({ id: aid, initial: a }, j) => (
                <Check key={aid} name={'activity' + id} value={aid} defaultChecked={!w || w.activityIds.includes(aid)}>
                  {activityLabel(j)} · {activities.labels[aid] || a?.title}
                </Check>
              ))}
              <Amount label={m.opening_shift()} name={'cost' + id} unit={unit} initial={w?.cost ?? 0} />
              <Check name={'available' + id} defaultChecked={w?.available ?? true}>
                {m.economy_available()}
              </Check>
            </div>
          ))}
          {windows.rows.length < 16 && add(m.opening_add_window(), windows.add)}
        </section>
        <section className={section}>
          <Check
            checked={automatic}
            onCheckedChange={(checked) => {
              changed();
              setAutomatic(checked);
            }}
          >
            {m.opening_auto_enable()}
          </Check>
          <p className={help}>{m.opening_auto_help()}</p>
          {automatic && (
            <>
              <div className={grid}>
                <Text
                  type="number"
                  min={1}
                  max={336}
                  name="pollHours"
                  defaultValue={original?.definition.automatic?.pollHours ?? 48}
                  label={m.opening_auto_poll()}
                />
                <Text
                  type="number"
                  min={1}
                  max={336}
                  name="confirmHours"
                  defaultValue={original?.definition.automatic?.confirmHours ?? 24}
                  label={m.opening_auto_confirm()}
                />
              </div>
              <p className={help}>{m.opening_auto_window()}</p>
            </>
          )}
        </section>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <div className={line}>
          <Button type="submit" className={action}>
            {original ? m.book_count_save() : m.opening_create()}
          </Button>
          <OpeningLink className={link} search={original ? { id: original.id } : subjectId ? { subjectId } : {}}>
            {m.action_cancel()}
          </OpeningLink>
        </div>
      </fieldset>
    </form>
  );
}

// SubjectField enforces a committed selection whenever it has a form name.
function CatalogueField({
  id,
  selected,
  label,
  changed,
  locked,
}: {
  id: string;
  selected: string | undefined;
  label: string | undefined;
  changed: () => void;
  locked: boolean;
}) {
  const [enabled, setEnabled] = useState(!!selected);
  return (
    <div className="grid min-w-0 gap-2">
      <Check
        checked={enabled}
        onCheckedChange={(next) => {
          changed();
          setEnabled(next);
        }}
      >
        {m.opening_catalogue()}
      </Check>
      {enabled && (
        <SubjectField
          label={m.home_card_kind_subject()}
          name={'subject' + id}
          disabled={locked}
          onSelect={changed}
          {...(selected ? { initial: { id: selected, label: label ?? selected } } : {})}
        />
      )}
    </div>
  );
}
