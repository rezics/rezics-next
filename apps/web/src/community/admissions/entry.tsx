import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { LockKeyhole } from 'lucide-react';
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { browserObservation } from '../../reader/lifetime/index';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { websiteEntryReturn, websiteSignInHref } from '../../session/return-target';
import { PageHeading } from '../../shell/page-heading';
import { PendingPage } from '../../shell/pending';
import { realmReference } from '../realm-place';
import { RealmLinkNotFound } from '../realm-link-recovery';
import { MyAdmissionPanel } from './personal';
import type { AdmissionOwner } from './operation';
import type { IntroductionRead } from './route-read';
import type { RealmIntroduction } from './preview';
import { browserAdmissions } from './source';

function Heading({ title, address }: { title: string; address?: string | null }) {
  return (
    <header className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <LockKeyhole aria-hidden="true" className="size-4" />
        {m.realm_policy_private()}
      </p>
      <PageHeading className="text-2xl leading-tight sm:text-3xl">
        <bdi>{title}</bdi>
      </PageHeading>
      {address && (
        <p dir="ltr" className="text-sm text-muted-foreground">
          <bdi>{address}</bdi>
        </p>
      )}
    </header>
  );
}

function RealmIntroductionPage({
  introduction,
  owner,
  signInHref,
  openRealm,
  missing,
  unavailable,
}: {
  introduction: RealmIntroduction | null;
  owner: AdmissionOwner | null;
  signInHref?: string | undefined;
  openRealm: () => void;
  missing?: ReactNode;
  unavailable: boolean;
}) {
  return (
    <article className="mx-auto w-full min-w-0 max-w-2xl space-y-5 px-4 py-6 sm:px-6 sm:py-10 [overflow-wrap:anywhere]">
      {introduction && (
        <>
          <Heading
            title={introduction.title}
            address={introduction.address ? realmReference(introduction.realmId, introduction.address) : null}
          />
          {introduction.publicDescription && (
            <p dir="auto" className="max-w-prose whitespace-pre-wrap leading-7">
              {introduction.publicDescription}
            </p>
          )}
        </>
      )}
      <section aria-label={m.realm_membership_label()} className={introduction ? 'space-y-3 border-t pt-5' : ''}>
        {owner ? (
          <MyAdmissionPanel
            owner={owner}
            openRealm={openRealm}
            {...(!introduction && { hidden: { heading: (title: string) => <Heading title={title} />, missing } })}
          />
        ) : introduction && signInHref ? (
          <>
            <p>
              {introduction.joinPolicy === 'approval_required'
                ? m.realm_entry_sign_in()
                : introduction.joinPolicy === 'closed'
                  ? m.realm_policy_closed()
                  : m.realm_policy_invite()}
            </p>
            <a className={buttonVariants({ className: 'ui-control' })} href={signInHref}>
              {m.account_sign_in()}
            </a>
          </>
        ) : unavailable ? (
          <>
            <p role="status">{m.realm_membership_unavailable()}</p>
            <Button type="button" variant="outline" className="ui-control" onClick={openRealm}>
              {m.managed_refresh()}
            </Button>
          </>
        ) : (
          <p role="status">{m.realm_membership_loading()}</p>
        )}
      </section>
    </article>
  );
}

export function RealmEntry({ initial }: { initial: IntroductionRead }) {
  const router = useRouter();
  const location = useLocation();
  const { state, subject, csrfToken } = useSession();
  const observation = browserObservation(useQueryClient());
  const snapshot = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  const reader = snapshot.state === 'signed-in' ? snapshot.observation : null;
  const id = reader?.id ?? null;
  const source = useMemo(
    () => (subject && csrfToken ? browserAdmissions(subject, csrfToken) : null),
    [subject, csrfToken, id],
  );
  const locale = getLocale();
  const attempted = useRef<number | null | undefined>(undefined);
  const stale = id !== initial.checkedReader;
  useEffect(() => {
    if (!stale || state === 'unknown' || router.state.location.href !== location.href || attempted.current === id)
      return;
    attempted.current = id;
    void router.invalidate();
  }, [id, stale, state, router, location.href]);
  if (stale) return <PendingPage />;
  const owner =
    source && reader && state === 'signed-in' && reader.subject === source.reader
      ? {
          realmId: initial.realmId,
          source,
          current: () => {
            const now = observation.getSnapshot();
            return (
              now.state === 'signed-in' &&
              now.observation === reader &&
              getLocale() === locale &&
              router.state.location.href === location.href
            );
          },
        }
      : null;
  return (
    <RealmIntroductionPage
      key={JSON.stringify([initial.realmId, id, locale, location.href])}
      introduction={initial.introduction}
      owner={owner}
      unavailable={state === 'unavailable' || (state === 'signed-in' && (!subject || !csrfToken))}
      signInHref={state === 'signed-out' ? websiteSignInHref(websiteEntryReturn(location.publicHref)) : undefined}
      openRealm={() => void router.invalidate()}
      missing={<RealmLinkNotFound data={{ checkedReader: id }} />}
    />
  );
}
