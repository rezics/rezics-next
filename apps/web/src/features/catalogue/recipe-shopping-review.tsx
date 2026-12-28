import { useShoppingChoice } from './recipe-shopping-departure';
import { useRef, useState } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { dishKey, dishLabel, displayMeasure, exactUnit, type Dish, type ShoppingLine } from './recipe-shopping';
import {
  changeServingCount,
  combineLines,
  groupNames,
  shoppingGroups,
  totalAmount,
  type Contribution,
} from './recipe-shopping-totals';
import { validServings } from './recipe-versions';

type ListProps = { dishes: Dish[]; locale: string };

export function DishName({ item, locale, dishes }: ListProps & { item: Dish }) {
  const o = { locale: locale as never };
  return (
    <div className="min-w-0 grow basis-64">
      <h4 className="font-semibold">
        <bdi>{dishLabel(item, locale)}</bdi>
      </h4>
      <p className="text-sm text-muted-foreground">
        {m.recipe_adapt_revision({ revision: item.revision }, o)}
        {item.base && ' · ' + m.recipe_cook_base({ count: item.base }, o)}
        {dishes.some((other) => other.recipe !== item.recipe && other.title === item.title) && (
          <bdi className="block">{item.recipe}</bdi>
        )}
      </p>
      {item.partial && <p className="text-sm font-medium">{m.recipe_cook_partial({}, o)}</p>}
    </div>
  );
}

export function LineInfo({ item, row, locale }: Contribution & { locale: string }) {
  const o = { locale: locale as never };
  const { amount, original } = displayMeasure(item, row);
  return (
    <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4 sm:grid sm:grid-cols-2">
      <span>
        <span className="me-2 text-sm text-muted-foreground tabular-nums">#{row.position}</span>
        <bdi className={row.bought ? 'line-through' : 'font-medium'}>
          {row.name || m.candidate_value_unavailable({}, o)}
        </bdi>
        {row.details && <bdi className="block whitespace-pre-wrap text-sm text-muted-foreground">{row.details}</bdi>}
      </span>
      <span className="min-w-0 tabular-nums">
        <bdi className="font-semibold">{amount || original}</bdi>
        {(amount || item.servings !== item.base) && (
          <span className="block text-sm text-muted-foreground">
            {m.recipe_cook_original({}, o)} {amount && <bdi>{original}</bdi>}
          </span>
        )}
      </span>
    </span>
  );
}

function Breakdown({ members, dishes, locale }: ListProps & { members: Contribution[] }) {
  return (
    <ul className="divide-y">
      {members.map(({ item, row }, index) => (
        <li key={dishKey(item) + row.statement} className="space-y-1 py-2">
          {members[index - 1]?.item !== item && <DishName item={item} dishes={dishes} locale={locale} />}
          <LineInfo item={item} row={row} locale={locale} />
        </li>
      ))}
    </ul>
  );
}

function Summary({ members }: { members: Contribution[] }) {
  return (
    <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4 font-semibold tabular-nums sm:grid sm:grid-cols-2">
      <bdi>{groupNames(members)}</bdi>
      <bdi>{totalAmount(members)}</bdi>
    </span>
  );
}

export function ShoppingTotal({
  members,
  locale,
  dishes,
  toggle,
  split,
  opening,
}: ListProps & {
  members: Contribution[];
  toggle: () => void;
  split: () => void;
  opening: boolean;
}) {
  const o = { locale: locale as never };
  const { bought, group } = members[0]!.row;
  const notes = [...new Set(members.map(({ row }) => row.details).filter(Boolean))];
  return (
    <div className="border-y py-1">
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
        <Checkbox className="mt-1 size-5" checked={bought} disabled={opening} onCheckedChange={toggle} />
        <span className="min-w-0 flex-1">
          <span className={bought ? 'line-through' : ''}>
            <Summary members={members} />
          </span>
          {notes.length > 0 && (
            <bdi className="block whitespace-pre-wrap text-sm text-muted-foreground">{notes.join(' · ')}</bdi>
          )}
        </span>
      </label>
      <NativeDisclosure
        className="ms-8"
        label={
          m.recipe_total_label({ number: group }, o) + ' · ' + m.recipe_total_sources({ count: members.length }, o)
        }
      >
        <Breakdown dishes={dishes} members={members} locale={locale} />
        <Button type="button" className="ui-control" variant="outline" disabled={opening} onClick={split}>
          {m.recipe_total_split({}, o)}
        </Button>
      </NativeDisclosure>
    </div>
  );
}

type ReviewProps = ListProps & { apply: (items: Dish[]) => void; cancel: () => void };

