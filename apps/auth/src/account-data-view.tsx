import { EmptyState } from '@rezics/ui/empty-state';
import { LoadingFeedbackProvider, useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  CircleUserRound,
  CodeXml,
  Download,
  FileJson,
  History,
  Link2,
  LockKeyhole,
  RotateCcw,
} from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import type { DataCategory } from './account-data';
import { accountDataMessages } from './account-data-messages';
import { useAccountData, type AccountDataPorts } from './account-data-session';
import { activityMessages } from './activity-messages';
import { authFocusClass, AuthNotice } from './auth-task-view';
import { AuthButton, authLinkClass } from './button';
import { AuthPage } from './frame';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import type { Locale } from './paraglide/runtime.js';
import { websiteOrigin } from './recovery-navigation';
import './account-data.css';

const login = '/login?return_to=%2Fdata';
const linkClass =
  authFocusClass + ' inline-flex min-h-11 items-center gap-2 rounded-sm font-medium underline-offset-4 hover:underline';
type Session = ReturnType<typeof useAccountData>;
const categories = [
  { category: 'activity', href: '/activity', icon: History },
  { category: 'connections', href: '/security#connections', icon: Link2 },
  { category: 'apps', href: '/developers', icon: CodeXml },
] as const;

export function AccountData(ports: AccountDataPorts) {
  const locale = useInterfaceLocale();
  const t = accountDataMessages(locale);
  const session = useAccountData(ports);
  const { page } = session;
  const identity = useRef<HTMLElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const retrying = useRef(false);
  useLayoutEffect(() => {
    if (page.kind === 'loading') return;
    if (document.activeElement === document.body) {
      if (page.kind === 'changed') retry.current?.focus();
      else if (retrying.current) identity.current?.focus();
    }
    retrying.current = false;
  }, [page.kind]);
  const origin = websiteOrigin(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com');
  return (
    <AuthPage heading={t.heading}>
      <div className="account-data mt-2 grid gap-5">
        <nav className="text-sm">
          <a className={linkClass} href="/">
            <ArrowLeft size={16} aria-hidden="true" />
            {m.auth_security_rezics_account()}
          </a>
        </nav>
        {session.interrupted ? <AuthNotice role="alert">{t.interrupted}</AuthNotice> : null}
        <div className="grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-x-12">
          {page.kind === 'ready' ? (
            <>
              <section
                ref={identity}
                tabIndex={-1}
                aria-labelledby="account-data-identity"
                className={authFocusClass + ' grid gap-3 rounded-2xl bg-muted/50 p-5'}
              >
                <h2 id="account-data-identity" className="flex items-center gap-2 text-sm font-semibold">
                  <CircleUserRound size={18} aria-hidden="true" />
                  {m.auth_account_identity_heading()}
                </h2>
                <bdi className="text-lg font-semibold">{page.email ?? page.accountId}</bdi>
                {page.email ? (
                  <details className="text-sm text-muted-foreground">
                    <NativeDisclosureSummary className="auth-disclosure">
                      {m.auth_home_account_id()}
                    </NativeDisclosureSummary>
                    <code dir="ltr" className="select-all">
                      {page.accountId}
                    </code>
                  </details>
                ) : null}
                <a className={authLinkClass('outline')} href={login + '&prompt=select_account'}>
                  {m.auth_login_switch_account()}
                </a>
              </section>
              <LoadingFeedbackProvider label={t.pending}>
                <Files session={session} locale={locale} />
              </LoadingFeedbackProvider>
            </>
          ) : page.kind === 'loading' ? (
            <div className="grid gap-4 lg:col-span-2" role="status">
              <p className="text-sm text-muted-foreground">{m.auth_home_identity_loading()}</p>
              <Skeleton className="h-14 w-2/3" />
              <Skeleton className="h-36" />
            </div>
          ) : (
            <EmptyState
              className="lg:col-span-2"
              role={page.kind === 'signed-out' ? 'status' : 'alert'}
              icon={<LockKeyhole />}
              title={
                page.kind === 'signed-out'
                  ? m.auth_home_identity_signed_out()
                  : page.kind === 'denied'
                    ? t.denied
                    : page.kind === 'changed'
                      ? m.auth_login_viewer_changed()
                      : m.auth_home_identity_unavailable()
              }
              actions={
                page.kind === 'signed-out' ? (
                  <a href={login} className={authLinkClass('default')}>
                    {m.auth_home_sign_in()}
                  </a>
                ) : page.kind === 'denied' ? (
                  <a href={login + '&prompt=select_account'} className={authLinkClass('outline')}>
                    {m.auth_login_switch_account()}
                  </a>
                ) : (
                  <AuthButton
                    ref={retry}
                    onClick={() => {
                      retrying.current = true;
                      void session.refresh();
                    }}
                  >
                    {m.auth_home_identity_retry()}
                  </AuthButton>
                )
              }
            />
          )}
          <aside className="grid gap-1 border-t pt-4 text-sm lg:col-start-1">
            <p className="leading-relaxed text-muted-foreground">{t.web}</p>
            {origin ? (
              <a
                className={linkClass + ' w-fit underline'}
                href={`${origin}/${locale}/settings#account`}
                referrerPolicy="no-referrer"
              >
                {m.auth_home_settings()}
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            ) : null}
            <a className={linkClass + ' w-fit underline'} href="/privacy-contact">
              {m.auth_privacy_contact_heading()}
            </a>
          </aside>
        </div>
      </div>
    </AuthPage>
  );
}

function Files({ session, locale }: { session: Session; locale: Locale }) {
  const { page, save } = session;
  useLoadingFeedback(page.kind === 'ready' && !!page.pending);
  if (page.kind !== 'ready') return null;
  const t = accountDataMessages(locale);
  const titles: Record<DataCategory, string> = {
    activity: activityMessages(locale).heading,
    connections: m.auth_security_connections(),
    apps: t.registrations,
  };
  return (
    <div className="grid gap-3 lg:col-start-2 lg:row-span-3 lg:row-start-1">
      <AuthNotice className="flex items-start gap-3 p-4">
        <FileJson size={19} aria-hidden="true" className="mt-0.5 shrink-0" />
        <p>{t.about}</p>
      </AuthNotice>
      <ItemGroup className="auth-inventory-rows" aria-label={t.heading}>
        {categories.map(({ category, href, icon: Icon }) => {
          const id = 'data-' + category;
          const part = category === 'connections' ? page.next : null;
          const busy = page.pending === category;
          const outcome = page.outcomes[category];
          const status = busy ? (
            t.pending
          ) : typeof outcome === 'object' ? (
            <>
              <code dir="ltr" className="font-medium select-all">
                {outcome.filename}
              </code>
              {t.requested}
            </>
          ) : outcome === 'limited' ? (
            m.auth_failure_rate_limited()
          ) : outcome ? (
            t[outcome]
          ) : null;
          return (
            <Item role="listitem" key={category} className="gap-3 py-4">
              <ItemContent className="basis-64 gap-1">
                <h2 id={id} className="text-base font-semibold tracking-tight">
                  <a className={linkClass} href={href}>
                    <Icon size={18} aria-hidden="true" />
                    {titles[category]}
                    <ChevronRight size={15} aria-hidden="true" />
                  </a>
                </h2>
                <p id={id + '-description'} className="text-sm/relaxed text-muted-foreground">
                  {t[category]}
                </p>
              </ItemContent>
              <div className="grid w-full gap-1 sm:w-auto">
                <AuthButton
                  id={id + '-download'}
                  aria-labelledby={id + '-download ' + id}
                  aria-describedby={id + '-description'}
                  aria-busy={busy}
                  aria-disabled={!!page.pending}
                  className="aria-disabled:opacity-60"
                  variant="outline"
                  onClick={() => void save(category)}
                >
                  {!busy ? <Download size={16} aria-hidden="true" /> : null}
                  {part ? t.next(part.number) : outcome === 'expired' ? t.restart : t.download}
                </AuthButton>
                {part ? (
                  <AuthButton
                    aria-disabled={!!page.pending}
                    variant="ghost"
                    size="sm"
                    onClick={() => void save(category, true)}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    {t.restart}
                  </AuthButton>
                ) : null}
              </div>
              <AuthNotice className="basis-full" role={busy || typeof outcome === 'object' ? 'status' : 'alert'}>
                {status}
              </AuthNotice>
            </Item>
          );
        })}
      </ItemGroup>
    </div>
  );
}
