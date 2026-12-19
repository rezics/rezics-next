import { EmptyState } from '@rezics/ui/empty-state';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Item, ItemContent, ItemGroup, ItemMedia } from '@rezics/ui/shadcn/item';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import {
  ArrowLeft,
  CircleHelp,
  Fingerprint,
  History,
  KeyRound,
  Laptop,
  Link2,
  LockKeyhole,
  LogIn,
  Mail,
  RefreshCw,
  ScanLine,
  Unlink,
  type LucideIcon,
} from 'lucide-react';
import { AccountTaskLink } from './account-task-link';
import { connectClaimMessages } from './connect-claim-messages';
import { activityMessages } from './activity-messages';
import {
  useActivity,
  type ActivityKind,
  type ActivityReview,
  type ActivitySource,
  type SecurityEvent,
} from './activity-read';
import { AuthNotice, authFocusClass } from './auth-task-view';
import { AuthButton, authLinkClass } from './button';
import { AuthPage } from './frame';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import type { Locale } from './paraglide/runtime.js';
import './activity-view.css';

const icons: Record<ActivityKind, LucideIcon> = {
  sign_in: LogIn,
  passkey_added: Fingerprint,
  passkey_removed: Fingerprint,
  password_changed: KeyRound,
  email_changed: Mail,
  authenticator_enabled: ScanLine,
  authenticator_replaced: ScanLine,
  authenticator_disabled: ScanLine,
  app_connected: Link2,
  app_disconnected: Unlink,
  app_sharing_approved: Link2,
  app_sharing_reduced: Unlink,
};
const login = '/login?return_to=%2Factivity';

export function SecurityActivity({ source, review }: { source?: ActivitySource; review?: ActivityReview }) {
  const locale = useInterfaceLocale();
  const t = activityMessages(locale);
  const { view, pending, reload, markReviewed } = useActivity(source, review);
  const requiresSignIn = view.kind === 'signedOut' || view.kind === 'denied';
  return (
    <AuthPage heading={t.heading}>
      <div className="auth-activity">
        <nav className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <a href="/" className={authFocusClass + ' inline-flex items-center gap-2 font-medium hover:underline'}>
            <ArrowLeft size={16} aria-hidden="true" />
            {m.auth_security_rezics_account()}
          </a>
          {!requiresSignIn ? (
            <>
              <a className={authFocusClass + ' activity-jump underline underline-offset-4'} href="#activity-security">
                {m.auth_security_checkup()}
              </a>
              <AuthButton
                variant="outline"
                size="sm"
                disabled={pending !== null || view.kind === 'loading'}
                aria-busy={pending === 'read'}
                onClick={reload}
              >
                {pending === 'read' ? null : <RefreshCw aria-hidden="true" size={16} />}
                {view.kind === 'unavailable' ? m.auth_route_failure_retry() : m.auth_inventory_reload()}
              </AuthButton>
            </>
          ) : null}
        </nav>
        {view.kind === 'signedOut' || view.kind === 'denied' ? (
          <EmptyState
            title={t[view.kind]}
            role={view.kind === 'denied' ? 'alert' : 'status'}
            icon={<LockKeyhole />}
            actions={
              <>
                {view.kind === 'signedOut' ? (
                  <a className={authLinkClass('default')} href={login}>
                    {m.auth_home_sign_in()}
                  </a>
                ) : (
                  <a className={authLinkClass('default')} href={login + '&prompt=select_account'}>
                    {m.auth_login_switch_account()}
                  </a>
                )}
                <a className={authLinkClass('outline')} href="/recovery">
                  {m.auth_home_recovery()}
                </a>
              </>
            }
          />
        ) : (
          <div className="activity-workspace">
            <div className="grid gap-5" aria-busy={pending !== null}>
              {view.kind === 'loading' ? (
                <div role="status" className="grid gap-4">
                  <p className="text-sm text-muted-foreground">{m.auth_inventory_loading()}</p>
                  <Skeleton className="h-6 w-1/3" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : view.kind === 'unavailable' || view.kind === 'changed' || view.kind === 'unconfirmed' ? (
                <EmptyState role="alert" tone="attention" title={t[view.kind]} icon={<History />} />
              ) : view.kind === 'ready' ? (
                <div key={view.accountId} className="grid gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
                    <p>{t.description}</p>
                    <details>
                      <NativeDisclosureSummary className="auth-disclosure">
                        {m.auth_home_account_id()}
                      </NativeDisclosureSummary>
                      <code dir="ltr" className="select-all">
                        {view.accountId}
                      </code>
                    </details>
                  </div>
                  {view.events.length ? (
                    <>
                      <AuthNotice role="status" id="activity-review-status" className="font-medium">
                        {view.unreviewed ? t.unreviewed : t.reviewed}
                      </AuthNotice>
                      <EventList events={view.events} locale={locale} />
                      {view.unreviewed && view.revision ? (
                        <AuthButton
                          className="w-full sm:w-fit"
                          aria-describedby="activity-review-status"
                          disabled={pending !== null}
                          aria-busy={pending === 'review'}
                          onClick={markReviewed}
                        >
                          {t.markReviewed}
                        </AuthButton>
                      ) : null}
                    </>
                  ) : (
                    <EmptyState role="status" title={t.empty} icon={<History />} />
                  )}
                </div>
              ) : null}
            </div>
            <SecurityActions events={view.kind === 'ready' ? view.events : []} />
          </div>
        )}
      </div>
    </AuthPage>
  );
}

function EventList({ events, locale }: { events: SecurityEvent[]; locale: Locale }) {
  const t = activityMessages(locale);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
  const time = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  });
  const days = Map.groupBy(events, (event) => date.format(new Date(event.at)));
  return (
    <>
      {[...days].map(([day, rows]) => (
        <section key={day}>
          <h2 className="border-b pb-2 text-base font-semibold tracking-tight">{day}</h2>
          <ItemGroup className="auth-inventory-rows" aria-label={day}>
            {rows.map(({ kind, at }, index) => {
              const Icon = icons[kind];
              return (
                <Item key={index} render={<li />} size="sm" className="flex-nowrap">
                  <ItemMedia className="text-muted-foreground">
                    <Icon size={18} aria-hidden="true" />
                  </ItemMedia>
                  <ItemContent className="flex-wrap gap-x-4 sm:flex-row sm:items-baseline sm:justify-between">
                    <span className="font-medium">{t[kind]}</span>
                    <time dateTime={at} className="text-sm text-muted-foreground tabular-nums">
                      {time.format(new Date(at))}
                    </time>
                  </ItemContent>
                </Item>
              );
            })}
          </ItemGroup>
        </section>
      ))}
    </>
  );
}

