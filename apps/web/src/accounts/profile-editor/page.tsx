import { useRouter } from '@tanstack/react-router';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ArrowDown, ArrowLeft, ArrowUpRight } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { avatarSrc } from '../../media/cover-src';
import { ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { AccountConfirmationDialog } from '../confirmation-dialog';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { websiteAccountSwitchHref, websiteSignInHref } from '../../session/return-target';
import { PageHeading } from '../../shell/page-heading';
import { accountHref } from '../../subject/subject-href';
import type * as ProfilePresentation from '../../settings/ports/profile-editor-view';
import { usePreferenceRetry } from '../../settings/ports/profile-editor';
import { useSettingsAmbient } from '../../settings/adapters/ambient-view.tsx';
import type { AccountProfileRuntime, ProfileSessionObservation } from './ports';
import { VisitorProfilePreview } from '../public-profile/reader-presentation/visitor-preview';
import { managedAccountHref } from '../management/auth-navigation';
import { ChangeReview } from './change-review';
import { AccountProfileEditor, scopedChanges } from './editor';
import { profilePageReadError, type ProfilePage } from './data';
import { accountProfileHref } from './address';
export { accountProfileHref } from './address';
export type AccountProfilePresentation = typeof ProfilePresentation;

const linkClass =
  'inline-flex ui-control min-w-0 items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function LoadingProfile() {
  useLoadingFeedback(true, 'cover');
  return (
    <div className="grid gap-4" role="status">
      <span className="sr-only">{m.settings_profile_loading()}</span>
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-36 w-full" />
    </div>
  );
}

function SignIn({ accountId }: { accountId: string }) {
  return (
    <a className={linkClass} href={websiteSignInHref(accountProfileHref(accountId))}>
      {m.managed_sign_in_title()}
    </a>
  );
}

function PublicProfileLink({ handle, saved = false }: { handle: string; saved?: boolean }) {
  return (
    <a
      href={accountHref(getLocale(), handle)}
      className={`${linkClass} flex-wrap gap-y-0`}
      target="_blank"
      rel="noopener noreferrer"
      title={m.catalogue_context_new_tab()}
    >
      {saved ? <span>{m.rwprofileview_open()}</span> : null}
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        <bdi>@{handle}</bdi>
        <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
      </span>
    </a>
  );
}

export function AccountProfilePage({
  accountId,
  presentation,
  runtime,
}: {
  accountId: string;
  presentation: AccountProfilePresentation;
  runtime: AccountProfileRuntime;
}) {
  const boundSession = runtime.useSession();
  const { session, observation } = boundSession;
  return (
    <article className="mx-auto grid w-full min-w-0 max-w-4xl gap-5 pb-10 wrap-anywhere sm:gap-6">
      {session.state === 'signed-in' && session.subject && session.csrfToken ? (
        <BoundProfile
          key={`${accountId}:${observation}:${session.subject}:${session.csrfToken}`}
          accountId={accountId}
          presentation={presentation}
          runtime={runtime}
          boundSession={boundSession}
          viewerId={session.subject}
          csrfToken={session.csrfToken}
        />
      ) : (
        <>
          <PageHeading>{m.account_profile_title()}</PageHeading>
          {session.state === 'unknown' ? (
            <LoadingProfile />
          ) : (
            <div role="status">
              <p>{m.account_profile_signed_out()}</p>
              <SignIn accountId={accountId} />
            </div>
          )}
        </>
      )}
    </article>
  );
}
function BoundProfile({
  accountId,
  viewerId,
  csrfToken,
  presentation,
  runtime,
  boundSession,
}: {
  accountId: string;
  viewerId: string;
  csrfToken: string;
  presentation: AccountProfilePresentation;
  runtime: AccountProfileRuntime;
  boundSession: ProfileSessionObservation;
}) {
  const { ProfileNavigation } = presentation;
  const router = useRouter();
  const href = managedAccountHref(`/${getLocale()}/settings`, accountId);
  const ambient = useSettingsAmbient();
  const [page, setPage] = useState<ProfilePage | null>(null);
  const [binding] = useState(() => {
    const lease = boundSession.bind(viewerId, csrfToken);
    const current = lease.isCurrent;
    const editor = new AccountProfileEditor({
      ambient,
      isCurrent: current,
      read: async (signal) => {
        if (!current()) throw new Error('Profile selection changed');
        let next: ProfilePage;
        try {
          next = await runtime.read({ accountId, viewerId }, signal);
        } catch {
          next = { state: 'unavailable' };
        }
        // A detached request may complete, but cannot seed or replace any live draft.
        if (!current() || signal?.aborted) throw new Error('Profile selection changed');
        if (next.state === 'ready' && (next.viewerId !== viewerId || next.profile.accountId !== accountId))
          next = { state: 'unavailable' };
        setPage(next);
        if (next.state !== 'ready') throw profilePageReadError(next);
        return next.profile;
      },
      save: async (attempt, signal) => {
        if (!current() || attempt.before.accountId !== accountId || attempt.after.accountId !== accountId)
          throw new Error('Profile selection changed');
        const result = await runtime.save(
          {
            accountId,
            viewerId,
            patch: attempt.patch,
            idempotencyKey: attempt.idempotencyKey,
            confirmed: true,
          },
          csrfToken,
          signal,
        );
        if (current() && !signal?.aborted && !result.ok && [401, 403, 404].includes(result.status))
          setPage({ state: result.status === 404 ? 'missing' : result.status === 401 ? 'signed-out' : 'denied' });
        return result;
      },
    });
    return {
      editor,
      attach: () => lease.attach(() => editor.retire()),
    };
  });
  const { editor } = binding;
  useLayoutEffect(() => binding.attach(), [binding]);
  useEffect(() => {
    void editor.reload();
  }, [editor]);
  return (
    <ProfileNavigation editor={editor}>
      <div className="min-w-0 space-y-1">
        <a
          href={href}
          className={linkClass}
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
            event.preventDefault();
            void router.navigate({ href, hashScrollIntoView: false });
          }}
        >
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          {m.managed_options()}
        </a>
        <PageHeading>{m.account_profile_title()}</PageHeading>
      </div>
      <AccountProfileView accountId={accountId} editor={editor} page={page} presentation={presentation} />
    </ProfileNavigation>
  );
}

