import { directoryAppTarget, type DirectoryApp } from '@rezics/auth-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { ArrowUpRight, Check, Globe, Info, Link2, Monitor, Smartphone, UserRound } from 'lucide-react';
import { useState, type Ref } from 'react';
import { appDirectoryMessages } from './app-directory-messages';
import { AppPublisher } from './app-directory-publisher';
import { authFocusClass, AuthNotice } from './auth-task-view';
import { AuthButton } from './button';
import { developerMessages } from './developer-messages';
import type { Locale } from './paraglide/runtime.js';

const platforms = { web: Globe, desktop: Monitor, mobile: Smartphone };
type Listing = { app: DirectoryApp; locale: Locale };

export function AppPlatform({ app, locale }: Listing) {
  const Platform = platforms[app.platform];
  return (
    <Badge className="h-auto" variant="secondary">
      <Platform aria-hidden="true" />
      {developerMessages(locale)[app.platform]}
    </Badge>
  );
}

function CopyListing({ app, locale }: Listing) {
  const t = appDirectoryMessages(locale);
  const [feedback, setFeedback] = useState<'idle' | 'busy' | 'copied' | { manual: string }>('idle');
  async function copy() {
    const link = window.location.origin + directoryAppTarget(app.app_id);
    setFeedback('busy');
    try {
      await navigator.clipboard.writeText(link);
      setFeedback('copied');
    } catch {
      setFeedback({ manual: link });
    }
  }
  return (
    <div className="grid justify-items-start gap-2">
      <AuthButton variant="outline" disabled={feedback === 'busy'} aria-busy={feedback === 'busy'} onClick={copy}>
        {feedback === 'copied' ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
        {t.copy}
      </AuthButton>
      <div role="status" className="grid gap-1 text-sm text-muted-foreground empty:sr-only">
        {feedback === 'copied' ? (
          t.copied
        ) : typeof feedback === 'object' ? (
          <>
            <p>{t.copyFailed}</p>
            <bdi dir="ltr" className="select-all text-foreground">
              {feedback.manual}
            </bdi>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function AppDetail({ app, locale, headingRef }: Listing & { headingRef: Ref<HTMLHeadingElement> }) {
  const t = appDirectoryMessages(locale);
  return (
    <article className="grid min-w-0 items-start gap-7 border-t pt-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-12">
      <div className="grid gap-3">
        <AppPlatform app={app} locale={locale} />
        <h2
          ref={headingRef}
          tabIndex={-1}
          className={authFocusClass + ' scroll-mt-6 rounded-sm text-2xl font-semibold tracking-tight'}
        >
          <bdi>{app.name}</bdi>
        </h2>
        <bdi dir="ltr" className="select-all font-mono text-sm">
          {new URL(app.homepage).origin}
        </bdi>
        {app.organization ? (
          <AppPublisher organization={app.organization} locale={locale} />
        ) : (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <UserRound size={16} aria-hidden="true" className="shrink-0" />
            {t.personal}
          </p>
        )}
        <CopyListing app={app} locale={locale} />
      </div>
      <section className="grid gap-3">
        <h3 className="text-lg font-semibold tracking-tight">{t.reviewed}</h3>
        <AuthNotice className="flex items-start gap-3 p-4">
          <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <p>{t.visit}</p>
        </AuthNotice>
        <ul className="divide-y">
          {(['homepage', 'privacy', 'support'] as const).map((key) => (
            <li key={key}>
              <a
                href={app[key]}
                referrerPolicy="no-referrer"
                rel="noreferrer noopener"
                className={authFocusClass + ' group flex items-center justify-between gap-3 rounded-sm py-3'}
              >
                <span className="grid min-w-0 gap-1">
                  <span className="font-medium text-primary underline underline-offset-4 group-hover:decoration-2">
                    {t[key]}
                  </span>
                  <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
                    {app[key]}
                  </bdi>
                </span>
                <ArrowUpRight size={18} aria-hidden="true" className="shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
