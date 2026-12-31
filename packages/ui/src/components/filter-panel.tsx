import { Check, CircleMinus, PanelRightClose, SlidersHorizontal, X } from 'lucide-react';
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEventHandler,
  type ReactNode,
} from 'react';
import { Button } from '../shadcn/button';
import { cn } from '../utils';

/** The reader's preference survives a temporary switch to a phone or a sheet. */
export function useFilterRail(preference?: readonly [boolean, (value: boolean) => void]) {
  const [desktop, setDesktop] = useState<boolean>();
  const local = useState(false);
  const [collapsed, setCollapsed] = preference ?? local;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const focus = useRef<'trigger' | 'collapse' | null>(null);
  useLayoutEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const resize = () => setDesktop(media.matches);
    resize();
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useLayoutEffect(() => {
    if (focus.current) (focus.current === 'trigger' ? triggerRef : collapseRef).current?.focus();
    focus.current = null;
  }, [collapsed]);
  return {
    desktop,
    expanded: desktop !== false && !collapsed,
    triggerRef,
    collapseRef,
    show() {
      focus.current = 'collapse';
      setCollapsed(false);
    },
    hide() {
      focus.current = 'trigger';
      setCollapsed(true);
    },
  };
}

type RailControl = ReturnType<typeof useFilterRail>;

/** Keep results first in reading order and allow the main column to recenter without a rail. */
export function FilterLayout({ rail, children, className, ...props }: ComponentProps<'div'> & { rail?: ReactNode }) {
  return (
    <div
      data-filter-layout=""
      className={cn(
        'mx-auto grid w-full min-w-0 max-w-[49rem] grid-cols-[minmax(0,1fr)] items-start',
        rail &&
          'lg:max-w-[65rem] lg:grid-cols-[minmax(0,1fr)_13.625rem] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_16rem] xl:gap-9',
        className,
      )}
      {...props}
    >
      <div className="min-w-0">{children}</div>
      {rail}
    </div>
  );
}

export function FilterRail({
  control,
  title,
  collapseLabel,
  clear,
  children,
  className,
  ...props
}: ComponentProps<'aside'> & { control: RailControl; title: string; collapseLabel: string; clear?: ReactNode }) {
  return (
    <aside
      aria-label={title}
      data-filter-rail=""
      className={cn(
        'sticky top-[calc(var(--shell-header-height,4rem)+0.875rem)] hidden max-h-[calc(100dvh-var(--shell-header-height,4rem)-1.5rem)] min-w-0 overflow-y-auto px-0.5 pb-1 [scrollbar-width:thin] lg:block',
        className,
      )}
      {...props}
    >
      <div className="mb-1.5 flex min-h-12 min-w-0 flex-wrap items-center gap-x-2">
        <h2 className="me-auto min-w-0 font-semibold wrap-anywhere">{title}</h2>
        {clear}
        <button
          ref={control.collapseRef}
          type="button"
          aria-label={collapseLabel}
          title={collapseLabel}
          onClick={control.hide}
          className="ui-touch-target inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-destination"
        >
          <PanelRightClose className="size-4" aria-hidden />
        </button>
      </div>
      <div className="border-t">{children}</div>
    </aside>
  );
}

type FilterButtonProps = Omit<ComponentProps<typeof Button>, 'children' | 'className'> & {
  label: string;
  /** Formatted number of applied conditions, omitted when none are active. */
  count?: string | undefined;
  className?: string | undefined;
};

/** Keep the name stable as the applied count changes and the panel opens. */
export function FilterButton({ label, count, className, ...props }: FilterButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      data-slot="filter-button"
      aria-label={label}
      aria-description={count}
      title={count ? `${label} (${count})` : label}
      className={cn('ui-touch-target relative', className)}
      {...props}
    >
      <SlidersHorizontal aria-hidden className="size-4.5" />
      {/* The count describes the command without changing its visible or spoken label. */}
      {count && (
        <span
          aria-hidden
          data-count={count}
          className="pointer-events-none absolute end-0 top-0 min-w-4 rounded-full bg-primary px-1 text-[0.6875rem] leading-4 font-semibold text-primary-foreground tabular-nums ring-1 ring-background after:content-[attr(data-count)]"
        />
      )}
    </Button>
  );
}

