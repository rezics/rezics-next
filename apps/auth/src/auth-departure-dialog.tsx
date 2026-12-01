import { useRef, type ComponentProps, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from './paraglide/messages.js';

type PopupProps = Pick<ComponentProps<typeof AlertDialogContent>, 'finalFocus' | 'onKeyDownCapture' | 'ref'>;

type Props = PopupProps & {
  open: boolean;
  title: ReactNode;
  description: ReactNode;
  onStay: () => void;
  onLeave: () => void;
  stayLabel?: string;
  leaveLabel?: string;
};

const actionClass = 'h-auto min-h-11 min-w-0 max-w-full whitespace-normal wrap-anywhere';

/** The caller owns the navigation decision, attempt lifetime, and focus destination. */
export function AuthDepartureDialog({
  open,
  title,
  description,
  onStay,
  onLeave,
  stayLabel = m.auth_organization_departure_stay(),
  leaveLabel = m.auth_organization_departure_leave(),
  ...popupProps
}: Props) {
  const stay = useRef<HTMLButtonElement>(null);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onStay();
      }}
    >
      <AlertDialogContent
        {...popupProps}
        initialFocus={stay}
        className="w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain wrap-anywhere"
      >
        <div className="grid min-w-0 gap-2">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </div>
        <AlertDialogFooter className="min-w-0 sm:flex-wrap">
          <AlertDialogCancel ref={stay} data-stay className={actionClass}>
            {stayLabel}
          </AlertDialogCancel>
          <AlertDialogAction data-leave className={actionClass} onClick={onLeave}>
            {leaveLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
