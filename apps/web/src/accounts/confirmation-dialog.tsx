import { useRef, type ComponentProps, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';

type Props = Pick<ComponentProps<typeof AlertDialogContent>, 'finalFocus'> & {
  open: boolean;
  title: ReactNode;
  description: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  children?: ReactNode;
};

const actionClass = 'h-auto min-h-11 min-w-0 w-full max-w-full whitespace-normal wrap-anywhere sm:w-auto';

/** The account workflow supplies the current decision, facts, and permitted action. */
export function AccountConfirmationDialog({
  open,
  title,
  description,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  finalFocus,
  children,
}: Props) {
  const cancel = useRef<HTMLButtonElement>(null);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
    >
      <AlertDialogContent
        initialFocus={cancel}
        finalFocus={finalFocus}
        className="min-w-0 w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-w-sm overflow-y-auto overscroll-contain pb-[max(1.5rem,env(safe-area-inset-bottom))] wrap-anywhere sm:max-w-lg"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter className="min-w-0 sm:flex-wrap">
          <AlertDialogCancel ref={cancel} type="button" className={actionClass}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction type="button" className={actionClass} onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
