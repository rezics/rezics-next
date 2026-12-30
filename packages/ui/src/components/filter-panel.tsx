import { Check } from 'lucide-react';
import { createContext, useContext, useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '../utils';

export type FilterPlacement = 'side' | 'top' | 'stack';
const Placement = createContext<FilterPlacement>('stack');

/** Share the same choice groups across a catalogue rail, results header and sheet.
 * The owner supplies admitted choices and decides when a change commits. */
export function FilterPanel({
  placement,
  children,
  className,
  ...props
}: ComponentProps<'div'> & { placement: FilterPlacement }) {
  return (
    <Placement.Provider value={placement}>
      <div
        data-filter-panel={placement}
        className={cn('min-w-0', placement === 'top' ? 'space-y-2' : 'divide-y divide-border/70', className)}
        {...props}
      >
        {children}
      </div>
    </Placement.Provider>
  );
}

export function FilterGroup({ label, children, className, ...props }: ComponentProps<'div'> & { label: ReactNode }) {
  const placement = useContext(Placement);
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      data-filter-group=""
      className={cn(
        'grid min-w-0 items-start gap-2',
        placement === 'top' ? 'grid-cols-[minmax(5rem,14%)_minmax(0,1fr)]' : 'py-4 first:pt-1 last:pb-1',
        className,
      )}
      {...props}
    >
      <div id={id} className={cn('text-sm font-semibold wrap-anywhere', placement === 'top' && 'py-1.5')}>
        {label}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

function optionClass(placement: FilterPlacement, selected: boolean, className?: string) {
  return cn(
    'ui-touch-target inline-flex min-h-8 min-w-0 max-w-full items-center justify-center gap-1 rounded-md px-2.5 py-1 text-sm leading-5 text-start whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 aria-disabled:opacity-50',
    placement === 'side' && 'grow basis-[43%] px-1.5',
    placement === 'stack' && 'grow basis-[28%] px-2',
    selected
      ? 'bg-primary/10 font-medium text-foreground ring-1 ring-inset ring-primary/30 hover:bg-primary/15 forced-colors:underline'
      : placement === 'top'
        ? 'hover:bg-muted'
        : 'bg-muted/70 hover:bg-muted',
    className,
  );
}

function OptionContent({ selected, children }: { selected: boolean; children?: ReactNode }) {
  return (
    <>
      {selected && <Check className="size-3.5 shrink-0" aria-hidden />}
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </>
  );
}

export function FilterOption({
  selected,
  children,
  className,
  ...props
}: ComponentProps<'button'> & { selected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={optionClass(useContext(Placement), selected, className)}
      {...props}
    >
      <OptionContent selected={selected}>{children}</OptionContent>
    </button>
  );
}

/** A committed choice with a shareable destination retains normal link behavior. */
export function FilterLink({ selected, children, className, ...props }: ComponentProps<'a'> & { selected: boolean }) {
  return (
    <a
      aria-current={selected || undefined}
      className={optionClass(useContext(Placement), selected, className)}
      {...props}
    >
      <OptionContent selected={selected}>{children}</OptionContent>
    </a>
  );
}
