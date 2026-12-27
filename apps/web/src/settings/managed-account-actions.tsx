import { useEffect, useId, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { SettingsContentFailureReader } from './ports/content';
import type { ManagementIdentity } from './managed-account-contract';
import { viewerLabel } from './settings-viewer';
import { useAccounts } from './managed-account-capabilities';
import {
  managedNavigationGuard,
  useManagedReaderLifetime,
  useManagedSessionReader,
  type ManagedSessionReader,
} from './managed-session-reader';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { usePreferenceRetry } from './preference-failure-retry';
import {
  ManagedAccountActionsRead,
  managedAccountActionNames,
  type ManagedAccountActionsIO,
  type ManagedAccountActionsTarget,
  type ManagedActionName,
  type ManagedAuthNavigation,
} from './managed-account-actions-read';

const labels: Record<Exclude<ManagedActionName, 'profile'>, (organization: string) => string> = {
  rename: () => m.managed_actions_rename(),
  members: () => m.managed_actions_members(),
  transfer: () => m.managed_actions_transfer(),
  delete: (organization) => m.managed_actions_delete({ organization }),
};

type ActionsProps = ManagedAccountActionsTarget & {
  account?: ManagementIdentity | undefined;
  managementRefresh?: ReactNode;
  managementPending?: boolean;
  viewerHandle?: string | undefined;
  mediaFailure: SettingsContentFailureReader;
  authNavigation?: ManagedAuthNavigation | undefined;
  authCsrfToken?: string | null | undefined;
};
type ViewerProps = ActionsProps & {
  viewerId: string;
  csrfToken?: string | null;
  io?: ManagedAccountActionsIO;
  owner?: ManagedSessionReader;
};

function TargetActions({ viewerId, csrfToken, authCsrfToken, io, authNavigation, owner, ...target }: ViewerProps) {
  const accounts = useAccounts();
  const ambient = useSettingsAmbient();
  const actionIO = io ?? accounts.readActions;
  const read = useMemo(
    () =>
      new ManagedAccountActionsRead(
        { accountId: target.accountId, viewerId },
        actionIO,
        ambient,
        target.mediaFailure,
        owner?.isCurrent,
      ),
    [ambient, target.accountId, viewerId, actionIO, owner, target.mediaFailure],
  );
  useManagedReaderLifetime(read.dispose, owner);
  const { result, pending, retryAt } = useSyncExternalStore(read.subscribe, read.snapshot, read.snapshot);
  const waiting = usePreferenceRetry(undefined, retryAt);
  const navigation =
    (!owner || owner.isCurrent()) &&
    authNavigation?.viewerId === viewerId &&
    authNavigation.accountId === target.accountId &&
    authCsrfToken === csrfToken
      ? authNavigation
      : undefined;
  const confirmation = useId();
  const account = target.account?.id === target.accountId ? target.account : undefined;
  const reference = viewerLabel(target.accountId, account?.handle, [viewerId]);
  const organization = account?.displayName ? `\u2068${account.displayName}\u2069 (${reference})` : reference;
  const names = managedAccountActionNames(target, viewerId).filter((name) => name !== 'profile');
  const unavailable = names.filter((name) =>
    navigation ? navigation.actions[name].state === 'unavailable' : !target.managementPending,
  );
  const visible = names.filter((name) => !unavailable.includes(name));
  const failure = result?.state === 'ready' ? null : result;
  const profile = result?.state === 'ready' ? result.actions.profile : result;
  const profileHref = profile?.state === 'available' ? accounts.profileHref(target.accountId) : null;
  useEffect(() => {
    void read.load();
  }, [read]);
  return (
    <ContentSection
      data-slot="managed-account-actions"
      className="space-y-3 pt-4 sm:space-y-4 sm:pt-5"
      onClickCapture={managedNavigationGuard(() => read.isCurrent())}
      onAuxClickCapture={managedNavigationGuard(() => read.isCurrent())}
    >
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h3>{m.managed_actions_title()}</h3>
        </ContentSectionTitle>
        <ContentSectionDescription>{m.managed_actions_selection()}</ContentSectionDescription>
      </ContentSectionHeader>
      <ContentSectionBody className="space-y-3">
        <div aria-busy={pending || result === null} className="min-w-0">
          {profileHref ? (
            <a
              href={profileHref}
              referrerPolicy="no-referrer"
              className={cn(buttonVariants({ variant: 'outline' }), 'ui-control text-start')}
            >
              {m.managed_actions_profile()}
            </a>
          ) : (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">{m.managed_actions_profile()}</p>
                <p
                  className="text-sm text-muted-foreground"
                  role="status"
                  data-response-status={failure?.status ?? ''}
                  data-response-code={failure?.code ?? ''}
                  data-retry-after={failure?.retryAfter}
                >
                  {pending || profile === null
                    ? m.managed_actions_profile_loading()
                    : profile.state === 'denied'
                      ? m.managed_actions_denied()
                      : profile.state === 'unavailable'
                        ? m.managed_actions_profile_unknown()
                        : m.managed_actions_unavailable()}
                </p>
                {waiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
              </div>
              {result?.state === 'unavailable' ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={pending || waiting}
                  onClick={() => void read.retry()}
                >
                  {m.managed_actions_retry()}
                </Button>
              ) : null}
            </div>
          )}
        </div>
        {(unavailable.length > 0 || target.managementRefresh) && (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t pt-3">
            {unavailable.length ? (
              <div className="min-w-0 space-y-1">
                <p role="status" className="text-sm text-muted-foreground">
                  {unavailable.length === 1 ? m.managed_actions_unavailable() : m.managed_actions_rights_unknown()}
                </p>
                <ul className="list-disc ps-5 text-sm">
                  {unavailable.map((name) => (
                    <li key={name}>{labels[name](organization)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {target.managementRefresh}
          </div>
        )}
        {navigation && visible.length ? (
          <ul className="space-y-3" aria-label={m.managed_actions_title()}>
            {visible.map((name) => {
              const action = navigation.actions[name];
              const label = labels[name](organization);
              const deletion = name === 'delete';
              return (
                <li key={name} className="min-w-0 space-y-2">
                  {action.state === 'available' ? (
                    <>
                      {deletion && (
                        <p id={confirmation} className="text-sm text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {m.settings_account_current({
                              account: viewerLabel(viewerId, target.viewerHandle, [target.accountId]),
                            })}
                          </span>{' '}
                          {m.managed_actions_confirm_delete()}
                        </p>
                      )}
                      <a
                        href={action.href}
                        referrerPolicy="no-referrer"
                        aria-describedby={deletion ? confirmation : undefined}
                        className={cn(
                          buttonVariants({ variant: 'outline' }),
                          'ui-control text-start',
                          deletion && 'text-destructive',
                        )}
                      >
                        {label}
                      </a>
                    </>
                  ) : (
                    <div>
                      <p className="font-medium">{label}</p>
                      <p className="text-sm text-muted-foreground">{m.managed_actions_denied()}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </ContentSectionBody>
    </ContentSection>
  );
}

/** Actual region, also used by isolated component stories with explicit viewer-owned read IO. */
export function ManagedAccountActionsForViewer(props: ViewerProps) {
  return (
    <TargetActions
      key={JSON.stringify([
        props.viewerId,
        props.csrfToken,
        props.accountId,
        props.nativeAccountKind,
        props.operated,
        props.self,
      ])}
      {...props}
    />
  );
}

/** Session changes and target selection discard previous capabilities before any new private read. */
export function ManagedAccountActions(props: ActionsProps) {
  const { session } = useAccounts();
  const owner = useManagedSessionReader(
    session.subject,
    JSON.stringify([props.accountId, props.nativeAccountKind, props.operated, props.self]),
    session.csrfToken,
  );
  const proof = useRef<{ navigation: typeof props.authNavigation; owner: ManagedSessionReader } | null>(null);
  if (props.authNavigation && proof.current?.navigation !== props.authNavigation && owner.isCurrent())
    proof.current = { navigation: props.authNavigation, owner };
  if (!owner.isCurrent() || session.state !== 'signed-in' || !session.subject || !session.csrfToken)
    return (
      <>
        <p role="status">{session.state === 'unknown' ? m.managed_actions_loading() : m.managed_actions_denied()}</p>
        {props.managementRefresh}
      </>
    );
  return (
    <ManagedAccountActionsForViewer
      key={JSON.stringify([
        session.subject,
        session.csrfToken,
        props.accountId,
        props.nativeAccountKind,
        props.operated,
        props.self,
      ])}
      {...props}
      viewerId={session.subject}
      owner={owner}
      authNavigation={proof.current?.owner === owner ? props.authNavigation : undefined}
      csrfToken={session.csrfToken}
    />
  );
}
