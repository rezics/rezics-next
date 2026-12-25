import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useNavigate } from '@tanstack/react-router';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';
import { shelfColumnLabel } from './shelf-column-label';
import { shelfColumnIds, shelfColumns, type ShelfPresentationIntent } from './shelf-params';
import { replaceShelfAddress } from './shelf-preferences';

export { shelfColumnLabel };

/** The personal table's existing fields, using the same display URL as layout and size. */
export function ShelfColumnsControl({
  value,
  disabled,
  view,
  isCurrent,
}: {
  value?: string;
  disabled: boolean;
  view: ShelfPresentationIntent;
  isCurrent?: () => boolean;
}) {
  const navigate = useNavigate();
  const id = useId();
  const chosen = (shelfColumns(value) ?? shelfColumnIds.join(',')).split(',');
  const change = (columns: string | undefined) => {
    if (disabled || !(isCurrent?.() ?? true)) return;
    const { columns: _columns, ...rest } = view;
    void navigate({
      to: '/library',
      search: (previous) =>
        replaceShelfAddress(previous, { ...rest, ...(columns ? { columns, columnsExplicit: true } : {}) }),
    });
  };
  // Each checkbox navigates. A separate sheet history entry would make Done
  // traverse back over the most recent column change on the phone.
  return (
    <Menu
      closeOnNavigation
      title={m.library_columns()}
      backLabel={m.library_menu_back()}
      trigger={
        <Button className="ui-control-sm" type="button" variant="outline" size="sm" disabled={disabled}>
          {m.library_columns()}
        </Button>
      }
      content={
        <div className="space-y-1 p-1">
          <p id={`${id}-required`} className="text-xs text-muted-foreground">
            {m.library_columns_title_required()}
          </p>
          {shelfColumnIds.map((column) => (
            <Field key={column} orientation="horizontal">
              <Checkbox
                id={`${id}-${column}`}
                checked={chosen.includes(column)}
                disabled={column === 'title'}
                aria-describedby={column === 'title' ? `${id}-required` : undefined}
                onCheckedChange={(checked) =>
                  change(
                    shelfColumns(
                      shelfColumnIds
                        .filter(
                          (field) =>
                            field === 'title' || (field === column ? checked === true : chosen.includes(field)),
                        )
                        .join(','),
                    ),
                  )
                }
              />
              <FieldLabel className="ui-touch-target min-h-8" htmlFor={`${id}-${column}`}>
                {shelfColumnLabel(column)}
              </FieldLabel>
            </Field>
          ))}
          <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={() => change(undefined)}>
            {m.library_columns_reset()}
          </Button>
        </div>
      }
    />
  );
}
