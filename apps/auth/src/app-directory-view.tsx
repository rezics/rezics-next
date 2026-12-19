import type { DirectoryApp } from '@rezics/auth-contract';
import { EmptyState } from '@rezics/ui/empty-state';
import { LoadingFeedbackProvider, useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CodeXml,
  Globe,
  Info,
  LayoutGrid,
  Link2,
  Monitor,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { loadDirectory, type DirectorySource } from './app-directory';
import { appDirectoryMessages } from './app-directory-messages';
import { useDirectory } from './app-directory-paging';
import { AppPublisher } from './app-directory-publisher';
import { authFocusClass, AuthNotice } from './auth-task-view';
import { AuthButton } from './button';
import { developerMessages } from './developer-messages';
import { AuthPage } from './frame';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import type { Locale } from './paraglide/runtime.js';
import './app-directory.css';

const platforms = { web: Globe, desktop: Monitor, mobile: Smartphone };
const navigationLink = authFocusClass + ' inline-flex items-center gap-2 rounded-sm hover:underline underline-offset-4';
const focusHeading = authFocusClass + ' scroll-mt-6 rounded-sm text-base font-semibold tracking-tight';

export function AppDirectory({ source = loadDirectory }: { source?: DirectorySource }) {
  const locale = useInterfaceLocale();
  const t = appDirectoryMessages(locale);
  return (
    <AuthPage heading={t.heading}>
      <div className="app-directory mt-2 grid gap-6">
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
        <div className="grid items-center gap-4 lg:grid-cols-[1.5fr_1fr] lg:gap-12">
          <p className="text-pretty leading-relaxed">{t.about}</p>
          <AuthNotice className="flex items-start gap-3 p-4">
            <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
            <p>{t.visit}</p>
          </AuthNotice>
        </div>
        <LoadingFeedbackProvider label={t.loading}>
          <DirectoryResults source={source} locale={locale} />
        </LoadingFeedbackProvider>
      </div>
    </AuthPage>
  );
}

function DirectoryResults({ source, locale }: { source: DirectorySource; locale: Locale }) {
  const t = appDirectoryMessages(locale);
  const { current, pending, failure, retry, focus, next, previous, start } = useDirectory(source);
  useLoadingFeedback(pending && !!current);
  if (pending && !current)
    return (
      <div role="status" className="grid gap-4">
        <p className="text-sm text-muted-foreground">{t.loading}</p>
        <div className="app-directory-grid grid gap-4">
          {[1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-40 rounded-2xl" />
          ))}
        </div>
      </div>
    );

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
            <ItemGroup className="app-directory-grid grid" aria-label={t.heading}>
              {current.apps.map((app) => (
                <AppListing key={app.app_id} app={app} locale={locale} />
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

function AppListing({ app, locale }: { app: DirectoryApp; locale: Locale }) {
  const t = appDirectoryMessages(locale);
  const Platform = platforms[app.platform];
  const host = new URL(app.homepage).host;
  return (
    <Item role="listitem" className="items-stretch border-border bg-card p-5 pb-2">
      <ItemContent className="min-w-0 gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="flex-[1_1_10rem] text-lg font-semibold leading-snug tracking-tight">
            <bdi>{app.name}</bdi>
          </h3>
          <Badge className="h-auto" variant="secondary">
            <Platform aria-hidden="true" />
            {developerMessages(locale)[app.platform]}
          </Badge>
        </div>
        <AppPublisher organization={app.organization} locale={locale} />
        <bdi dir="ltr" className="mb-3 select-all font-mono text-sm text-muted-foreground">
          {host}
        </bdi>
        <div className="mt-auto flex flex-wrap gap-x-4 border-t pt-1">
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
                <bdi>{app.name}</bdi> (<bdi dir="ltr">{host}</bdi>)
              </span>
              <ArrowUpRight className="shrink-0" size={14} aria-hidden="true" />
            </a>
          ))}
        </div>
      </ItemContent>
    </Item>
  );
}
