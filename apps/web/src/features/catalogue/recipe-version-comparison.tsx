import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import {
  adjustedAmount,
  sides,
  validAmount,
  validServings,
  type Ingredient,
  type Side,
  type VersionInput,
  type Versions,
} from './recipe-versions';

type Props = {
  input: VersionInput;
  edit: (side: Side, value: Partial<Versions[Side]>) => void;
};

export function RecipeVersionNames({ input, edit }: Props) {
  const o = { locale: input.locale as never };
  return (
    <div className="space-y-3">
      <p className="text-sm">{m.recipe_adapt_local({}, o)}</p>
      <div className="grid grid-cols-2 gap-3">
        {sides.map((side) => (
          <label key={side} className="grid min-w-0 gap-1 text-sm font-medium">
            {m.recipe_adapt_name({ side }, o)}
            <Input
              dir="auto"
              autoComplete="off"
              maxLength={80}
              value={input.versions[side].name}
              onChange={(event) => edit(side, { name: event.currentTarget.value })}
            />
          </label>
        ))}
      </div>
      {input.list.base && (
        <p className="text-sm text-muted-foreground">{m.recipe_adapt_amount_help({ count: input.list.base }, o)}</p>
      )}
    </div>
  );
}

export function RecipeVersionAmounts({ input, edit, entry, label }: Props & { entry: Ingredient; label: string }) {
  const { list, versions, servings } = input;
  const { row, scalable } = entry;
  const o = { locale: input.locale as never };
  if (!list.base || !scalable) return null;
  const { base } = list;
  return (
    <div className="grid min-w-0 grid-cols-2 items-start gap-3 max-sm:col-span-full">
      {sides.map((side) => {
        const version = versions[side];
        const value = version.amounts[row.id] ?? '';
        const invalid = !!value && !validAmount(value);
        const result = servings && validServings(servings) && adjustedAmount(entry, version, servings, base);
        return (
          <label className="grid min-w-0 gap-1 text-sm tabular-nums" key={side}>
            <span className="flex items-center gap-2">
              <span className="font-medium">{side}</span>
              <Input
                inputMode="decimal"
                autoComplete="off"
                maxLength={126}
                aria-invalid={invalid}
                className="min-w-0 flex-1 text-center"
                aria-describedby={label}
                placeholder={scalable.value.amount.slice(1)}
                value={value}
                onChange={(event) => {
                  const amounts = { ...version.amounts };
                  if (event.currentTarget.value) amounts[row.id] = event.currentTarget.value;
                  else delete amounts[row.id];
                  edit(side, { amounts });
                }}
              />
              {scalable.unit}
            </span>
            {invalid ? (
              <span className="text-destructive" role="alert">
                {m.recipe_adapt_invalid({}, o)}
              </span>
            ) : (
              result && (
                <span className="text-center font-semibold">
                  → <bdi>{result}</bdi>
                </span>
              )
            )}
          </label>
        );
      })}
    </div>
  );
}

export function RecipeVersionNotes({
  input,
  edit,
  cook,
  invalid,
}: Props & { cook: (side: Side) => void; invalid: boolean }) {
  const o = { locale: input.locale as never };
  return (
    <div className="grid gap-3 py-2 sm:grid-cols-2">
      {sides.map((side) => (
        <div key={side} className="min-w-0 space-y-2">
          <label className="grid gap-1 text-sm font-medium">
            {m.recipe_adapt_notes({ side }, o)}
            <Textarea
              value={input.versions[side].notes}
              autoComplete="off"
              dir="auto"
              rows={3}
              maxLength={2000}
              onChange={(event) => edit(side, { notes: event.currentTarget.value })}
            />
          </label>
          <Button type="button" className="ui-control" disabled={invalid} onClick={() => cook(side)}>
            {m.recipe_adapt_cook({ side }, o)}
          </Button>
        </div>
      ))}
    </div>
  );
}
