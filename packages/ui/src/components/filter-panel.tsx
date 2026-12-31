import { Check, X } from 'lucide-react';
import { createContext, useContext, useId, type ComponentProps, type MouseEventHandler, type ReactNode } from 'react';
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
        className={cn(
          'min-w-0',
          placement === 'top' ? 'space-y-2' : 'divide-y divide-border/70',
          // Keep the focused choice above Apply in scrollable filter dialogs.
          placement === 'stack' && '[&_button]:scroll-mb-24 [&_input]:scroll-mb-24 [&_a]:scroll-mb-24',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </Placement.Provider>
  );
}

export function FilterGroup({
  label,
  labelAction,
  layout = 'auto',
  children,
  className,
  ...props
}: ComponentProps<'div'> & { label: ReactNode; labelAction?: ReactNode; layout?: 'auto' | 'list' }) {
  const placement = useContext(Placement);
  const id = useId();
  const heading = (
    <div id={id} className={cn('text-sm font-semibold wrap-anywhere', placement === 'top' && 'py-1.5')}>
      {label}
    </div>
  );
  return (
    <div
      role="group"
      aria-labelledby={id}
      data-filter-group=""
      className={cn(
        'grid min-w-0 items-start gap-2',
        placement === 'top' ? 'grid-cols-[fit-content(30%)_minmax(0,1fr)] gap-3' : 'py-4 first:pt-1 last:pb-1',
        placement === 'stack' && 'max-sm:py-2.5 max-sm:first:pt-0 max-sm:last:pb-0',
        className,
      )}
      {...props}
    >
      {labelAction ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {heading}
          {labelAction}
        </div>
      ) : (
        heading
      )}
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-1.5',
          layout === 'list' &&
            '[&>[data-filter-option]]:basis-full [&>[data-filter-option]]:justify-start [&>[data-filter-option]]:px-2.5',
        )}
      >
        {children}
      </div>
    </div>
  );
}

type Choice = { selected: boolean; unrestricted?: boolean };

/** Keep a selected menu trigger or a native form choice consistent with the visible options. */
export const activeFilterClass =
  'bg-destination/12 font-semibold text-destination hover:bg-destination/18 hover:text-destination forced-colors:underline';

const target =
  'ui-touch-target inline-flex min-h-8 min-w-0 max-w-full items-center gap-1 rounded-md px-2.5 py-1 text-start text-sm leading-5 whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destination disabled:opacity-50 aria-disabled:opacity-50';

function optionClass(placement: FilterPlacement, selected: boolean, unrestricted: boolean, className?: string) {
  return cn(
    target,
    'justify-center',
    placement !== 'top' && 'min-w-[28%] grow px-2',
    selected && !unrestricted
      ? activeFilterClass
      : [
          (placement !== 'top' || selected) && 'bg-muted/80',
          selected && 'font-medium',
          unrestricted && !selected && 'text-muted-foreground',
          'hover:bg-foreground/10',
        ],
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
  unrestricted = false,
  children,
  className,
  ...props
}: ComponentProps<'button'> & Choice) {
  return (
    <button
      type="button"
      data-filter-option=""
      aria-pressed={selected}
      className={optionClass(useContext(Placement), selected, unrestricted, className)}
      {...props}
    >
      <OptionContent selected={selected && !unrestricted}>{children}</OptionContent>
    </button>
  );
}

/** A committed choice with a shareable destination retains normal link behavior. */
export function FilterLink({
  selected,
  unrestricted = false,
  children,
  className,
  ...props
}: ComponentProps<'a'> & Choice) {
  return (
    <a
      data-filter-option=""
      aria-current={selected || undefined}
      className={optionClass(useContext(Placement), selected, unrestricted, className)}
      {...props}
    >
      <OptionContent selected={selected && !unrestricted}>{children}</OptionContent>
    </a>
  );
}

/** Name the removal action and the exact criterion, even when its visible label is abbreviated. */
export function FilterChip({
  children,
  className,
  ...props
}: { 'aria-label': string } & (
  | (ComponentProps<'a'> & { href: string })
  | (ComponentProps<'button'> & { onClick: MouseEventHandler<HTMLButtonElement> })
)) {
  const style = cn(target, 'gap-1.5 bg-muted font-medium hover:bg-foreground/10', className);
  const content = (
    <>
      <span className="min-w-0 wrap-anywhere">{children}</span>
      <X className="size-3.5 shrink-0" aria-hidden />
    </>
  );
  return 'href' in props ? (
    <a className={style} {...props}>
      {content}
    </a>
  ) : (
    <button type="button" className={style} {...props}>
      {content}
    </button>
  );
}