export function FilterTrigger({ control, ...props }: Omit<FilterButtonProps, 'ref'> & { control: RailControl }) {
  return <FilterButton ref={control.triggerRef} {...props} />;
}

export type FilterPlacement = 'side' | 'top' | 'stack';
const Placement = createContext<FilterPlacement>('stack');

/** The owner supplies admitted choices and decides when a change commits. */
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
          placement === 'top' ? 'space-y-2' : 'divide-y',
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
    <div
      id={id}
      className={cn(
        'text-sm font-semibold wrap-anywhere',
        placement === 'top' && 'py-1.5 font-medium text-muted-foreground',
      )}
    >
      {label}
    </div>
  );
  return (
    <div
      role="group"
      aria-labelledby={id}
      data-filter-group=""
      className={cn(
        'grid min-w-0 items-start gap-2.5',
        placement === 'top' ? 'grid-cols-[fit-content(30%)_minmax(0,1fr)] gap-3' : 'pt-4 pb-5',
        placement === 'stack' && 'pt-3 pb-4 first:pt-0 last:pb-0',
        className,
      )}
      {...props}
    >
      {labelAction ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {heading}
          {labelAction}
        </div>
      ) : (
        heading
      )}
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-1',
          placement === 'side' && 'gap-x-0.5 gap-y-1.5',
          placement === 'stack' && 'gap-1.5',
          layout === 'list' && '[&>[data-filter-option]]:basis-full [&>[data-filter-option]]:justify-start',
        )}
      >
        {children}
      </div>
    </div>
  );
}

type Choice = { selected: boolean; unrestricted?: boolean; excluded?: boolean };

/** Keep selected menu triggers and native form choices consistent with visible options. */
export const activeFilterClass =
  'bg-destination/10 font-semibold text-destination hover:bg-destination/15 hover:text-destination forced-colors:underline';
const excludedFilterClass =
  'bg-destructive/10 font-semibold text-destructive hover:bg-destructive/15 forced-colors:underline';
const target =
  'inline-flex min-w-0 max-w-full items-center gap-1 rounded-md text-start whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destination disabled:opacity-50 aria-disabled:opacity-50';

function optionClass(placement: FilterPlacement, { selected, unrestricted, excluded }: Choice, className?: string) {
  return cn(
    target,
    'ui-touch-target min-h-8 justify-center px-2.5 py-1 text-sm leading-5',
    placement === 'top' && 'lg:max-xl:px-1.5',
    placement === 'stack' && 'max-sm:min-h-11 max-sm:px-3',
    selected && !unrestricted
      ? excluded
        ? excludedFilterClass
        : activeFilterClass
      : [selected && 'bg-muted font-semibold', unrestricted && !selected && 'text-muted-foreground', 'hover:bg-muted'],
    className,
  );
}

function OptionContent({ selected, unrestricted, excluded, children }: Choice & { children?: ReactNode }) {
  const Indicator = excluded ? CircleMinus : Check;
  return (
    <>
      {selected && !unrestricted && <Indicator className="size-3.5 shrink-0" aria-hidden />}
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </>
  );
}

export function FilterOption({
  selected,
  unrestricted = false,
  excluded = false,
  children,
  className,
  ...props
}: ComponentProps<'button'> & Choice) {
  const state = { selected, unrestricted, excluded };
  return (
    <button
      type="button"
      data-filter-option=""
      aria-pressed={selected}
      className={optionClass(useContext(Placement), state, className)}
      {...props}
    >
      <OptionContent {...state}>{children}</OptionContent>
    </button>
  );
}

