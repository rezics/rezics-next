import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Link, useLocation, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale, isLocale } from '../paraglide/runtime.js';

const actionClass = 'max-w-full whitespace-normal wrap-anywhere text-center';

type RecoveryLocation = { href?: string; state?: { __TSR_key?: string; key?: string } };

function recoveryVisit(location: RecoveryLocation) {
  const key = location.state?.__TSR_key ?? location.state?.key;
  return key && location.href ? JSON.stringify([key, location.href]) : location;
}

type SubjectViewRecoveryRouter = {
  invalidate: () => Promise<unknown>;
  state: { location: RecoveryLocation; matches: readonly { status: string }[] };
};

export function createSubjectViewRecovery() {
  let active: { visit: string | RecoveryLocation; promise: Promise<void> } | null = null;
  return (router: SubjectViewRecoveryRouter, location: RecoveryLocation, reset: () => void) => {
    const visit = recoveryVisit(location);
    if (active && active.visit === visit) return active.promise;
    let attempt: { visit: string | RecoveryLocation; promise: Promise<void> };
    const promise = Promise.resolve()
      .then(() => router.invalidate())
      .then(() => {
        if (
          recoveryVisit(router.state.location) === visit &&
          router.state.matches.every((match) => match.status === 'success')
        )
          reset();
      })
      .finally(() => {
        if (active === attempt) active = null;
      });
    attempt = { visit, promise };
    active = attempt;
    return promise;
  };
}

/** Restart requests a new authorized first page; it supplies no successful read or permission. */
export function SubjectViewError({ reset }: ErrorComponentProps) {
  const location = useLocation();
  const router = useRouter();
  const prefix = location.pathname.split('/')[1];
  const options = { locale: isLocale(prefix) ? prefix : getLocale() };
  const headingId = useId();
  const recovery = useRef<ReturnType<typeof createSubjectViewRecovery> | null>(null);
  const [retryingVisit, setRetryingVisit] = useState<object | null>(null);
  recovery.current ??= createSubjectViewRecovery();
  const retrying = retryingVisit === location;
  const retry = async () => {
    const visit = location;
    setRetryingVisit(visit);
    try {
      await recovery.current!(router, visit, reset);
    } catch {
      // Keep failures unavailable and retryable without exposing their causes.
    } finally {
      setRetryingVisit((current) => (current === visit ? null : current));
    }
  };
  return (
    <article aria-labelledby={headingId} className="mx-auto w-full max-w-2xl space-y-6 px-6 py-12">
      <h1 id={headingId} className="text-2xl font-semibold text-balance break-words">
        {m.subject_view_unavailable({}, options)}
      </h1>
      <div className="flex flex-wrap items-center gap-5">
        {/* Keep the action label stable while disabled, avoiding new locale copy for pending state. */}
        <Button
          type="button"
          onClick={() => void retry()}
          disabled={retrying}
          aria-busy={retrying}
          className={actionClass}
        >
          {m.subject_view_retry({}, options)}
        </Button>
        <Link
          to={location.pathname}
          search={(previous) => {
            const next = { ...previous };
            delete next.cursor;
            return next;
          }}
          hash={location.hash}
          className={cn(buttonVariants({ variant: 'outline' }), actionClass)}
        >
          {m.subject_view_restart({}, options)}
        </Link>
      </div>
    </article>
  );
}
