import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import {
  combineShopping,
  dishLabel,
  openShopping,
  shoppingBlob,
  shoppingDish,
  dishKey,
  exactUnit,
  type ShoppingLine,
  type Dish,
} from './recipe-shopping';
import { shoppingGroups, shoppingText, splitGroups } from './recipe-shopping-totals';
import { CombineReview, DishName, LineInfo, ServingReview, ShoppingTotal } from './recipe-shopping-review';
import type { Side, VersionInput } from './recipe-versions';

function Ingredients({
  item,
  locale,
  selected,
  toggle,
  remaining = false,
}: {
  item: Dish;
  locale: string;
  selected?: (id: string) => boolean;
  toggle: (row: ShoppingLine) => void;
  remaining?: boolean;
}) {
  return (
    <ul className="divide-y border-y">
      {item.lines.map((row) => {
        if (remaining && row.bought) return null;
        const checked = selected ? !!row.name && selected(row.statement) : row.bought;
        return (
          <li key={row.statement}>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
              <Checkbox
                className="mt-1 size-5"
                checked={checked}
                disabled={!row.name}
                onCheckedChange={() => toggle(row)}
              />
              <LineInfo item={item} row={row} locale={locale} />
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export function RecipeShopping({
  input,
  active,
  dishes,
  change,
  back,
}: {
  input: VersionInput;
  active: Side | undefined;
  dishes: Dish[];
  change: (items: Dish[]) => void;
  back: () => void;
}) {
  const { locale } = input;
  const o = { locale: locale as never };
  const file = useRef<HTMLInputElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [current] = useState(() => shoppingDish(input, active));
  const [picking, setPicking] = useState(!dishes.length);
  const [omit, setOmit] = useState(() => new Set<string>());
  const [editing, setEditing] = useState<Dish | 'combine'>();
  const [remaining, setRemaining] = useState(false);
  const [remove, setRemove] = useState<string>();
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState(false);
  const filter = useRef<HTMLSpanElement>(null);
  const groups = shoppingGroups(dishes);
  const rest = dishes.flatMap((item) => item.lines.filter((row) => !row.group));
  const lines = [...rest, ...Array.from(groups.values(), (members) => members[0]!.row)];
  const seen = new Set<string>();
  const units = new Set<string>();
  for (const row of rest) {
    const unit = exactUnit(row);
    if (!unit || row.bought) continue;
    if (seen.has(unit)) units.add(unit);
    seen.add(unit);
  }
  const done = lines.filter((row) => row.bought).length;
  const selected = current.lines.filter((row) => row.name && !omit.has(row.statement));

  function focusHeading() {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }
  function edit(value?: Dish | 'combine') {
    setEditing(value);
    setRemove(undefined);
    setNotice('');
    focusHeading();
  }
  function showList(items: Dish[]) {
    edit();
    change(items);
    setPicking(!items.length);
    setRemaining(false);
  }
  function togglePurchase(target: ShoppingLine) {
    if (opening) return;
    change(
      dishes.map((item) => ({
        ...item,
        lines: item.lines.map((row) =>
          row === target || (target.group && row.group === target.group) ? { ...row, bought: !row.bought } : row,
        ),
      })),
    );
    // Filtering retires the focused row. Keep the way back to checked items reachable.
    if (remaining && document.activeElement?.matches(':focus-visible')) filter.current?.focus();
  }
  function fail(message: string) {
    setNotice(message);
    requestAnimationFrame(() => error.current?.focus());
  }
  function accept(result: ReturnType<typeof combineShopping>) {
    if (result === 'limit') fail(m.recipe_shop_limit({}, o));
    else if ('duplicate' in result) fail(dishLabel(result.duplicate, locale) + ' · ' + m.recipe_shop_duplicate({}, o));
    else showList(result);
  }
  function replace(items: Dish[]) {
    accept(combineShopping([], items));
  }
  async function open(file: File) {
    setOpening(true);
    try {
      accept(combineShopping(dishes, await openShopping(file)));
    } catch {
      fail(m.recipe_shop_bad_file({}, o));
    } finally {
      setOpening(false);
    }
  }
  function download(text: boolean) {
    setNotice('');
    try {
      if (text)
        downloadLocalBlob(
          new Blob([shoppingText(dishes, locale)], { type: 'text/plain;charset=utf-8' }),
          'shopping.txt',
        );
      else downloadLocalBlob(shoppingBlob(dishes), 'shopping.json');
    } catch {
      fail(m.recipe_adapt_download_error({}, o));
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-20 font-semibold">
          {m.recipe_shop_title({}, o)}
        </h3>
        <Button
          type="button"
          autoFocus
          className={editing ? 'hidden' : 'ui-control'}
          variant="outline"
          disabled={opening}
          onClick={back}
        >
          {m.recipe_cook_title({}, o)}
        </Button>
      </div>
      {!editing && (!picking || !dishes.length) && (
        <>
          <p className="text-sm text-muted-foreground">{m.recipe_shop_local({}, o)}</p>
          <div className="flex flex-wrap items-center gap-2">
            {!!dishes.length && (
              <>
                <Button type="button" className="ui-control" onClick={() => download(false)}>
                  {m.recipe_adapt_save({}, o)}
                </Button>
                <Button type="button" className="ui-control" variant="outline" onClick={() => download(true)}>
                  {m.recipe_adapt_sheet({}, o)}
                </Button>
              </>
            )}
            <input
              ref={file}
              hidden
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const selected = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (selected) void open(selected);
              }}
            />
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={opening}
              onClick={() => file.current?.click()}
            >
              {m.recipe_adapt_open({}, o)}
            </Button>
          </div>
        </>
      )}
      {notice && (
        <p ref={error} tabIndex={-1} className="scroll-mt-20 text-sm text-destructive" role="alert">
          {notice}
        </p>
      )}
      {editing ? (
        editing === 'combine' ? (
          <CombineReview units={units} dishes={dishes} locale={locale} apply={replace} cancel={() => edit()} />
        ) : (
          <ServingReview dish={editing} dishes={dishes} locale={locale} apply={replace} cancel={() => edit()} />
        )
      ) : (
        <>
          {!picking && !dishes.some((item) => dishKey(item) === dishKey(current)) && (
            <Button
              type="button"
              className="ui-control h-auto max-w-full whitespace-normal"
              variant="outline"
              disabled={opening}
              onClick={() => {
                setPicking(true);
                setNotice('');
                setRemove(undefined);
              }}
            >
              {m.recipe_shop_choose({ title: current.side ? dishLabel(current, locale) : current.title }, o)}
            </Button>
          )}
          {picking ? (
            <div className="space-y-2">
              <DishName item={current} dishes={dishes} locale={locale} />
              <p className="text-sm">{m.recipe_shop_pick({}, o)}</p>
              <Ingredients
                item={current}
                locale={locale}
                selected={(id) => !omit.has(id)}
                toggle={({ statement: id }) => {
                  const next = new Set(omit);
                  if (!next.delete(id)) next.add(id);
                  setOmit(next);
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  className="ui-control"
                  disabled={opening || !selected.length}
                  onClick={() => accept(combineShopping(dishes, [{ ...current, lines: selected }]))}
                >
                  {m.recipe_shop_add({ count: selected.length }, o)}
                </Button>
                {!!dishes.length && (
                  <Button type="button" className="ui-control" variant="ghost" onClick={() => showList(dishes)}>
                    {m.action_cancel({}, o)}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span role="status" className="text-sm tabular-nums">
                  {m.recipe_cook_progress({ done, total: lines.length }, o)}
                </span>
                {units.size > 0 && (
                  <Button
                    type="button"
                    className="ui-control"
                    variant="outline"
                    disabled={opening}
                    onClick={() => edit('combine')}
                  >
                    {m.recipe_total_choose({}, o)}
                  </Button>
                )}
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    ref={filter}
                    className="size-5"
                    checked={remaining}
                    onCheckedChange={(value) => {
                      setRemove(undefined);
                      setRemaining(!!value);
                    }}
                  />
                  {m.recipe_shop_remaining({}, o)}
                </label>
              </div>
              {remaining && done === lines.length && <p>{m.recipe_shop_done({}, o)}</p>}
              {Array.from(groups, ([group, members]) => {
                const first = members[0]!.row;
                if (remaining && first.bought) return null;
                return (
                  <ShoppingTotal
                    key={group}
                    dishes={dishes}
                    locale={locale}
                    members={members}
                    opening={opening}
                    toggle={() => togglePurchase(first)}
                    split={() => replace(splitGroups(dishes, new Set([group])))}
                  />
                );
              })}
              {dishes.map((item) => {
                const ungrouped = item.lines.filter((row) => !row.group);
                if (remaining && ungrouped.every((row) => row.bought)) return null;
                const key = dishKey(item);
                const affected = new Set(item.lines.map((row) => row.group).filter(Boolean));
                return (
                  <section key={key} className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3">
                      <DishName item={item} dishes={dishes} locale={locale} />
                      {!remaining && (
                        <div className="flex flex-wrap items-center gap-x-2">
                          {item.base && item.lines.some((row) => row.measure.kind === 'measured') && (
                            <Button
                              type="button"
                              variant="link"
                              className="ui-control px-0"
                              disabled={opening}
                              onClick={() => edit(item)}
                            >
                              {m.recipe_total_adjust({}, o)}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            className="ui-control"
                            disabled={opening}
                            onClick={() => setRemove(remove === key ? undefined : key)}
                          >
                            {remove === key ? m.action_cancel({}, o) : m.recipe_shop_remove({}, o)}
                          </Button>
                        </div>
                      )}
                    </div>
                    {remove === key && !remaining && (
                      <div className="space-y-1">
                        <p className="text-sm">{item.recipe}</p>
                        {!!affected.size && <p className="text-sm">{m.recipe_total_remove({}, o)}</p>}
                        <Button
                          type="button"
                          className="ui-control"
                          variant="destructive"
                          disabled={opening}
                          onClick={() => {
                            const left = splitGroups(
                              dishes.filter((other) => other !== item),
                              affected,
                            );
                            if (left.length) replace(left);
                            else showList([]);
                          }}
                        >
                          {m.recipe_shop_confirm({}, o)}
                        </Button>
                      </div>
                    )}
                    {!!ungrouped.length && (
                      <Ingredients
                        item={{ ...item, lines: ungrouped }}
                        locale={locale}
                        remaining={remaining}
                        toggle={togglePurchase}
                      />
                    )}
                  </section>
                );
              })}
            </>
          )}
        </>
      )}
    </div>
  );
}
