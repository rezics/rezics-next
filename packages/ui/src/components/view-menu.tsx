import { useId, useRef, type ReactNode } from 'react';
import {
  ChevronRightIcon,
  ListIcon,
  RectangleVerticalIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  Table2Icon,
} from 'lucide-react';
import { NativeDisclosureSummary } from '../patterns/native-disclosure.tsx';
import { RadioGroup, RadioGroupItem } from '../shadcn/radio-group.tsx';
import { Menu } from './menu.tsx';
import { ToolbarButton } from './toolbar.tsx';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';

type ViewOption<T extends string> = { value: T; label: string; icon: ReactNode };

type ViewProps<T extends string> = {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
};

/** Two immediate choices. An external view can leave both built-in choices unpressed. */
export function ViewPair<T extends string>({
  label,
  options,
  value,
  onValueChange,
  className,
  disabled,
}: Omit<ViewProps<T>, 'value'> & {
  value: T | undefined;
  options: readonly [ViewOption<T>, ViewOption<T>];
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="view-pair"
      className={cn('inline-flex items-center gap-0.5', className)}
    >
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          size="icon-sm"
          variant={option.value === value ? 'secondary' : 'ghost'}
          aria-label={option.label}
          aria-pressed={option.value === value}
          title={option.label}
          disabled={disabled ?? false}
          className="ui-touch-target aria-pressed:text-foreground aria-pressed:bg-muted text-muted-foreground"
          onClick={() => {
            if (option.value !== value) onValueChange(option.value);
          }}
        >
          <span aria-hidden="true" className="inline-flex">
            {option.icon}
          </span>
        </Button>
      ))}
    </div>
  );
}

export type ShelfView = 'large' | 'medium' | 'small' | 'list' | 'table';

type ViewPreset<T extends string> = ViewOption<T> & { dividerBefore?: boolean };

/** One cover preset sets both grid and size. */
export function shelfViewOptions(labels: Record<ShelfView, string>): ViewPreset<ShelfView>[] {
  return [
    { value: 'large', label: labels.large, icon: <RectangleVerticalIcon className="size-5" /> },
    { value: 'medium', label: labels.medium, icon: <RectangleVerticalIcon className="size-4" /> },
    { value: 'small', label: labels.small, icon: <RectangleVerticalIcon className="size-3" /> },
    { value: 'list', label: labels.list, icon: <ListIcon />, dividerBefore: true },
    { value: 'table', label: labels.table, icon: <Table2Icon /> },
  ];
}

/** A preset applies in one step. Keep Show open so several independent fields can be changed. */
export function ViewMenu<T extends string>({
  label,
  options,
  value,
  onValueChange,
  show,
  reset,
  compact,
  closeOnNavigation,
  className,
  disabled,
  layout,
}: ViewProps<T> & {
  options: readonly ViewPreset<T>[];
  show?: { label: string; content: ReactNode } | undefined;
  reset?: { label: string; onSelect: () => void } | undefined;
  compact?: boolean;
  closeOnNavigation?: boolean;
  layout?: string;
}) {
  const id = useId();
  const current = options.find((option) => option.value === value);
  const moving = useRef(false);
  if (!current) return null;
  const trigger = (
    <ToolbarButton
      label={label}
      title={`${label} · ${current.label}`}
      icon={current.icon}
      disclosure
      compact={!!compact}
      className={className}
      disabled={disabled ?? false}
      data-shelf-view={layout}
    />
  );
  if (disabled) return trigger;
  return (
    <Menu
      title={label}
      closeOnNavigation={!!closeOnNavigation}
      trigger={trigger}
      content={(close) => (
        <div data-slot="view-options" className="min-w-0">
          <RadioGroup
            aria-label={label}
            className="min-w-0 gap-0"
            value={value}
            onPointerDownCapture={() => {
              moving.current = false;
            }}
            onKeyDownCapture={(event) => {
              // Arrows step between radios. Allow repeated steps until Enter or Space confirms.
              moving.current = event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End';
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                close();
              }
            }}
            onValueChange={(next) => {
              const option = options.find((item) => item.value === next);
              if (option) onValueChange(option.value);
              if (!moving.current) close();
            }}
          >
            {options.map((option) => (
              <div key={option.value} className={option.dividerBefore ? 'mt-1 border-t pt-1' : undefined}>
                <label
                  htmlFor={`${id}-${option.value}`}
                  className="ui-menu-row cursor-pointer has-focus-visible:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-inset has-focus-visible:ring-ring"
                  onClick={() => {
                    if (option.value === value) close();
                  }}
                >
                  <RadioGroupItem
                    id={`${id}-${option.value}`}
                    value={option.value}
                    className="size-2 border-transparent data-checked:border-current data-checked:bg-current data-checked:text-foreground dark:bg-transparent dark:data-checked:bg-current [&>span]:hidden"
                  />
                  <span aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center">
                    {option.icon}
                  </span>
                  {option.label}
                </label>
              </div>
            ))}
          </RadioGroup>
          {show && (
            <details className="group/fields mt-1 min-w-0 border-t pt-1">
              <NativeDisclosureSummary className="ui-menu-row">
                <SlidersHorizontalIcon aria-hidden="true" className="ms-5" />
                {show.label}
                <ChevronRightIcon
                  aria-hidden="true"
                  className="ms-auto transition-transform group-open/fields:rotate-90"
                />
              </NativeDisclosureSummary>
              <div className="min-w-0 py-2 text-sm sm:px-3">{show.content}</div>
            </details>
          )}
          {reset && (
            <div className="mt-1 border-t pt-1">
              <Button
                type="button"
                variant="ghost"
                className="ui-menu-row"
                onClick={() => {
                  close();
                  reset.onSelect();
                }}
              >
                <RotateCcwIcon aria-hidden="true" className="ms-5" />
                {reset.label}
              </Button>
            </div>
          )}
        </div>
      )}
    />
  );
}
