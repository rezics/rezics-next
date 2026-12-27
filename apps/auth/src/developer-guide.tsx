import { CodeXml, Download, FileJson, LinkIcon } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { authFocusClass } from './auth-task-view';
import { useHydrated } from './button';
import { connectClaimMessages } from './connect-claim-messages';
import { developerMessages } from './developer-messages';
import { useInterfaceLocale } from './locale-observation';
import { websiteOrigin } from './recovery-navigation';

const guideLink = authFocusClass + ' ui-control inline-flex w-fit items-center rounded-sm underline underline-offset-4';

const endpoints = [
  ['GET', '/connect/authorize'],
  ['POST', '/connect/token'],
  ['GET', '/connect/userinfo'],
  ['GET', '/connect/.well-known/openid-configuration'],
  ['GET', '/.well-known/jwks.json'],
];

export function DeveloperGuide() {
  const locale = useInterfaceLocale();
  const t = developerMessages(locale);
  const origin = websiteOrigin(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com');
  const hydrated = useHydrated();
  const reader = typeof __CONNECT_READER__ === 'undefined' ? null : __CONNECT_READER__;
  const issuer = hydrated ? window.location.origin + '/connect' : '';
  return (
    <aside
      id="guide"
      tabIndex={-1}
      aria-labelledby="guide-heading"
      className={'grid scroll-mt-6 gap-4 rounded-2xl bg-muted/55 p-5 text-sm/relaxed ' + authFocusClass}
    >
      <h2 id="guide-heading" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <CodeXml aria-hidden="true" size={20} />
        {t.guide}
      </h2>
      {origin ? (
        <div className="grid gap-1 border-b pb-4">
          <a
            href={`${origin}/${locale}/save`}
            referrerPolicy="no-referrer"
            aria-describedby="save-link-guide"
            className={guideLink + ' gap-2 font-semibold'}
          >
            <LinkIcon aria-hidden="true" className="size-4 shrink-0" />
            {t.saveLink}
          </a>
          <p id="save-link-guide">{t.saveLinkGuide}</p>
        </div>
      ) : null}
      {reader ? (
        <NativeDisclosure label={t.tryLogin}>
          <div className="grid min-w-0 gap-3 py-2">
            <p>{t.localClient}</p>
            <code dir="ltr" className="select-all text-xs">
              http://127.0.0.1:4317/return
            </code>
            <a
              href={reader.href}
              download="server.ts"
              className={'flex min-h-11 items-center gap-2 underline underline-offset-4 ' + authFocusClass}
            >
              <Download aria-hidden="true" className="size-4 shrink-0" /> {t.downloadExample}
            </a>
            <p>{t.runExample}</p>
            {issuer && /^https?:\/\/(?:[a-zA-Z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?\/connect$/.test(issuer) ? (
              <pre dir="ltr" className="rounded-lg bg-background p-3 text-xs/relaxed whitespace-pre-wrap wrap-anywhere">
                <code>{`bun add openid-client@${reader.version}\nREZICS_CLIENT_ID='app-…' REZICS_ISSUER='${issuer}' bun server.ts`}</code>
              </pre>
            ) : null}
            <p>{t.readingExample}</p>
            <pre dir="ltr" className="rounded-lg bg-background p-3 text-xs/relaxed whitespace-pre-wrap wrap-anywhere">
              <code>REZICS_SCOPE='openid reading_status' REZICS_BOOK_ID='…'</code>
            </pre>
          </div>
        </NativeDisclosure>
      ) : null}
      <p>{t.publicClient}</p>
      <dl className="grid gap-2">
        <div className="mb-1">
          <dt className="text-muted-foreground">{t.issuer}</dt>
          <dd>
            <code dir="ltr" className="select-all">
              {hydrated ? window.location.origin : ''}/connect
            </code>
          </dd>
        </div>
        {endpoints.map(([method, path]) => (
          <div key={path} className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-baseline font-mono text-[0.8125rem]">
            <dt className="text-xs font-semibold text-muted-foreground">{method}</dt>
            <dd dir="ltr" className="select-all">
              {path}
            </dd>
          </div>
        ))}
      </dl>
      <code className="grid gap-1 border-t pt-4 text-[0.8125rem]" dir="ltr">
        <span>response_type=code</span>
        <span>scope=openid</span>
        <span>code_challenge_method=S256</span>
        <span>grant_type=authorization_code</span>
      </code>
      <p>{t.parameters}</p>
      <p>{t.subject}</p>
      <NativeDisclosure label={t.optionalScopes}>
        <div className="grid min-w-0 gap-3 py-2">
          <p>{t.scopeRule}</p>
          <dl className="grid gap-2">
            <div>
              <dt className="font-medium">
                <code dir="ltr">profile</code> · {t.profile}
              </dt>
              <dd dir="ltr" className="text-muted-foreground">
                <code>name</code>, <code>preferred_username</code>
              </dd>
            </div>
            <div>
              <dt className="font-medium">
                <code dir="ltr">email</code> · {t.email}
              </dt>
              <dd dir="ltr" className="text-muted-foreground">
                <code>email</code>, <code>email_verified</code>
              </dd>
            </div>
            <div>
              <dt className="font-medium">
                <code dir="ltr">reading_status</code> · {t.reading_status}
              </dt>
              <dd dir="ltr" className="text-muted-foreground">
                <code>subject_id</code>, <code>subject_type</code>, <code>state</code>
              </dd>
            </div>
          </dl>
          <p>{t.readingRule}</p>
          <p>{t.readingChoice}</p>
          <p>{t.userInfo}</p>
          <a href="/sharing" className={guideLink}>
            {connectClaimMessages(locale).sharing}
          </a>
        </div>
      </NativeDisclosure>
      {reader ? (
        <section
          id="reading-status"
          aria-labelledby="reading-status-heading"
          className="grid scroll-mt-6 gap-2 border-t pt-4"
        >
          <h3 id="reading-status-heading" className="flex items-center gap-2 text-base font-semibold">
            <FileJson aria-hidden="true" size={18} className="shrink-0" />
            {t.readingStatus}
          </h3>
          <p>{t.exportStatus}</p>
          <a
            href={
              'data:text/html;charset=utf-8,' +
              encodeURIComponent(reader.readingSource.replace('<html lang="en">', '<html lang="' + locale + '">'))
            }
            download="reading-status.html"
            className={'flex min-h-11 items-center gap-2 underline underline-offset-4 ' + authFocusClass}
          >
            <Download aria-hidden="true" className="size-4 shrink-0" /> {t.downloadStatus}
          </a>
          <p>{t.openStatus}</p>
        </section>
      ) : null}
    </aside>
  );
}