export function CombineReview({ dishes, locale, apply, cancel, units }: ReviewProps & { units: Set<string> }) {
  const o = { locale: locale as never };
  const [selected, setSelected] = useState(new Set<ShoppingLine>());
  const step = useRef<HTMLHeadingElement>(null);
  useShoppingChoice(selected.size > 0);
  const [review, setReview] = useState(false);
  const members = dishes.flatMap((item) => item.lines.filter((row) => selected.has(row)).map((row) => ({ item, row })));
  const unit = members.length ? exactUnit(members[0]!.row) : undefined;
  return (
    <div className="space-y-3">
      <h4 className="scroll-mt-20 font-semibold" ref={step} tabIndex={-1}>
        {review ? m.recipe_total_review({}, o) : m.recipe_total_choose({}, o)}
      </h4>
      <p className="text-sm">{review ? m.recipe_total_check({}, o) : m.recipe_total_help({}, o)}</p>
      {review ? (
        <>
          <div className="border-y py-3 text-lg">
            <Summary members={members} />
          </div>
          <Breakdown dishes={dishes} locale={locale} members={members} />
        </>
      ) : (
        dishes.map((item) => {
          const rows = item.lines.filter((row) => !row.group && !row.bought);
          if (!rows.length) return null;
          return (
            <section key={dishKey(item)} className="space-y-1">
              <DishName item={item} dishes={dishes} locale={locale} />
              <ul className="divide-y border-y">
                {rows.map((row) => {
                  const available = exactUnit(row);
                  const disabled = !available || !units.has(available) || (!!unit && available !== unit);
                  return (
                    <li key={row.statement}>
                      <label className="flex min-h-11 items-start gap-3 py-2 has-enabled:cursor-pointer has-disabled:text-muted-foreground">
                        <Checkbox
                          className="mt-1 size-5"
                          checked={selected.has(row)}
                          disabled={disabled}
                          onCheckedChange={() => {
                            const next = new Set(selected);
                            if (!next.delete(row)) next.add(row);
                            setSelected(next);
                          }}
                        />
                        <LineInfo item={item} row={row} locale={locale} />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className="ui-control"
          disabled={members.length < 2}
          onClick={() => {
            if (review) apply(combineLines(dishes, selected));
            else {
              step.current?.focus();
              step.current?.scrollIntoView({ block: 'start' });
              setReview(true);
            }
          }}
        >
          {review ? m.recipe_total_confirm({}, o) : m.recipe_total_review({}, o) + ' (' + members.length + ')'}
        </Button>
        {review && (
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            onClick={() => {
              setReview(false);
              step.current?.focus();
            }}
          >
            {m.subject_choice_edit({}, o)}
          </Button>
        )}
        <Button type="button" className="ui-control" variant="ghost" onClick={cancel}>
          {m.action_cancel({}, o)}
        </Button>
      </div>
    </div>
  );
}

export function ServingReview({ dishes, locale, dish, apply, cancel }: ReviewProps & { dish: Dish }) {
  const o = { locale: locale as never };
  const [count, setCount] = useState(dish.servings!);
  useShoppingChoice(count !== dish.servings);
  const valid = validServings(count);
  const updated = valid ? changeServingCount(dishes, dish, count) : [];
  const current = updated[dishes.indexOf(dish)];
  const groups = shoppingGroups(updated);
  const affected = new Set(dish.lines.map((row) => row.group).filter(Boolean));
  return (
    <div className="space-y-3">
      <DishName item={{ ...dish, servings: null }} dishes={dishes} locale={locale} />
      <label className="flex items-center gap-2 font-medium">
        {m.recipe_cook_servings({}, o)}
        <Input
          autoFocus
          className="w-24 tabular-nums"
          inputMode="numeric"
          maxLength={126}
          value={count}
          aria-invalid={!valid}
          onChange={(event) => setCount(event.target.value)}
        />
      </label>
      {!valid && (
        <p className="text-sm text-destructive" role="alert">
          {m.recipe_cook_invalid({}, o)}
        </p>
      )}
      {current && (
        <>
          <p className="text-sm">{m.recipe_total_recheck({}, o)}</p>
          <ul className="divide-y border-y">
            {current.lines.map((row) => (
              <li key={row.statement} className="py-2">
                <LineInfo row={row} item={current} locale={locale} />
              </li>
            ))}
          </ul>
          {[...affected].map((group) => (
            <div key={group}>
              <p className="text-sm text-muted-foreground">{m.recipe_total_label({ number: group }, o)}</p>
              <Summary members={groups.get(group)!} />
            </div>
          ))}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className="ui-control"
          disabled={!valid || count === dish.servings}
          onClick={() => apply(updated)}
        >
          {m.recipe_total_adjust({}, o)}
        </Button>
        <Button type="button" variant="ghost" className="ui-control" onClick={cancel}>
          {m.action_cancel({}, o)}
        </Button>
      </div>
    </div>
  );
}
