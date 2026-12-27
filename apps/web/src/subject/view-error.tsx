import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Link, useLocation, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { extractLocaleFromUrl, getLocale } from '../paraglide/runtime.js';

const actionClass = 'ui-control text-center';

type RecoveryLocation = {
  href?: string;
  publicHref?: string;
  state?: { __TSR_key?: string | undefined; key?: string | undefined };
};

function recoveryVisit(location: RecoveryLocation) {
  const key = location.state?.__TSR_key ?? location.state?.key;
  const href = location.publicHref ?? location.href;
  return key && href ? JSON.stringify([key, href]) : location;
}

type RecoveryVisit = ReturnType<typeof recoveryVisit>;

type SubjectViewRecoveryRouter = {
  invalidate: () => Promise<unknown>;
  state: { location: RecoveryLocation; matches: readonly { status: string }[] };
};

export function createSubjectViewRecovery() {
  let active: { visit: RecoveryVisit; promise: Promise<void> } | null = null;
  return (router: SubjectViewRecoveryRouter, location: RecoveryLocation, reset: () => void) => {
    const visit = recoveryVisit(location);
    if (active?.visit === visit) return active.promise;
    let attempt: { visit: RecoveryVisit; promise: Promise<void> };
    const promise = Promise.resolve()
      .then(() => router.invalidate())
      .then(() => {
        if (
          active === attempt &&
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
  const publicAddress = new URL(location.publicHref ?? location.href, 'https://rezics.invalid');
  const options = { locale: extractLocaleFromUrl(publicAddress) ?? getLocale() };
  const router = useRouter();
  const headingId = useId();
  const recovery = useRef<ReturnType<typeof createSubjectViewRecovery> | null>(null);
  const [retryingVisit, setRetryingVisit] = useState<RecoveryVisit | null>(null);
  recovery.current ??= createSubjectViewRecovery();
  const visit = recoveryVisit(location);
  const retrying = retryingVisit === visit;
  const retry = async () => {
    setRetryingVisit(visit);
    try {
      await recovery.current!(router, location, reset);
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
            if (publicAddress.hash === '#literary-reader') {
              // A row and its previous windows belong to the interrupted reading position.
              if ('focus' in next) delete next.focus;
              if ('history' in next) delete next.history;
            }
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
