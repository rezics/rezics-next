import { ResourceDetails } from '../../resource-details';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  ContentSection,
  ContentSectionHeader,
  ContentSectionTitle,
  ContentSectionDescription,
  ContentSectionBody,
} from '@rezics/ui/content-section';
import { useId, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { routedId } from '../resource-access/data';
import type { Page } from './data';

/** Only an existing local erasure route can be a sign-in return; selection never supplies authority. */
export function erasureSignInHref(returnTo = '/') {
  let path = '/';
  if (returnTo.startsWith('/') && !/[\\\u0000-\u0020\u007f]/u.test(returnTo)) {
    const match = new RegExp(`^/(?:(${locales.join('|')})/)?platform/accounts/([^/]+)/erasure$`).exec(
      returnTo.split(/[?#]/u)[0]!,
    );
    if (match && routedId(match[2])) path = returnTo;
  }
  return `/auth/sign-in?return_to=${encodeURIComponent(path)}`;
}

function participantLabel(name: string) {
  const labels: Record<string, () => string> = {
    access: m.erasure_participant_access,
    auth: m.erasure_participant_auth,
    library: m.erasure_participant_library,
    commerce: m.erasure_participant_commerce,
    content: m.erasure_participant_content,
    community: m.erasure_participant_community,
    semantic: m.erasure_participant_semantic,
    search: m.erasure_participant_search,
    imports: m.erasure_participant_imports,
    'shared-history': m.erasure_participant_history,
    delivery: m.erasure_participant_delivery,
  };
  return Object.hasOwn(labels, name) ? (
    labels[name]!()
  ) : (
    <>
      {m.erasure_participant_other()} <code className="text-sm">{name}</code>
    </>
  );
}

function statusText(status: Page['status']) {
  switch (status) {
    case 'loading':
      return m.erasure_loading();
    case 'signed-out':
      return m.erasure_signed_out();
    case 'denied':
      return m.erasure_denied();
    case 'missing':
      return m.erasure_missing();
    default:
      return m.erasure_unavailable();
  }
}
function date(value: string) {
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(getLocale(), {
        dateStyle: 'medium',
        timeStyle: 'long',
        timeZone: 'UTC',
      }).format(new Date(value))}
    </time>
  );
}
export function ErasureProgressView({
  page,
  reload,
  returnTo,
  sessionRecovery = false,
}: {
  page: Page;
  reload?: (() => void) | undefined;
  returnTo?: string | undefined;
  sessionRecovery?: boolean;
}) {
  // An instance owns its targets even when another view shows the same account.
  // IDs describe UI relationships only; they never supply account authority.
  const id = useId();
  const progress = useRef<HTMLElement>(null);
  const progressId = `${id}-progress`;
  const titleId = `${id}-title`;
  const statusId = `${id}-status`;
  const participantsId = `${id}-participants`;
  const retainedId = `${id}-retained`;
  const remainingId = `${id}-remaining`;
  const value = page.status === 'ready' ? page.value : null;
  return (
    <article className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-6 pb-8 [overflow-wrap:anywhere]">
      <header className="flex flex-col gap-3">
        <PageHeading id={titleId}>{m.erasure_title()}</PageHeading>
        {page.status === 'ready' && (
          <dl className="flex flex-wrap gap-x-3 text-sm">
            <dt className="text-muted-foreground">{m.erasure_account()}</dt>
            <dd className="select-all break-all font-mono">{page.value.accountId}</dd>
          </dl>
        )}
        {page.status !== 'signed-out' ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a
              className="inline-flex ui-control items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              href={`#${progressId}`}
              aria-controls={progressId}
              onClick={() => progress.current?.focus({ preventScroll: true })}
            >
              {m.author_erasure_view_progress()}
            </a>
            {reload ? (
              <Button
                className="ui-control"
                variant="outline"
                disabled={page.status === 'loading'}
                aria-controls={progressId}
                aria-describedby={statusId}
                onClick={reload}
              >
                {sessionRecovery ? m.erasure_retry_session() : m.erasure_reload()}
              </Button>
            ) : null}
          </div>
        ) : null}
      </header>
      <section
        ref={progress}
        id={progressId}
        tabIndex={-1}
        aria-labelledby={titleId}
        aria-live="polite"
        aria-busy={page.status === 'loading'}
        className="flex scroll-mt-24 flex-col gap-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        {value ? (
          <ContentSection>
            <ContentSectionHeader>
              <ContentSectionTitle>
                <h2 className="text-xl">
                  {value.state === 'complete'
                    ? m.erasure_complete()
                    : value.state === 'retention-outstanding'
                      ? m.erasure_retention()
                      : m.erasure_pending()}
                </h2>
              </ContentSectionTitle>
              <ContentSectionDescription id={statusId}>
                {value.state === 'retention-outstanding'
                  ? m.erasure_retention_help()
                  : value.state === 'complete'
                    ? m.erasure_complete_help()
                    : m.erasure_pending_help()}
              </ContentSectionDescription>
              {value.state === 'pending' && !value.pendingParticipants.length && (
                <p className="text-sm">{m.erasure_no_pending_names()}</p>
              )}
            </ContentSectionHeader>
            <ContentSectionBody className="flex flex-col gap-5">
              <dl className="grid gap-4 border-b pb-4 sm:grid-cols-2">
                <div className="grid min-w-0 gap-1">
                  <dt className="font-medium">{m.erasure_barrier()}</dt>
                  <dd>{date(value.at)}</dd>
                  <dd className="text-muted-foreground">{m.erasure_barrier_help()}</dd>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <dt className="font-medium">{m.erasure_completed_at()}</dt>
                  <dd>{value.completedAt ? date(value.completedAt) : m.erasure_not_reported()}</dd>
                </div>
              </dl>
              <div className="grid gap-5 md:grid-cols-2">
                <section aria-labelledby={remainingId} className="flex min-w-0 flex-col gap-2">
                  <h3 id={remainingId} className="font-medium">
                    {m.erasure_remaining_work()}
                  </h3>
                  <ul className="flex list-disc flex-col gap-2 pl-5">
                    <li>{value.lateItems ? m.erasure_late_yes() : m.erasure_late_no()}</li>
                    <li>{value.effectsFrontier ? m.erasure_frontier_yes() : m.erasure_frontier_no()}</li>
                  </ul>
                </section>
                <section aria-labelledby={retainedId} className="flex min-w-0 flex-col gap-2">
                  <h3 id={retainedId} className="font-medium">
                    {m.erasure_retained_heading()}
                  </h3>
                  <p>{value.retentionOutstanding ? m.erasure_retained_yes() : m.erasure_retained_no()}</p>
                </section>
                {value.pendingParticipants.length > 0 && (
                  <section aria-labelledby={participantsId} className="flex min-w-0 flex-col gap-2 md:col-span-2">
                    <h3 id={participantsId} className="font-medium">
                      {m.erasure_participants()}
                    </h3>

                    <ul className="grid list-disc gap-x-8 gap-y-2 pl-5 sm:grid-cols-2">
                      {value.pendingParticipants.map((name) => (
                        <li key={name}>{participantLabel(name)}</li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
              <ResourceDetails label={m.erasure_details()}>
                <dl className="mt-4 grid gap-2">
                  <div className="grid gap-1">
                    <dt className="font-medium">{m.erasure_account()}</dt>
                    <dd className="break-all font-mono text-sm">{value.accountId}</dd>
                  </div>
                  {value.pendingParticipants.length ? (
                    <div className="grid gap-1">
                      <dt className="font-medium">{m.erasure_participant_identifiers()}</dt>
                      <dd>
                        <ul className="flex flex-col gap-2">
                          {value.pendingParticipants.map((name) => (
                            <li key={name}>
                              <code className="break-all">{name}</code>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  ) : null}
                  {[
                    ['state', value.state],
                    ['at', value.at],
                    ['completedAt', value.completedAt ?? 'null'],
                    ['retentionOutstanding', String(value.retentionOutstanding)],
                    ['lateItems', String(value.lateItems)],
                    ['effectsFrontier', String(value.effectsFrontier)],
                  ].map(([field, observation]) => (
                    <div key={field} className="grid gap-1">
                      <dt>
                        <code>{field}</code>
                      </dt>
                      <dd className="break-all">
                        <code>{observation}</code>
                      </dd>
                    </div>
                  ))}
                </dl>
              </ResourceDetails>
            </ContentSectionBody>
          </ContentSection>
        ) : (
          <ContentSection>
            <ContentSectionHeader>
              <p id={statusId} role="status" className="font-medium">
                {sessionRecovery && page.status === 'unavailable'
                  ? m.erasure_session_unavailable()
                  : statusText(page.status)}
              </p>
            </ContentSectionHeader>
            {page.status === 'signed-out' ? (
              <ContentSectionBody>
                <a className={cn(buttonVariants(), 'ui-control self-start')} href={erasureSignInHref(returnTo)}>
                  {m.erasure_sign_in()}
                </a>
              </ContentSectionBody>
            ) : null}
          </ContentSection>
        )}
      </section>
    </article>
  );
}
