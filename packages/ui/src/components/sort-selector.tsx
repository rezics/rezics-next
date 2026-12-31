import { ArrowDownUpIcon, ArrowDownWideNarrowIcon, ArrowUpNarrowWideIcon } from 'lucide-react';
import { createContext, useContext, type ReactElement, type ReactNode } from 'react';
import { Button } from '../shadcn/button.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../shadcn/dropdown-menu.tsx';
import { Menu, type MenuEntry } from './menu.tsx';
import { MenuChoiceMark } from './menu-entry-label.tsx';
import { ToolbarButton } from './toolbar.tsx';

type Choice<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onValueChange: (value: T) => void;
};

type Direction = 'asc' | 'desc';
type SortMenuProps<T extends string, G extends string> = Choice<T> & {
  triggerLabel?: string | undefined;
  direction?:
    | {
        label: string;
        value: Direction;
        ascending: string;
        descending: string;
        onValueChange: (value: Direction) => void;
      }
    | undefined;
  group?: Choice<G> | undefined;
  backLabel?: string;
  compact?: boolean;
  disabled?: boolean;
  closeOnNavigation?: boolean;
  onOpen?: (() => void) | undefined;
  className?: string;
};

function radio<T extends string>({ label, value, options, onValueChange }: Choice<T>): MenuEntry {
  return {
    type: 'radio',
    label,
    value,
    options: [...options],
    onValueChange(next) {
      const option = options.find((item) => item.value === next);
      if (option && option.value !== value) onValueChange(option.value);
    },
  };
}

/** The owner supplies only the dimensions the current result can actually change. */
export function SortMenu<T extends string, G extends string = string>(props: SortMenuProps<T, G>) {
  const { label, direction, group, disabled, backLabel, closeOnNavigation = false } = props;
  const current = props.options.find((option) => option.value === props.value);
  if (!current) return null;
  const order = direction?.value;
  const Icon = !order ? ArrowDownUpIcon : order === 'asc' ? ArrowUpNarrowWideIcon : ArrowDownWideNarrowIcon;
  const name = [label, current.label, direction && (order === 'asc' ? direction.ascending : direction.descending)]
    .filter(Boolean)
    .join(' ');
  const trigger = (
    <ToolbarButton
      data-slot="sort-selector"
      aria-label={name}
      title={name}
      icon={<Icon />}
      label={props.triggerLabel ?? current.label}
      disclosure
      compact={props.compact ?? false}
      disabled={disabled ?? false}
      className={props.className}
    />
  );
  // Retire an open menu as soon as its commands become unavailable.
  if (disabled) return trigger;
  const entries: MenuEntry[] = [];
  if (props.options.length > 1) entries.push(radio(props));
  if (direction) {
    if (entries.length) entries.push({ type: 'separator' });
    entries.push(
      radio<Direction>({
        ...direction,
        options: [
          { value: 'asc', label: direction.ascending },
          { value: 'desc', label: direction.descending },
        ],
      }),
    );
  }
  if (group && group.options.length > 1) {
    if (entries.length) entries.push({ type: 'separator' });
    entries.push({ type: 'submenu', label: group.label, entries: [radio(group)] });
  }
  if (!entries.length) return null;
  return (
    <Menu
      title={label}
      trigger={trigger}
      entries={entries}
      closeOnNavigation={closeOnNavigation}
      onOpenChange={(open) => {
        if (open) props.onOpen?.();
      }}
      {...(backLabel ? { backLabel } : {})}
    />
  );
}

const CloseSortSheet = createContext<(() => void) | null>(null);

/** Flat lists of route links can also open as a touch sheet without adding a history entry. */
export function SortSelector({
  label,
  current,
  children,
  icon = <ArrowDownUpIcon />,
  trigger,
  closeOnNavigation,
  navigationAddress,
}: {
  label: string;
  current: string;
  children: ReactNode;
  icon?: ReactNode;
  trigger?: ReactElement;
  closeOnNavigation?: boolean;
  navigationAddress?: string | undefined;
}) {
  const button = trigger ?? <ToolbarButton label={current} icon={icon} disclosure aria-label={`${label} ${current}`} />;
  if (closeOnNavigation)
    return (
      <Menu
        title={label}
        trigger={button}
        closeOnNavigation
        navigationAddress={navigationAddress}
        dropdownItems={children}
        content={(close) => <CloseSortSheet.Provider value={close}>{children}</CloseSortSheet.Provider>}
      />
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="sort-selector" render={button} />
      <DropdownMenuContent aria-label={label} className="w-max min-w-36 max-w-[min(24rem,var(--available-width))]">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Route orders keep their real link, including modified clicks and browser navigation. */
export function SortOption({
  selected,
  children,
  link,
  onSelect,
}: {
  selected: boolean;
  children: ReactNode;
} & ({ link: ReactElement; onSelect?: never } | { link?: never; onSelect: () => void })) {
  const close = useContext(CloseSortSheet);
  if (close)
    return (
      <Button
        variant="ghost"
        className="ui-menu-row min-h-11"
        aria-current={selected ? 'page' : undefined}
        {...(link
          ? { nativeButton: false, render: link }
          : {
              onClick: () => {
                close();
                onSelect();
              },
            })}
      >
        <MenuChoiceMark selected={selected} />
        <span className="min-w-0 whitespace-normal wrap-anywhere">{children}</span>
      </Button>
    );
  return (
    <DropdownMenuItem
      {...(link
        ? { render: link, 'aria-current': selected ? ('page' as const) : undefined }
        : { onClick: onSelect, 'aria-current': selected })}
      className="ui-touch-target min-w-0 gap-2.5 wrap-anywhere"
    >
      <MenuChoiceMark selected={selected} />
      {children}
    </DropdownMenuItem>
  );
}
