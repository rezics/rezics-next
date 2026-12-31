import * as D from '../shadcn/dropdown-menu.tsx';
import { EntryLabel, MenuChoiceMark, entryLinkProps } from './menu-entry-label.tsx';
import type { MenuEntry } from './menu.tsx';

export { DropdownMenuContent } from '../shadcn/dropdown-menu.tsx';
export { PopoverContent } from '../shadcn/popover.tsx';

export const entryPanelClassName =
  'w-max min-w-[min(8rem,var(--available-width))] max-w-[min(24rem,var(--available-width))]';
const entryRowClassName = 'ui-touch-target min-h-9 min-w-0 gap-2.5 text-start font-medium whitespace-normal';

export function DropdownEntries({
  entries,
  select,
  close,
}: {
  entries: MenuEntry[];
  select: (entry: MenuEntry) => void;
  close: () => void;
}) {
  return entries.map((entry, index) => {
    if (entry.type === 'separator') return <D.DropdownMenuSeparator key={index} />;
    if (entry.type === 'radio')
      return (
        <D.DropdownMenuRadioGroup
          key={index}
          aria-label={entry.label}
          value={entry.value}
          onValueChange={(value) => {
            entry.onValueChange(value);
            close();
          }}
        >
          {entry.options.map((option) => (
            <D.DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              lang={option.lang}
              className={`${entryRowClassName} pr-3 [&>[data-slot=dropdown-menu-radio-item-indicator]]:hidden`}
            >
              <MenuChoiceMark selected={entry.value === option.value} />
              <EntryLabel label={option.label} />
            </D.DropdownMenuRadioItem>
          ))}
        </D.DropdownMenuRadioGroup>
      );
    if (entry.type === 'submenu')
      return (
        <D.DropdownMenuSub key={index}>
          <D.DropdownMenuSubTrigger className={entryRowClassName}>
            <EntryLabel label={entry.label} />
          </D.DropdownMenuSubTrigger>
          <D.DropdownMenuSubContent className={entryPanelClassName}>
            <DropdownEntries entries={entry.entries} select={select} close={close} />
          </D.DropdownMenuSubContent>
        </D.DropdownMenuSub>
      );
    if (entry.type === 'link')
      return (
        <D.DropdownMenuItem
          key={index}
          className={entryRowClassName}
          disabled={entry.disabled}
          render={<a {...entryLinkProps(entry)} />}
        >
          <EntryLabel
            label={entry.label}
            icon={entry.icon}
            {...(entry.current === undefined ? {} : { current: entry.current })}
          />
        </D.DropdownMenuItem>
      );
    return (
      <D.DropdownMenuItem
        key={index}
        className={entryRowClassName}
        disabled={entry.disabled}
        aria-current={entry.current ? 'page' : undefined}
        closeOnClick={!entry.keepOpen}
        variant={entry.type === 'destructive' ? 'destructive' : 'default'}
        onClick={() => select(entry)}
      >
        <EntryLabel
          label={entry.label}
          icon={entry.icon}
          {...(entry.current === undefined ? {} : { current: entry.current })}
        />
      </D.DropdownMenuItem>
    );
  });
}
