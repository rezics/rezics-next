import { ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { websiteSignInHref } from '../../session/return-target';
import { correctionTaskId, correctionTaskTarget, type CorrectionTask } from './correction-field-address';
import { CorrectionFieldVisit, useCorrectionReturn } from './correction-field-return';
import { createContext, useContext, useRef, type ReactNode } from 'react';
import { useLocation } from '@tanstack/react-router';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { CorrectionEntry } from './correction-entry';

const VisitAddress = createContext<string | undefined>(undefined);

/** Only the route knows the canonical public address, including its validated return intent. */
export function SpecialistVisit({ children }: { children: ReactNode }) {
  const address = useLocation({ select: (location) => location.publicHref });
  return (
    <VisitAddress.Provider value={address}>
      <CorrectionFieldVisit>{children}</CorrectionFieldVisit>
    </VisitAddress.Provider>
  );
}

export function SpecialistSignIn({
  locale,
  label,
  fallback,
}: {
  locale: string;
  label?: string;
  fallback?: string | undefined;
}) {
  const returnTo = useContext(VisitAddress) ?? fallback;
  return returnTo ? (
    <CorrectionEntry returnTo={returnTo} label={label ?? m.facts_title({}, { locale: locale as never })} />
  ) : null;
}

export const specialistPage =
  'mx-auto w-full min-w-0 max-w-4xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-8 [overflow-wrap:anywhere]';
export const specialistHeading = 'font-sans text-base tracking-normal text-muted-foreground sm:text-lg';
export const specialistTitle =
  'min-w-0 max-w-full font-sans text-2xl font-semibold leading-tight tracking-tight sm:text-3xl [overflow-wrap:anywhere]';
export const specialistLink =
  'max-w-full whitespace-normal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [overflow-wrap:anywhere]';
export const specialistRow =
  'grid min-w-0 gap-x-5 gap-y-1 py-3 sm:grid-cols-[minmax(8rem,28%)_minmax(0,1fr)] [overflow-wrap:anywhere]';

/** Closing a task must never dispose of its private draft, sealed command or review. */
export function ProfileTask({
  task,
  guestReturnTo,
  label,
  children,
  visible = true,
  expanded,
}: {
  task?: CorrectionTask;
  guestReturnTo?: string | undefined;
  label: string;
  children: ReactNode;
  visible?: boolean;
  expanded?: boolean | undefined;
}) {
  const address = useContext(VisitAddress);
  const trigger = useRef<HTMLElement>(null);
  const id = task && correctionTaskId(task);
  const returned = useCorrectionReturn(trigger, id, visible && !guestReturnTo);
  const labelClass =
    'ui-touch-target min-h-10 scroll-mt-24 cursor-pointer content-center py-2 font-sans text-base font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(max-width:639px)_and_(pointer:coarse)]:min-h-11';
  if (guestReturnTo !== undefined) {
    if (!visible || !guestReturnTo || !task) return null;
    return (
      <div className="min-w-0 border-t border-border">
        <Button
          nativeButton={false}
          variant="link"
          className={
            labelClass +
            ' h-auto w-full justify-start gap-1.5 whitespace-normal wrap-anywhere px-0 text-start text-foreground'
          }
          render={<a role="link" href={websiteSignInHref(correctionTaskTarget(address ?? guestReturnTo, task))} />}
        >
          {label}
          <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
        </Button>
      </div>
    );
  }
  return (
    <details data-slot="specialist-task" hidden={!visible} open={expanded} className="min-w-0 border-t border-border">
      {visible && (
        <NativeDisclosureSummary
          ref={trigger}
          id={id}
          className={
            returned
              ? labelClass + ' focus:bg-muted focus:outline-2 focus:outline-offset-2 focus:outline-ring'
              : labelClass
          }
        >
          {label}
        </NativeDisclosureSummary>
      )}
      <div className="min-w-0 space-y-4 py-4">{children}</div>
    </details>
  );
}

/** Keep unfilled definitions discoverable without presenting them as current assertions. */
export function UnfilledFields({
  locale,
  fields,
}: {
  locale: string;
  fields: { id: string; text: string; lang: string | null }[];
}) {
  const o = { locale: locale as never };
  if (!fields.length) return null;
  return (
    <NativeDisclosure label={m.rw_screen_missing_fields({}, o)} className="border-t border-border">
      <p className="text-muted-foreground">{m.facts_no_value({}, o)}</p>
      <ul className="mt-2 grid gap-x-5 gap-y-2 sm:grid-cols-2">
        {fields.map((field) => (
          <li key={field.id} lang={field.lang ?? undefined}>
            {field.text}
          </li>
        ))}
      </ul>
    </NativeDisclosure>
  );
}
