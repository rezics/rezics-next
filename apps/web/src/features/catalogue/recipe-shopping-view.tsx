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
  shoppingText,
  type Dish,
} from './recipe-shopping';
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
  toggle: (id: string) => void;
  remaining?: boolean;
}) {
  const o = { locale: locale as never };
  return (
    <>
      {item.partial && <p className="text-sm font-medium">{m.recipe_cook_partial({}, o)}</p>}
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
                  onCheckedChange={() => toggle(row.statement)}
                />
                <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4 sm:grid sm:grid-cols-2">
                  <span>
                    <span className="me-2 text-sm text-muted-foreground tabular-nums">#{row.position}</span>
                    <bdi className={row.bought ? 'line-through' : 'font-medium'}>
                      {row.name || m.candidate_value_unavailable({}, o)}
                    </bdi>
                    {row.details && (
                      <bdi className="block whitespace-pre-wrap text-sm text-muted-foreground">{row.details}</bdi>
                    )}
                  </span>
                  <span className="min-w-0 tabular-nums">
                    <bdi className="font-semibold">{row.amount || row.original}</bdi>
                    {(row.amount || item.servings !== item.base) && (
                      <span className="block text-sm text-muted-foreground">
                        {m.recipe_cook_original({}, o)} {row.amount && <bdi>{row.original}</bdi>}
                      </span>
                    )}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </>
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
  const [remaining, setRemaining] = useState(false);
  const [remove, setRemove] = useState<string>();
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState(false);
  const filter = useRef<HTMLSpanElement>(null);
  const lines = dishes.flatMap((item) => item.lines);
  const done = lines.filter((row) => row.bought).length;
  const selected = current.lines.filter((row) => row.name && !omit.has(row.statement));

  function showList(items: Dish[]) {
    change(items);
    setPicking(!items.length);
    setRemaining(false);
    setRemove(undefined);
    setNotice('');
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }
  function togglePurchase(item: Dish, id: string) {
    if (opening) return;
    const lines = item.lines.map((row) => (row.statement === id ? { ...row, bought: !row.bought } : row));
    change(dishes.map((other) => (other === item ? { ...item, lines } : other)));
    // Filtering retires the focused row. Keep the way back to checked items reachable.
    if (remaining && document.activeElement?.matches(':focus-visible')) filter.current?.focus();
  }
  function fail(message: string) {
    setNotice(message);
    requestAnimationFrame(() => error.current?.focus());
  }
  function append(items: Dish[]) {
    const result = combineShopping(dishes, items);
    if (result === 'limit') fail(m.recipe_shop_limit({}, o));
    else if ('duplicate' in result) fail(dishLabel(result.duplicate, locale) + ' · ' + m.recipe_shop_duplicate({}, o));
    else showList(result);
  }
  async function open(file: File) {
    setOpening(true);
    try {
      append(await openShopping(file));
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
        <Button type="button" autoFocus className="ui-control" variant="outline" disabled={opening} onClick={back}>
          {m.recipe_cook_title({}, o)}
        </Button>
      </div>
      {(!picking || !dishes.length) && (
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
      {!picking && !dishes.some((item) => item.recipe === current.recipe) && (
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
          {m.recipe_shop_choose({ title: current.title }, o)}
        </Button>
      )}
      {picking ? (
        <div className="space-y-2">
          <h4 className="font-semibold">
            <bdi>{dishLabel(current, locale)}</bdi>
          </h4>
          <p className="text-sm">{m.recipe_shop_pick({}, o)}</p>
          <Ingredients
            item={current}
            locale={locale}
            selected={(id) => !omit.has(id)}
            toggle={(id) => {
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
              onClick={() => append([{ ...current, lines: selected }])}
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
          {dishes.map((item) => {
            if (remaining && item.lines.every((row) => row.bought)) return null;
            return (
              <section key={item.recipe} className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold">
                      <bdi>{dishLabel(item, locale)}</bdi>
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      {m.recipe_adapt_revision({ revision: item.revision }, o)}
                      {item.base && ' · ' + m.recipe_cook_base({ count: item.base }, o)}
                      {dishes.some((other) => other !== item && other.title === item.title) && (
                        <bdi className="block">{item.recipe}</bdi>
                      )}
                    </p>
                  </div>
                  {!remaining && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control"
                      disabled={opening}
                      onClick={() => setRemove(remove === item.recipe ? undefined : item.recipe)}
                    >
                      {remove === item.recipe ? m.action_cancel({}, o) : m.recipe_shop_remove({}, o)}
                    </Button>
                  )}
                </div>
                {remove === item.recipe && !remaining && (
                  <div className="space-y-1">
                    <p className="text-sm">{item.recipe}</p>
                    <Button
                      type="button"
                      className="ui-control"
                      variant="destructive"
                      disabled={opening}
                      onClick={() => showList(dishes.filter((other) => other !== item))}
                    >
                      {m.recipe_shop_confirm({}, o)}
                    </Button>
                  </div>
                )}
                <Ingredients
                  item={item}
                  locale={locale}
                  remaining={remaining}
                  toggle={(id) => togglePurchase(item, id)}
                />
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
