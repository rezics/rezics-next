import { AuthIdentifier } from './auth-identifier';
import { directoryAppTarget, type DirectoryApp } from '@rezics/auth-contract';
import { EmptyState } from '@rezics/ui/empty-state';
import { LoadingFeedbackProvider, useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CodeXml,
  Info,
  LayoutGrid,
  Link2,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { directorySelection, loadDirectory, type DirectorySource } from './app-directory';
import { AppDetail, AppPlatform } from './app-directory-detail';
import { developerMessages } from './developer-messages';
import { appDirectoryMessages } from './app-directory-messages';
import { useDirectory } from './app-directory-paging';
import { AppPublisher } from './app-directory-publisher';
import { authFocusClass, AuthNotice } from './auth-task-view';
import { AuthButton } from './button';
import { AuthPage } from './frame';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import type { Locale } from './paraglide/runtime.js';
import './app-directory.css';

const navigationLink = authFocusClass + ' inline-flex items-center gap-2 rounded-sm hover:underline underline-offset-4';
const focusHeading = authFocusClass + ' scroll-mt-6 rounded-sm text-base font-semibold tracking-tight';

export function AppDirectory({ query = '', source = loadDirectory }: { query?: string; source?: DirectorySource }) {
  const locale = useInterfaceLocale();
  const t = appDirectoryMessages(locale);
  const selection = directorySelection(query);
  if (selection.kind !== 'directory')
    return (
      <AuthPage heading={t.detail}>
        <div className="app-directory-detail mt-2 grid gap-6">
          <nav className="flex text-sm font-medium">
            <a href="/apps" className={navigationLink}>
              <ArrowLeft size={16} aria-hidden="true" />
              {t.heading}
            </a>
          </nav>
          {selection.kind === 'invalid' ? (
            <EmptyState role="alert" tone="attention" icon={<Unlink />} title={t.invalid} />
          ) : (
            <LoadingFeedbackProvider key={selection.appId} label={t.loadingApp}>
              <DirectoryResults source={source} locale={locale} appId={selection.appId} />
            </LoadingFeedbackProvider>
          )}
        </div>
      </AuthPage>
    );
  return (
    <AuthPage heading={t.heading}>
      <div className="app-directory mt-2 grid gap-4">
        <nav className="flex flex-wrap items-center gap-x-5 text-sm font-medium">
          <a href="/" className={navigationLink + ' me-auto'}>
            <ArrowLeft size={16} aria-hidden="true" />
            {m.auth_security_rezics_account()}
          </a>
          <a href="/security#connections" className={navigationLink}>
            <Link2 size={16} aria-hidden="true" />
            {m.auth_security_connections()}
          </a>
          <a href="/developers" className={navigationLink}>
            <CodeXml size={16} aria-hidden="true" />
            {m.auth_home_developers()}
          </a>
        </nav>
        <div className="grid items-center gap-3 lg:grid-cols-[1.25fr_1fr] lg:gap-8">
          <p className="text-pretty leading-relaxed">{t.about}</p>
          <AuthNotice className="flex items-start gap-2 p-3">
            <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
            <p>{t.visit}</p>
          </AuthNotice>
        </div>
        <LoadingFeedbackProvider label={t.loading}>
          <DirectoryResults source={source} locale={locale} appId={null} />
        </LoadingFeedbackProvider>
      </div>
    </AuthPage>
  );
}

function DirectoryResults({
  source,
  locale,
  appId,
}: {
  source: DirectorySource;
  locale: Locale;
  appId: string | null;
}) {
  const t = appDirectoryMessages(locale);
  const { current, pending, failure, retry, focus, next, previous, start } = useDirectory(source, appId);
  useLoadingFeedback(pending && !!current);
  if (pending && !current)
    return (
      <div role="status" className="grid gap-4">
        <p className="text-sm text-muted-foreground">{appId ? t.loadingApp : t.loading}</p>
        <div className="grid gap-4">
          {(appId ? [1] : [1, 2, 3]).map((key) => (
            <Skeleton key={key} className="h-24 rounded-xl" />
          ))}
        </div>
      </div>
    );

  if (appId && current) {
    const app = current.apps[0];
    return app ? (
      <AppDetail app={app} locale={locale} headingRef={focus} />
    ) : (
      <AuthNotice className="flex items-center gap-3 p-4">
        <Unlink size={18} aria-hidden="true" className="shrink-0" />
        <h2 ref={focus} tabIndex={-1} className={focusHeading}>
          <span role="status">{t.missing}</span>
        </h2>
      </AuthNotice>
    );
  }
  const paged = !!current && (current.number > 1 || !!next);
  return (
    <div className="grid gap-4" aria-busy={pending}>
      {failure ? (
        <AuthNotice className="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 tabIndex={-1} ref={focus} className={focusHeading}>
            <span role="alert">{failure.reason === 'limited' ? m.auth_failure_rate_limited() : t.unavailable}</span>
          </h2>
          <AuthButton variant="outline" aria-disabled={pending} onClick={retry}>
            <RefreshCw size={16} aria-hidden="true" />
            {m.auth_login_retry()}
          </AuthButton>
        </AuthNotice>
      ) : null}
      {current ? (
        <>
          <h2
            tabIndex={-1}
            ref={failure ? null : focus}
            className={focusHeading + ' flex flex-wrap items-baseline gap-x-4'}
          >
            {paged ? t.page(current.number) : null}
            <span className="text-sm font-normal text-muted-foreground">
              {m.auth_owned_page_count({ count: current.apps.length })}
            </span>
          </h2>
          {current.apps.length ? (
            <ItemGroup className="gap-0 border-t" aria-label={t.heading}>
              {current.apps.map((app) => (
                <AppListing
                  key={app.app_id}
                  app={app}
                  locale={locale}
                  peers={current.apps.map((row) => row.app_id)}
                  ambiguous={current.apps.some(
                    (other) =>
                      other !== app &&
                      other.name === app.name &&
                      new URL(other.homepage).host === new URL(app.homepage).host,
                  )}
                />
              ))}
            </ItemGroup>
          ) : (
            <EmptyState role="status" headingLevel={3} icon={<LayoutGrid />} title={paged ? t.emptyPage : t.empty} />
          )}
          {paged ? (
            <nav aria-label={t.heading} className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              {!previous && current.number > 1 ? (
                <p className="basis-full text-sm">{m.auth_members_previous_boundary()}</p>
              ) : null}
              {current.number > 2 || (current.number === 2 && !previous) ? (
                <AuthButton className="me-auto" variant="ghost" aria-disabled={pending} onClick={start}>
                  {m.auth_members_first_page()}
                </AuthButton>
              ) : null}
              {previous ? (
                <AuthButton variant="outline" aria-disabled={pending} onClick={previous}>
                  <ChevronLeft size={16} aria-hidden="true" />
                  {m.auth_inventory_previous()}
                </AuthButton>
              ) : null}
              {next ? (
                <AuthButton aria-disabled={pending} onClick={next}>
                  {m.auth_inventory_next()}
                  <ChevronRight size={16} aria-hidden="true" />
                </AuthButton>
              ) : null}
            </nav>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function AppListing({
  app,
  locale,
  ambiguous,
  peers,
}: {
  peers: string[];
  app: DirectoryApp;
  locale: Locale;
  ambiguous: boolean;
}) {
  const t = appDirectoryMessages(locale);
  const host = new URL(app.homepage).host;
  const context = (
    <>
      <bdi dir="ltr">{host}</bdi> · {app.organization ? <bdi>@{app.organization.handle}</bdi> : t.personal}
      {ambiguous ? (
        <>
          {' '}
          · <bdi dir="ltr">{app.app_id}</bdi>
        </>
      ) : null}
    </>
  );
  return (
    <Item
      role="listitem"
      className="grid grid-cols-1 gap-1 rounded-none border-0 border-b border-border px-0 py-3 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-5"
    >
      <ItemContent className="min-w-0 gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-start">
          <h3 className="min-w-0 text-lg font-semibold leading-snug tracking-tight">
            <a
              href={directoryAppTarget(app.app_id)}
              className={
                authFocusClass +
                ' inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 decoration-muted-foreground/50 hover:decoration-current'
              }
            >
              <bdi>{app.name}</bdi>
              <span className="sr-only">
                {' '}
                · {t.detail} ({context})
              </span>
            </a>
          </h3>
          <AppPlatform app={app} locale={locale} />
        </div>
        <bdi dir="ltr" className="select-all font-mono text-sm text-muted-foreground">
          {host}
        </bdi>
        <AppPublisher organization={app.organization} locale={locale} />
        {ambiguous ? <AuthIdentifier value={app.app_id} label={developerMessages(locale).appId} peers={peers} /> : null}
      </ItemContent>
      <div className="flex flex-wrap gap-x-4 lg:justify-end">
        {(['homepage', 'privacy', 'support'] as const).map((key) => (
          <a
            key={key}
            href={app[key]}
            rel="noreferrer noopener"
            referrerPolicy="no-referrer"
            className={
              authFocusClass +
              ' inline-flex min-h-11 min-w-0 items-center gap-1 rounded-sm font-medium underline-offset-4 hover:underline first:text-primary'
            }
          >
            {t[key]}
            <span className="sr-only">
              {' '}
              <bdi>{app.name}</bdi> ({context})
            </span>
            <ArrowUpRight className="shrink-0" size={14} aria-hidden="true" />
          </a>
        ))}
      </div>
    </Item>
  );
}
