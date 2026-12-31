import { Menu } from '@rezics/ui/menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ChevronDownIcon, XIcon } from 'lucide-react';
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';

/** Keep ordinary links and forms reachable in the server document before Menu can handle events. */
export function DocumentMenu({
  title,
  label = title,
  trigger,
  children,
  interactive = false,
}: {
  title: string;
  label?: ReactNode;
  trigger?: ReactElement<{ popoverTarget?: string }>;
  children: ReactNode | ((close: () => void) => ReactNode);
  interactive?: boolean;
}) {
  const id = useId();
  const style = 'ui-control-sm max-w-full gap-1 px-1.5';
  const content = (
    <>
      {label}
      <ChevronDownIcon aria-hidden />
    </>
  );
  if (interactive) {
    return (
      <Menu
        title={title}
        closeOnNavigation
        content={children}
        trigger={
          trigger ?? (
            <Button type="button" variant="ghost" size="sm" className={style}>
              {content}
            </Button>
          )
        }
      />
    );
  }
  return (
    <>
      {trigger ? (
        cloneElement(trigger, { popoverTarget: id })
      ) : (
        <button
          type="button"
          popoverTarget={id}
          className={buttonVariants({ variant: 'ghost', size: 'sm', className: style })}
        >
          {content}
        </button>
      )}
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={title}
        className="fixed inset-0 m-auto max-h-[85dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg wrap-anywhere"
      >
        <div className="flex items-center justify-between gap-2">
          <strong>{title}</strong>
          <button
            type="button"
            popoverTarget={id}
            popoverTargetAction="hide"
            aria-label={m.library_destination_close()}
            className={buttonVariants({ variant: 'ghost', size: 'icon', className: 'ui-touch-target' })}
          >
            <XIcon aria-hidden />
          </button>
        </div>
        {typeof children === 'function' ? children(() => {}) : children}
      </div>
    </>
  );
}