function SecurityActions({ events }: { events: SecurityEvent[] }) {
  const locale = useInterfaceLocale();
  const kinds = new Set(events.map(({ kind }) => kind));
  return (
    <aside className="grid gap-3 rounded-2xl bg-muted/50 p-4 sm:p-5">
      <h2
        id="activity-security"
        tabIndex={-1}
        className={authFocusClass + ' scroll-mt-5 text-lg font-semibold tracking-tight'}
      >
        {m.auth_security_checkup()}
      </h2>
      <p className="text-sm/relaxed text-muted-foreground">{activityMessages().help}</p>
      <nav aria-labelledby="activity-security" className="grid gap-1">
        <AccountTaskLink href="/security#devices" icon={Laptop} title={m.auth_security_devices()} />
        <AccountTaskLink href="/security#connections" icon={Link2} title={m.auth_security_connections()} />
        <AccountTaskLink href="/security#password" icon={KeyRound} title={m.auth_security_change_password()} />
        {kinds.has('app_sharing_approved') || kinds.has('app_sharing_reduced') ? (
          <AccountTaskLink href="/sharing" icon={Link2} title={connectClaimMessages(locale).sharing} />
        ) : null}
        {kinds.has('email_changed') ? (
          <AccountTaskLink href="/security#email" icon={Mail} title={m.auth_security_email_change_heading()} />
        ) : null}
        {kinds.has('passkey_added') || kinds.has('passkey_removed') ? (
          <AccountTaskLink href="/security#passkeys" icon={Fingerprint} title={m.auth_security_passkeys_heading()} />
        ) : null}
        {kinds.has('authenticator_enabled') ||
        kinds.has('authenticator_replaced') ||
        kinds.has('authenticator_disabled') ? (
          <AccountTaskLink href="/security#authenticator" icon={ScanLine} title={m.auth_factor_heading()} />
        ) : null}
        <AccountTaskLink href="/recovery" icon={CircleHelp} title={m.auth_home_recovery()} />
      </nav>
    </aside>
  );
}
