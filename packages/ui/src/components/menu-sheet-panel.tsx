import { useId, type ComponentProps, type MouseEventHandler, type ReactNode, type Ref } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { DrawerPanel } from './bottom-sheet.tsx';
import { Button } from '../shadcn/button.tsx';
import { Field, FieldLabel } from '../shadcn/field.tsx';
import { RadioGroup, RadioGroupItem } from '../shadcn/radio-group.tsx';
import { Separator } from '../shadcn/separator.tsx';
import { EntryLabel, entryLinkProps, menuRadioClass } from './menu-entry-label.tsx';
import type { MenuEntry } from './menu.tsx';

export function MenuSheet({
  side,
  open,
  onOpenChange,
  title,
  description,
  identity,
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
  side: 'bottom' | 'left';
  open: boolean;
  onOpenChange: ComponentProps<typeof DrawerPanel>['onOpenChange'];
  title: string;
  description: ReactNode;
  identity?: string | undefined;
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
    <DrawerPanel
      side={side}
      finalFocus={false}
      open={open}
      onOpenChange={onOpenChange}
      title={page?.label ?? title}
      description={description}
      identity={page ? undefined : identity}
      before={
        page ? (
          <Button variant="ghost" size="sm" className="ui-control-sm shrink-0" onClick={goBack}>
            <span aria-hidden="true">‹</span> {resolvedBackLabel}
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
                        className="min-w-0 items-center gap-2.5 rounded-xl px-3 hover:bg-muted has-focus-visible:bg-muted"
                        onClickCapture={(event) => {
                          if (option.value !== entry.value) return;
                          // A checked row emits no change. Its label must not refocus the exiting radio.
                          event.preventDefault();
                          close();
                        }}
                      >
                        <RadioGroupItem
                          className={menuRadioClass}
                          id={`${radioName}-${index}-${option.value}`}
                          value={option.value}
                          // These choices can navigate or write data. Arrows move focus only.
                          onFocus={(event) => event.preventBaseUIHandler()}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') event.currentTarget.click();
                          }}
                        />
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
                    className="ui-menu-row min-h-11"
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
                    className="ui-menu-row min-h-11 aria-disabled:pointer-events-none"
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
                  data-variant={entry.type}
                  className="ui-menu-row min-h-11"
                  disabled={entry.disabled}
                  focusableWhenDisabled={entry.keepOpen === true}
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
    </DrawerPanel>
  );
}
