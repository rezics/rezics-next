import { useMemo, useRef, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../session/query';
import { getLocale } from '../../paraglide/runtime.js';
import { realmMembersLifetimeSource } from './lifetime';
import { browserRealmMembersSource } from './native-source';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { GovernanceReturn, GovernanceSignIn, GovernanceLoading } from './governance-return';
import { RealmMembersPage } from './page';
const serverRevision = () => 0;

/** Caller lifetime is independent of native enumeration admission; the source binds the admitted session viewer. */
export function RealmMembersPanel({ realmId }: { realmId: string }) {
  const client = useQueryClient();
  const session = useSession();
  const { state, subject, csrfToken } = session;
  const lifetime = useMemo(() => realmMembersLifetimeSource(client, subject), [client, subject]);
  const pageSource = useMemo(() => browserRealmMembersSource(subject, csrfToken), [subject, csrfToken]);
  const revision = useSyncExternalStore(lifetime.subscribe, lifetime.snapshot, serverRevision);
  const locale = getLocale();
  const caller = useMemo(
    () => lifetime.capture({ state, subject: subject ?? null, csrfToken }, () => getLocale() === locale),
    [lifetime, revision, locale, state, subject, csrfToken],
  );
  const previous = useRef(caller);
  if (previous.current !== caller) {
    previous.current.retire();
    previous.current = caller;
  }
  if (state === 'signed-out' || state === 'unknown') {
    return (
      <article className="mx-auto w-full min-w-0 max-w-4xl space-y-4 px-4 py-4 sm:px-6">
        <GovernanceReturn realmId={realmId} />
        <PageHeading className="text-2xl sm:text-3xl">{m.realm_members_heading()}</PageHeading>
        {state === 'unknown' ? (
          <>
            <p role="status">{m.realm_members_loading()}</p>
            <GovernanceLoading />
          </>
        ) : (
          <>
            <p className="max-w-prose text-muted-foreground">{m.rw_governance_members_sign_in()}</p>
            <GovernanceSignIn />
          </>
        )}
      </article>
    );
  }
  return <RealmMembersPage realmId={realmId} source={pageSource} caller={caller} locale={locale} />;
}
