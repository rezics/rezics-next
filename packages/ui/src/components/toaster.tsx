import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { Toast as ToastPrimitive } from '@base-ui/react/toast';
import { cn } from 'cn';
import type { ToastList } from '../shadcn/toast.tsx';

export const toast = ToastPrimitive.createToastManager();

// A portaled viewport cannot inherit the host's fixed navigation clearance.
const ToastBottomInset = createContext<(inset: string) => void>(() => {});

export function useSetToastBottomInset() {
  return useContext(ToastBottomInset);
}

export function ToastProvider({ ...props }: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider {...props} />;
}

export function ToastPortal({ ...props }: ToastPrimitive.Portal.Props) {
  return <ToastPrimitive.Portal data-slot="toast-portal" {...props} />;
}

export function ToastViewport({ className, ...props }: ToastPrimitive.Viewport.Props) {
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      className={cn(
        'pointer-events-none fixed inset-x-4 bottom-4 z-50 mx-auto w-auto max-w-sm wrap-anywhere outline-none sm:right-4 sm:left-auto sm:mx-0 sm:w-full',
        className,
      )}
      {...props}
    />
  );
}

let loadedList: typeof ToastList | undefined;

function ToastMessages({ closeLabel }: { closeLabel: string }) {
  const { toasts } = ToastPrimitive.useToastManager();
  const [list, setList] = useState<{ View: typeof ToastList } | { error: unknown } | undefined>(
    () => loadedList && { View: loadedList },
  );
  const active = toasts.length > 0;
  useLayoutEffect(() => {
    if (!active || list) return;
    let current = true;
    void import('../shadcn/toast.tsx').then(
      ({ ToastList: View }) => {
        loadedList = View;
        if (current) setList({ View });
      },
      (error: unknown) => {
        if (current) setList({ error });
      },
    );
    return () => {
      current = false;
    };
  }, [active, list]);
  if (list && 'error' in list) throw list.error;
  return list ? <list.View closeLabel={closeLabel} toasts={toasts} /> : null;
}

export function Toaster({
  children,
  closeLabel = 'Close toast',
  viewportLabel = 'Notifications',
  toastManager = toast,
  ...props
}: ToastPrimitive.Provider.Props & { closeLabel?: string; viewportLabel?: string }) {
  const [bottomInset, setBottomInset] = useState('0px');
  return (
    <ToastProvider toastManager={toastManager} {...props}>
      <ToastBottomInset.Provider value={setBottomInset}>{children}</ToastBottomInset.Provider>
      <ToastPortal>
        <ToastViewport
          aria-label={viewportLabel}
          // Keep sliding and swiping toasts out of navigation's hit area, including during dismissal.
          style={
            bottomInset === '0px'
              ? undefined
              : {
                  bottom: `calc(1rem + ${bottomInset})`,
                  clipPath: 'inset(-100vmax -100vmax -1rem)',
                }
          }
        >
          <ToastMessages closeLabel={closeLabel} />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  );
}
