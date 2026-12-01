import { useRef, type ComponentProps } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import {
  authDepartureActionClass,
  authDepartureActionsClass,
  authDeparturePanelClass,
  type DepartureChoiceProps,
} from './auth-departure-content';
import { m } from './paraglide/messages.js';

type PopupProps = Pick<ComponentProps<typeof AlertDialogContent>, 'finalFocus' | 'onKeyDownCapture' | 'ref'>;

type Props = PopupProps & DepartureChoiceProps & { open: boolean };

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
      <AlertDialogContent {...popupProps} initialFocus={stay} className={authDeparturePanelClass}>
        <div className="grid min-w-0 gap-2">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </div>
        <AlertDialogFooter className={authDepartureActionsClass}>
          <AlertDialogCancel ref={stay} data-stay className={authDepartureActionClass}>
            {stayLabel}
          </AlertDialogCancel>
          <AlertDialogAction data-leave className={authDepartureActionClass} onClick={onLeave}>
            {leaveLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
