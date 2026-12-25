import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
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

const labels: Record<ManagedActionName, () => string> = {
  profile: () => m.managed_actions_profile(),
  rename: () => m.managed_actions_rename(),
  members: () => m.managed_actions_members(),
  transfer: () => m.managed_actions_transfer(),
  delete: () => m.managed_actions_delete(),
};

type ActionsProps = ManagedAccountActionsTarget & {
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
  const names = managedAccountActionNames(target, viewerId);
  const unavailable = names.filter(
    (name) =>
      name !== 'profile' && (navigation ? navigation.actions[name].state === 'unavailable' : result?.state === 'ready'),
  );
  const visible = names.filter((name) =>
    name === 'profile' ? result?.state === 'ready' : navigation && !unavailable.includes(name),
  );
  useEffect(() => {
    void read.load();
  }, [read]);
  return (
    <ContentSection
      data-slot="managed-account-actions"
      aria-busy={pending || result === null}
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
        {result?.state !== 'ready' ? (
          <div className="space-y-2">
            {navigation ? <p className="font-medium">{m.managed_actions_profile()}</p> : null}
            <p
              className="text-sm text-muted-foreground"
              role="status"
              data-response-status={result?.status ?? ''}
              data-response-code={result?.code ?? ''}
              data-retry-after={result?.retryAfter}
            >
              {pending || result === null
                ? m.managed_actions_loading()
                : result.state === 'denied'
                  ? m.managed_actions_denied()
                  : m.managed_actions_unavailable()}
            </p>
            {result?.state === 'unavailable' ? (
              <>
                {waiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={pending || waiting}
                  onClick={() => void read.retry()}
                >
                  {m.managed_actions_retry()}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
        {visible.length ? (
          <ul className="space-y-3" aria-label={m.managed_actions_title()}>
            {visible.map((name) => {
              // Profile and Auth entry observations have independent sources and failure/retry lifetimes.
              if (name === 'profile' && result?.state !== 'ready') return null;
              const authAction = name === 'profile' ? undefined : navigation?.actions[name];
              const action =
                name === 'profile' && result?.state === 'ready'
                  ? result.actions.profile
                  : (authAction ?? { state: 'unavailable' as const, owner: 'Accounts authActions' });
              const href =
                action.state === 'available'
                  ? name === 'profile'
                    ? accounts.profileHref(target.accountId)
                    : authAction?.state === 'available'
                      ? authAction.href
                      : null
                  : null;
              return (
                <li key={name} className="min-w-0">
                  {href ? (
                    <a
                      href={href}
                      referrerPolicy="no-referrer"
                      className={cn(buttonVariants({ variant: 'outline' }), 'ui-control text-start')}
                    >
                      {labels[name]()}
                    </a>
                  ) : (
                    <div
                      className="min-w-0 py-2"
                      data-unavailable-owner={action.state === 'unavailable' ? action.owner : undefined}
                    >
                      <p className="break-words font-medium">{labels[name]()}</p>
                      <p className="text-sm text-muted-foreground">
                        {action.state === 'denied' ? m.managed_actions_denied() : m.managed_actions_unavailable()}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
        {unavailable.length ? (
          <div className="space-y-1 border-t pt-3">
            <p role="status" className="text-sm text-muted-foreground">
              {unavailable.length === 1 ? m.managed_actions_unavailable() : m.managed_actions_rights_unknown()}
            </p>
            <ul className="list-disc ps-5 text-sm">
              {unavailable.map((name) => (
                <li key={name}>{labels[name]()}</li>
              ))}
            </ul>
          </div>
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
      <p role="status">{session.state === 'unknown' ? m.managed_actions_loading() : m.managed_actions_denied()}</p>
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
