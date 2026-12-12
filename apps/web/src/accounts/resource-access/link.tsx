import { useQueryClient } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import { KeyRound } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session';
import { getLocale } from '../../paraglide/runtime.js';
import { postCommandSessionSource } from '../../threads/post-command-lifetime';
import { readResourceAccess } from './actions';
import type { AccessSnapshot } from './data';
import { reviewRequest } from './request';
import { accessSource } from './return';

/** Public pages learn only whether this caller can open a fresh review, after hydration. */
export function ResourceAccessLink({ resourceId }: { resourceId: string }) {
  const { state, subject } = useSession();
  const source = postCommandSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const address = useRouterState({ select: (state) => state.location.publicHref });
  const locale = getLocale();
  const [admission, setAdmission] = useState<{
    source: typeof source;
    subject: string;
    revision: number;
    locale: string;
    resource: AccessSnapshot['resource'];
  } | null>(null);
  useEffect(() => {
    const caller = new AbortController();
    setAdmission(null);
    if (state === 'signed-in' && subject && source.read()?.subject === subject)
      void reviewRequest((signal) => readResourceAccess({ data: { resourceId }, signal }), caller.signal).then(
        (result) => {
          if (caller.signal.aborted || source.snapshot() !== revision || result.status !== 'ready') return;
          if (result.page.resource.id === resourceId && result.page.authority.accountId === subject)
            setAdmission({ source, subject, revision, locale, resource: result.page.resource });
        },
      );
    return () => caller.abort();
  }, [state, subject, source, resourceId, revision, locale]);
  if (
    state !== 'signed-in' ||
    admission?.source !== source ||
    admission.subject !== subject ||
    admission.revision !== revision ||
    admission.resource.id !== resourceId ||
    admission.locale !== locale
  )
    return null;
  const from = accessSource(address, admission.resource, locale);
  return (
    <Link
      className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md text-sm font-medium wrap-anywhere text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      to="/access/$resourceId"
      params={{ resourceId }}
      search={from ? { from } : {}}
      preload={false}
      onClick={(event) => {
        if (source.snapshot() !== revision) event.preventDefault();
      }}
    >
      <KeyRound aria-hidden="true" className="size-4 shrink-0" />
      {m.access_heading()}
    </Link>
  );
}
