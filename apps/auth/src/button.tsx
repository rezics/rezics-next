import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Spinner } from '@rezics/ui/shadcn/spinner';
import { cn } from '@rezics/ui/utils';
import { useSyncExternalStore, type ComponentProps } from 'react';

const subscribe = () => () => {};
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

type ButtonSize = NonNullable<ComponentProps<typeof Button>['size']>;
type ButtonVariant = NonNullable<ComponentProps<typeof Button>['variant']>;

export function authControlClass(size: ButtonSize = 'default', className?: string) {
  return cn(
    !size.startsWith('icon') && 'min-w-0 shrink',
    size === 'default' && 'ui-control',
    size === 'lg' && 'ui-control-lg',
    size === 'sm' && 'ui-control-sm',
    size === 'xs' && 'min-h-min max-w-full whitespace-normal',
    className,
  );
}

type AuthButtonProps = Omit<ComponentProps<typeof Button>, 'className'> & { className?: string };

export function AuthButton({ children, disabled, type = 'button', className, size, ...props }: AuthButtonProps) {
  const hydrated = useHydrated();
  const resolved = size ?? 'default';
  const icon = resolved.startsWith('icon');
  return (
    <Button
      {...props}
      size={size}
      type={type}
      disabled={disabled || (type === 'button' && !hydrated)}
      className={authControlClass(resolved, className)}
    >
      {props['aria-busy'] ? <Spinner aria-hidden="true" aria-label={undefined} role={undefined} /> : null}
      {icon ? children : <span className="min-w-0 wrap-anywhere">{children}</span>}
    </Button>
  );
}

export function authLinkClass(variant: ButtonVariant = 'outline', className?: string) {
  return cn(buttonVariants({ variant, size: 'default' }), authControlClass('default', className));
}