/** A committed choice with a shareable destination retains normal link behavior. */
export function FilterLink({
  selected,
  unrestricted = false,
  excluded = false,
  children,
  className,
  ...props
}: ComponentProps<'a'> & Choice) {
  const state = { selected, unrestricted, excluded };
  return (
    <a
      data-filter-option=""
      aria-current={selected || undefined}
      className={optionClass(useContext(Placement), state, className)}
      {...props}
    >
      <OptionContent {...state}>{children}</OptionContent>
    </a>
  );
}

const chip = cn(target, 'min-h-8 px-1.5 py-1 text-[0.8125rem] leading-[1.125rem] sm:min-h-[1.875rem] sm:px-2');

/** Name the removal action and the exact criterion, even when its visible label is abbreviated. */
export function FilterChip({
  children,
  className,
  excluded = false,
  ...props
}: { 'aria-label': string; excluded?: boolean } & (
  | (ComponentProps<'a'> & { href: string })
  | (ComponentProps<'button'> & { onClick: MouseEventHandler<HTMLButtonElement> })
)) {
  const style = cn(chip, excluded ? excludedFilterClass : activeFilterClass, 'font-medium', className);
  const content = (
    <>
      <span className="min-w-0 wrap-anywhere">{children}</span>
      <X className="size-3 shrink-0" aria-hidden />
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

/** Size the actual links, including translated labels and Clear. The overflow action reveals the owner's full editor. */
export function FilterSummary({
  label,
  moreLabel,
  onMore,
  clear,
  children,
  className,
  ...props
}: ComponentProps<'div'> & {
  label: string;
  moreLabel(count: number): string;
  onMore(count: number): void;
  clear?: ReactNode;
}) {
  const items = Children.toArray(children).filter(isValidElement);
  const row = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(items.length);
  const extra = Math.max(0, items.length - shown);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const chips = [...element.querySelectorAll<HTMLElement>('[data-filter-removal]')];
    const more = element.querySelector<HTMLElement>('[data-filter-more]')!;
    const reset = element.querySelector<HTMLElement>('[data-filter-clear]');
    const measure = () => {
      const gap = parseFloat(window.getComputedStyle(element).columnGap) || 0;
      const available = element.clientWidth - (reset ? reset.getBoundingClientRect().width + gap : 0);
      const widths = chips.map((item) => item.getBoundingClientRect().width + gap);
      if (widths.reduce((sum, width) => sum + width, -gap) <= available) {
        setShown(widths.length);
        return;
      }
      let used = 0;
      let visible = 0;
      const overflow = more.getBoundingClientRect().width;
      for (const width of widths) {
        if (used + width + overflow > available) break;
        visible++;
        used += width;
      }
      setShown(Math.max(1, visible));
    };
    const observer = new ResizeObserver(measure);
    for (const node of [element, ...chips, more, reset]) if (node) observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [children, clear]);
  if (!items.length) return null;
  const hidden = 'pointer-events-none invisible absolute start-0 top-0';
  return (
    <div
      ref={row}
      data-filter-summary=""
      className={cn('relative flex min-w-0 items-center gap-[5px] py-1 pb-2.5', className)}
      {...props}
    >
      <ul role="list" aria-label={label} className="contents">
        {items.map((item, index) => (
          <li
            key={item.key}
            inert={index >= shown}
            data-filter-removal=""
            className={cn('flex w-max min-w-0 max-w-full', shown > 1 && 'shrink-0', index >= shown && hidden)}
          >
            {item}
          </li>
        ))}
      </ul>
      <button
        data-filter-more=""
        type="button"
        className={cn(
          chip,
          activeFilterClass,
          'min-w-[1.875rem] shrink-0 justify-center font-medium tabular-nums',
          !extra && hidden,
        )}
        inert={!extra}
        aria-label={moreLabel(extra)}
        onClick={() => onMore(extra)}
      >
        +{extra || 1}
      </button>
      {clear && (
        <div data-filter-clear="" className="flex min-w-0 max-w-[50%] shrink-0">
          {clear}
        </div>
      )}
    </div>
  );
}
