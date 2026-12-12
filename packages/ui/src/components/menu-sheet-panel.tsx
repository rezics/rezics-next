import { useId, type ComponentProps, type MouseEventHandler, type ReactNode, type Ref } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { BottomSheet } from './bottom-sheet.tsx';
import { Button } from '../shadcn/button.tsx';
import { Field, FieldLabel } from '../shadcn/field.tsx';
import { RadioGroup, RadioGroupItem } from '../shadcn/radio-group.tsx';
import { Separator } from '../shadcn/separator.tsx';
import { EntryLabel, entryLinkProps } from './menu-entry-label.tsx';
import type { MenuEntry } from './menu.tsx';

const sheetEntryClassName = 'min-w-0 whitespace-normal text-start h-auto min-h-11 w-full justify-start gap-2.5 rounded-xl py-2';

export function MenuBottomSheet({
  open,
  onOpenChange,
  title,
  page,
  resolvedBackLabel,
  goBack,
  physicalNavigationHost,
  closeAfterNavigation,
  content,
  entries,
  openSubmenu,
  close,
  select,
}: {
  open: boolean;
  onOpenChange: ComponentProps<typeof BottomSheet>['onOpenChange'];
  title: string;
  page?: { label: string; entries: MenuEntry[] } | undefined;
  resolvedBackLabel: string;
  goBack: () => void;
  physicalNavigationHost: Ref<HTMLDivElement>;
  closeAfterNavigation: MouseEventHandler<HTMLDivElement>;
  content: ReactNode;
  entries: MenuEntry[];
  openSubmenu: (entry: Extract<MenuEntry, { type: 'submenu' }>) => void;
  close: () => void;
  select: (entry: MenuEntry) => void;
}) {
  const radioName = useId();
  return (
    <BottomSheet
      finalFocus={false}
      open={open}
      onOpenChange={onOpenChange}
      title={page?.label ?? title}
      before={
        page ? (
          <Button variant="ghost" size="sm" className="ui-control-sm shrink-0" onClick={goBack}>
            ‹ {resolvedBackLabel}
          </Button>
        ) : undefined
      }
    >
      <div
        ref={physicalNavigationHost}
        className="flex min-w-0 max-w-full flex-col"
        onClickCapture={closeAfterNavigation}
      >
        {content !== undefined && !page
          ? content
          : (page?.entries ?? entries).map((entry, index) => {
              if (entry.type === 'separator') return <Separator key={index} className="my-1" />;
              if (entry.type === 'radio')
                return (
                  <RadioGroup
                    key={index}
                    aria-label={entry.label}
                    value={entry.value}
                    onValueChange={(value) => {
                      entry.onValueChange(value);
                      close();
                    }}
                    className="min-w-0 gap-0"
                  >
                    {entry.options.map((option) => (
                      <Field
                        key={option.value}
                        orientation="horizontal"
                        className="min-w-0 items-center gap-2.5 rounded-xl px-3 hover:bg-muted"
                      >
                        <RadioGroupItem id={`${radioName}-${index}-${option.value}`} value={option.value} />
                        <FieldLabel
                          htmlFor={`${radioName}-${index}-${option.value}`}
                          lang={option.lang}
                          className="min-h-11 w-full min-w-0 items-center text-start text-sm"
                        >
                          <EntryLabel label={option.label} />
                        </FieldLabel>
                      </Field>
                    ))}
                  </RadioGroup>
                );
              if (entry.type === 'submenu')
                return (
                  <Button
                    key={index}
                    variant="ghost"
                    className={sheetEntryClassName}
                    onClick={() => {
                      openSubmenu(entry);
                    }}
                  >
                    <EntryLabel label={entry.label} />
                    <ChevronRightIcon aria-hidden="true" className="shrink-0" />
                  </Button>
                );
              if (entry.type === 'link')
                return (
                  <Button
                    key={index}
                    variant="ghost"
                    className={`${sheetEntryClassName} aria-disabled:pointer-events-none aria-disabled:opacity-50`}
                    nativeButton={false}
                    disabled={entry.disabled}
                    render={
                      <a {...entryLinkProps(entry)} role="link" onClick={entry.disabled ? undefined : () => close()} />
                    }
                  >
                    <EntryLabel
                      label={entry.label}
                      icon={entry.icon}
                      {...(entry.current === undefined ? {} : { current: entry.current })}
                    />
                  </Button>
                );
              return (
                <Button
                  key={index}
                  variant={entry.type === 'destructive' ? 'destructive' : 'ghost'}
                  className={sheetEntryClassName}
                  disabled={entry.disabled}
                  aria-current={entry.current ? 'page' : undefined}
                  onClick={() => select(entry)}
                >
                  <EntryLabel
                    label={entry.label}
                    icon={entry.icon}
                    {...(entry.current === undefined ? {} : { current: entry.current })}
                  />
                </Button>
              );
            })}
      </div>
    </BottomSheet>
  );
}
