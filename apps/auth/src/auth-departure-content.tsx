import type { ReactNode, Ref } from 'react';
import { AuthButton } from './button';
import { m } from './paraglide/messages.js';

export type DepartureCopy = {
  title: ReactNode;
  description: ReactNode;
  stayLabel?: string;
  leaveLabel?: string;
};

export const authDeparturePanelClass =
  'w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain wrap-anywhere';
export const authDepartureActionsClass = 'min-w-0 sm:flex-wrap';
export const authDepartureActionClass = 'h-auto min-h-11 min-w-0 max-w-full whitespace-normal wrap-anywhere';

export type DepartureChoiceProps = DepartureCopy & {
  onStay: () => void;
  onLeave: () => void;
};

export function AuthDepartureContent({
  title,
  description,
  titleId,
  descriptionId,
  stayLabel = m.auth_organization_departure_stay(),
  leaveLabel = m.auth_organization_departure_leave(),
  stayRef,
  leaveRef,
  onStay,
  onLeave,
}: DepartureChoiceProps & {
  titleId: string;
  descriptionId: string;
  stayRef: Ref<HTMLButtonElement>;
  leaveRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <>
      <div className="grid min-w-0 gap-2">
        <h2 id={titleId} className="font-heading text-lg font-medium">
          {title}
        </h2>
        <div id={descriptionId} className="text-sm text-muted-foreground">
          {description}
        </div>
      </div>
      <div className={`flex flex-col-reverse gap-2 sm:flex-row sm:justify-end ${authDepartureActionsClass}`}>
        <AuthButton
          ref={stayRef}
          type="button"
          variant="outline"
          data-stay
          className={authDepartureActionClass}
          onClick={onStay}
        >
          {stayLabel}
        </AuthButton>
        <AuthButton ref={leaveRef} type="button" data-leave className={authDepartureActionClass} onClick={onLeave}>
          {leaveLabel}
        </AuthButton>
      </div>
    </>
  );
}
