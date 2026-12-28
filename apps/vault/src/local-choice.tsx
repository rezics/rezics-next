import { useId, useMemo, useState, type Ref } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { useItemList } from './item-list';
import { items, text } from './messages';

const pageSize = 8;
type Name = string | { label: string };
type Option = { value: string; label: string; disabled?: boolean };
type Props = {
  label: string;
  search: string;
  choices: ReadonlyMap<string, Name>;
  compact?: boolean;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
  disabled?: boolean;
} & (
  | { multiple?: false; value: string; onValueChange: (value: string) => void; fixed: Option[]; required?: boolean }
  | { multiple: true; value: ReadonlySet<string>; onValueChange: (value: Set<string>) => void }
);

function name(choice: Name) {
  return typeof choice === 'string' ? choice : choice.label;
}

function summary(props: Props) {
  if (!props.multiple) {
    const choice = props.choices.get(props.value);
    return choice === undefined
      ? (props.fixed.find((item) => item.value === props.value)?.label ?? items.missing)
      : name(choice);
  }
  const labels: string[] = [];
  for (const id of props.value) {
    labels.push(name(props.choices.get(id) ?? items.missing));
    if (labels.length === 2) break;
  }
  return [items.selectedTags(props.value.size), ...labels].join(' · ');
}

function tag(props: Props & { multiple: true }, id: string, onRemove?: () => void) {
  return (
    <Label key={id} className="ui-touch-target min-h-9 justify-start leading-snug wrap-anywhere">
      <Checkbox
        checked={props.value.has(id)}
        disabled={props.disabled}
        onCheckedChange={(checked) => {
          const next = new Set(props.value);
          if (checked) next.add(id);
          else {
            next.delete(id);
            onRemove?.();
          }
          props.onValueChange(next);
        }}
      />
      <bdi>{name(props.choices.get(id)!)}</bdi>
    </Label>
  );
}

// Keep the owner's full-set labels, including same-name hints, before filtering or paging.
function Choices({ field, trigger, close }: { field: Props; trigger: HTMLButtonElement; close: () => void }) {
  const [open, setOpen] = useState(true);
  const [selectedOnly, setSelectedOnly] = useState(false);
  const list = useItemList(pageSize);
  const selected = field.multiple && selectedOnly ? field.value : undefined;
  const { choices } = field;
  const results = useMemo(() => {
    const terms = list.query.split(/\s+/);
    const matches: string[] = [];
    for (const [id, choice] of choices) {
      if (selected && !selected.has(id)) continue;
      if (list.query) {
        const label = name(choice).toLocaleLowerCase();
        const reference = id.slice(id.lastIndexOf('/') + 1);
        if (!terms.every((term) => label.includes(term) || (term.length >= 8 && reference.startsWith(term)))) continue;
      }
      matches.push(id);
    }
    return matches;
  }, [choices, list.query, selected]);

  function option({ value, label, disabled }: Option) {
    if (field.multiple) return null;
    const current = field.value === value;
    return (
      <Button
        key={value}
        type="button"
        variant={current ? 'secondary' : 'ghost'}
        className="ui-control justify-between rounded-lg px-2 py-2 text-start"
        aria-current={current || undefined}
        disabled={field.disabled || disabled}
        onClick={() => {
          field.onValueChange(value);
          setOpen(false);
        }}
      >
        <bdi className="min-w-0 wrap-anywhere">{label}</bdi>
        {current && <Check aria-hidden />}
      </Button>
    );
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(visible) => {
        if (!visible) close();
      }}
      title={field.label}
      description={
        <>
          {!field.multiple && field.value && <>{items.selected} · </>}
          <bdi>{summary(field)}</bdi>
        </>
      }
      closeLabel={text.close}
      finalFocus={() => trigger.isConnected && trigger}
    >
      <section className="grid min-w-0 gap-2" onChange={(event) => event.stopPropagation()}>
        {list.input(field.search, field.search)}
        {field.multiple ? (
          <Label className="ui-touch-target">
            <Checkbox
              checked={selectedOnly}
              onCheckedChange={(checked) => {
                setSelectedOnly(checked);
                list.update('');
              }}
            />
            {items.selectedOnly}
          </Label>
        ) : (
          !list.query && (
            <div className="grid border-b pb-2">{field.fixed.filter((item) => !item.disabled).map(option)}</div>
          )
        )}
        {results.length ? (
          <div className="grid min-w-0">
            {list
              .slice(results)
              .map((id) =>
                field.multiple
                  ? tag(field, id, selectedOnly ? () => list.search.current?.focus() : undefined)
                  : option({ value: id, label: name(choices.get(id)!) }),
              )}
          </div>
        ) : (
          <div role="status" className="flex items-center justify-between gap-2">
            {items.noChoices}
            {list.query && (
              <Button type="button" variant="ghost" onClick={list.clear}>
                {items.clear}
              </Button>
            )}
          </div>
        )}
        {list.controls(results.length)}
      </section>
    </ResponsiveDialog>
  );
}

export function LocalChoice(props: Props) {
  const [trigger, setTrigger] = useState<HTMLButtonElement>();
  const id = useId();
  if (!trigger && props.choices.size <= pageSize) {
    if (props.multiple)
      return (
        <div className="grid max-h-44 min-w-0 overflow-y-auto">
          {[...props.choices.keys()].map((key) => tag(props, key))}
        </div>
      );
    return (
      <ChoiceField
        {...(props.compact ? { 'aria-label': props.label } : { label: props.label })}
        ref={props.ref}
        className={props.className}
        disabled={props.disabled}
        required={props.required}
        wrap
        value={props.value}
        onValueChange={props.onValueChange}
        items={[...props.fixed, ...Array.from(props.choices, ([value, choice]) => ({ value, label: name(choice) }))]}
      />
    );
  }
  return (
    <div className={`grid min-w-0 gap-1.5 ${props.className ?? ''}`}>
      <Label className={props.compact ? 'sr-only' : undefined} id={id} htmlFor={id + '-trigger'}>
        {props.label}
      </Label>
      <Button
        type="button"
        variant="outline"
        id={id + '-trigger'}
        ref={props.ref}
        className="ui-control h-auto min-w-0 justify-between py-2 text-start whitespace-normal"
        aria-haspopup="dialog"
        aria-labelledby={id + ' ' + id + '-value'}
        disabled={props.disabled}
        onClick={(event) => setTrigger(event.currentTarget)}
      >
        <bdi id={id + '-value'} className="min-w-0 wrap-anywhere">
          {summary(props)}
        </bdi>
        <ChevronDown aria-hidden className="shrink-0 text-muted-foreground" />
      </Button>
      {trigger && <Choices field={props} trigger={trigger} close={() => setTrigger(undefined)} />}
    </div>
  );
}
