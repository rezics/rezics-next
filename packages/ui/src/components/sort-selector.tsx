import { ArrowDownWideNarrowIcon, ArrowUpNarrowWideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { DropdownMenuItem } from '../shadcn/dropdown-menu.tsx';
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
  const { label, direction, group, disabled, closeOnNavigation = false } = props;
  const current = props.options.find((option) => option.value === props.value);
  if (!current) return null;
  const order = direction?.value;
  const DirectionIcon = order === 'asc' ? ArrowUpNarrowWideIcon : ArrowDownWideNarrowIcon;
  const name = [label, current.label, direction && (order === 'asc' ? direction.ascending : direction.descending)]
    .filter(Boolean)
    .join(' ');
  const trigger = (
    <ToolbarButton
      data-slot="sort-selector"
      aria-label={name}
      title={props.compact ? name : undefined}
      icon={direction && <DirectionIcon />}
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
      anchored
      title={label}
      trigger={trigger}
      entries={entries}
      closeOnNavigation={closeOnNavigation}
      onOpenChange={(open) => {
        if (open) props.onOpen?.();
      }}
    />
  );
}

/** Route choices and commands share one anchored menu, including on a touch screen. */
export function SortSelector({
  label,
  current,
  children,
  icon,
  trigger,
  closeOnNavigation = false,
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
  return (
    <Menu
      anchored
      title={label}
      trigger={
        trigger ?? (
          <ToolbarButton
            data-slot="sort-selector"
            label={current}
            icon={icon}
            disclosure
            aria-label={`${label} ${current}`}
          />
        )
      }
      closeOnNavigation={closeOnNavigation}
      navigationAddress={navigationAddress}
      dropdownItems={children}
    />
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