export function AccountProfileView({
  accountId,
  editor,
  page,
  presentation,
}: {
  accountId: string;
  editor: AccountProfileEditor;
  page: ProfilePage | null;
  presentation: AccountProfilePresentation;
}) {
  const { ProfileCard, ProfileFeedback, PublicViewsCard } = presentation;
  const profileSection = useRef<HTMLElement>(null);
  const activitySection = useRef<HTMLElement>(null);
  const finalFocus = useRef<HTMLElement | null>(null);
  const confirmation = useSyncExternalStore(
    editor.subscribeConfirmation,
    editor.confirmationSnapshot,
    editor.confirmationSnapshot,
  );
  const state = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot);
  // The editor refuses reads before a captured Retry-After deadline; the control shows that wait.
  const readWaiting = usePreferenceRetry(undefined, state.readRetryAt);
  useLoadingFeedback(state.phase === 'saving' || state.phase === 'reloading');
  if (
    (!page && state.readStatus !== 'failed') ||
    (page?.state === 'ready' && state.readAuthority === 'pending' && state.phase === 'reloading')
  )
    return <LoadingProfile />;
  // A deadline can expire without the request adapter returning a new page.
  if (
    page?.state === 'ready' &&
    (state.readStatus === 'failed' ||
      state.editing === null ||
      state.readAuthority !== 'allowed' ||
      page.profile.accountId !== accountId ||
      state.known?.accountId !== accountId ||
      state.draft?.accountId !== accountId)
  )
    page = { state: state.readAuthority === 'denied' ? 'denied' : 'unavailable' };
  page ??= { state: 'unavailable' };
  if (page.state !== 'ready')
    return (
      <Alert className="min-w-0 max-w-2xl gap-3 text-start">
        <AlertTitle>
          {page.state === 'denied'
            ? m.account_profile_denied()
            : page.state === 'missing'
              ? m.account_profile_missing()
              : page.state === 'signed-out'
                ? m.account_profile_signed_out()
                : m.account_profile_unavailable()}
        </AlertTitle>
        <AlertDescription className="grid min-w-0 justify-items-start gap-2">
          {state.attempt ? (
            <ProfileFeedback
              editor={editor}
              scope={state.attempt.scope}
              writable={page.state === 'unavailable'}
              readable={page.state !== 'signed-out'}
            />
          ) : (
            <>
              {readWaiting ? (
                <p role="status">
                  {m.settings_profile_reload_current()}: {m.settings_retry_wait()}
                </p>
              ) : null}
              <Button
                variant="outline"
                className="ui-control justify-self-start"
                disabled={state.phase === 'reloading' || readWaiting}
                onClick={() => void editor.reload()}
              >
                {m.settings_profile_reload_current()}
              </Button>
            </>
          )}
          {page.state === 'signed-out' ? <SignIn accountId={accountId} /> : null}
          {page.state === 'denied' || page.state === 'missing' ? (
            <a className={linkClass} href={websiteAccountSwitchHref(accountProfileHref(accountId))}>
              {m.account_switch()}
            </a>
          ) : null}
        </AlertDescription>
      </Alert>
    );
  const displayName = state.known?.displayName?.trim();
  const savedAvatar = state.known?.avatar;
  // The route's page and the editor snapshot can commit in either order. Match the advice from
  // this exact GET before exposing an address, even when only the handle changed on readback.
  const currentAddress =
    !!state.editing &&
    state.editing === page.profile.editing &&
    state.editing.viewer.accountId === page.viewerId &&
    state.editing.target.accountId === accountId &&
    !state.attempt &&
    !state.readStatus &&
    !state.failure &&
    (state.phase === 'idle' || state.phase === 'saved' || state.phase === 'review');
  const handle = currentAddress ? page.publishedHandle : undefined;
  const name = displayName || (handle ? `@${handle}` : m.managed_unnamed());
  const savedLink = handle && state.phase === 'saved' ? <PublicProfileLink handle={handle} saved /> : null;
  const delegated = page.viewerId !== accountId;
  const review =
    confirmation && state.known && state.draft ? scopedChanges(state.known, state.draft, confirmation) : null;
  const portrait = (
    <AccountAvatar
      src={savedAvatar && 'variants' in savedAvatar ? avatarSrc(savedAvatar) : undefined}
      accountId={accountId}
      organization={page.profile.kind === 'organization'}
      size="xl"
    >
      {initials(displayName || handle || name)}
    </AccountAvatar>
  );
  const sectionClass =
    'min-w-0 scroll-mt-24 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';
  return (
    <>
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
          {portrait}
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              {!displayName && handle && !savedLink ? (
                <PublicProfileLink handle={handle} />
              ) : (
                <h2 className="line-clamp-2 text-lg font-semibold leading-snug tracking-tight wrap-anywhere" dir="auto">
                  {name}
                </h2>
              )}
              {handle ? (
                <ResourceDetails label={m.lifecycle_identity_details()}>
                  <p dir="auto" className="font-medium">
                    {name}
                  </p>
                  <ResourceIdentifier value={accountId} full label={m.lifecycle_account_id()} />
                </ResourceDetails>
              ) : (
                <ResourceIdentifier value={accountId} label={m.lifecycle_account_id()} />
              )}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              {delegated ? <span>{m.rw_identity_managed()}</span> : null}
              {handle && displayName && !savedLink ? <PublicProfileLink handle={handle} /> : null}
              {currentAddress && !handle ? <span>{m.managed_handleless()}</span> : null}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
          {!delegated && handle ? <VisitorProfilePreview key={handle} accountId={accountId} handle={handle} /> : null}
          <a className={linkClass} href="#account-public-activity">
            {m.settings_public_activity_heading()}
            <ArrowDown className="size-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </header>
      {state.attempt && state.phase === 'uncertain' ? (
        <NativeDisclosure label={m.rw_identity_original()}>
          <ChangeReview patch={state.attempt.patch} />
        </NativeDisclosure>
      ) : null}
      <section
        ref={profileSection}
        onFocusCapture={(event) => {
          finalFocus.current = event.target;
        }}
        tabIndex={-1}
        aria-label={m.settings_profile_heading()}
        className={sectionClass}
      >
        {state.scope === 'profile' ? savedLink : null}
        <ProfileCard editor={editor} delegated={delegated} previewActive />
      </section>
      <section
        id="account-public-activity"
        ref={activitySection}
        onFocusCapture={(event) => {
          finalFocus.current = event.target;
        }}
        tabIndex={-1}
        aria-label={m.settings_public_activity_heading()}
        className={sectionClass}
      >
        {state.scope === 'views' ? savedLink : null}
        <PublicViewsCard editor={editor} />
      </section>
      <AccountConfirmationDialog
        open={confirmation !== null}
        title={m.account_profile_confirm_title()}
        description={m.account_profile_confirm_text()}
        cancelLabel={m.account_profile_cancel()}
        confirmLabel={m.account_profile_confirm()}
        onCancel={() => editor.cancelConfirmation()}
        finalFocus={finalFocus}
        onConfirm={() => {
          finalFocus.current = confirmation === 'views' ? activitySection.current : profileSection.current;
          void editor.confirm();
        }}
      >
        <div className="flex min-w-0 items-center gap-3 text-start">
          {portrait}
          <div className="min-w-0">
            <bdi className="line-clamp-2 font-semibold leading-snug wrap-anywhere" title={name}>
              {name}
            </bdi>
            {displayName && handle ? <bdi className="block text-sm text-muted-foreground">@{handle}</bdi> : null}
            {!handle && <ResourceIdentifier value={accountId} label={m.lifecycle_account_id()} />}
          </div>
        </div>
        {review ? (
          <div className="min-w-0 space-y-2">
            <h3 className="font-medium">
              {confirmation === 'views' ? m.settings_public_activity_heading() : m.settings_profile_heading()}
            </h3>
            <ChangeReview patch={review} />
          </div>
        ) : null}
      </AccountConfirmationDialog>
    </>
  );
}
