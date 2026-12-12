import { buttonVariants } from '@rezics/ui/shadcn/button';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { securityHeaders } from '../security/headers';
import { createNonce } from '../security/nonce';
import { websiteSignInHref } from '../session/return-target';
import type { GameRegistration } from './registration';

type Approval = {
  accountId: string;
  csrf: string;
  generation: number;
  writable: boolean;
};
type View = { registration: GameRegistration; approval: Approval | 'signed-out' | 'unavailable' };

export function approvalPage(request: Request, locale: Locale, stylesheet: string, { registration, approval }: View) {
  const { game, name, origin } = registration;
  const options = { locale };
  const nonce = createNonce(request);
  const title = m.game_bridge_title({}, options);
  const button = (variant: 'default' | 'outline' | 'ghost') =>
    buttonVariants({ variant, size: 'lg', className: 'min-h-11 h-auto w-full whitespace-normal py-2 text-center' });
  const html = renderToStaticMarkup(
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title} · REZICS</title>
        <link rel="stylesheet" href={stylesheet} />
      </head>
      <body className="bg-background text-foreground">
        <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-7 sm:px-7">
          <header className="space-y-1">
            <p className="text-sm font-semibold tracking-wider text-muted-foreground">REZICS</p>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          </header>
          <section className="rounded-xl border border-border bg-card p-4 text-card-foreground">
            <h2 className="text-lg font-semibold wrap-anywhere">
              <bdi>{name}</bdi>
            </h2>
            <p dir="ltr" className="mt-1 font-mono text-sm wrap-anywhere">
              {origin}
            </p>
          </section>
          {approval === 'signed-out' ? (
            <>
              <p>{m.game_bridge_sign_in({}, options)}</p>
              <a
                data-slot="button"
                className={button('default')}
                target="_blank"
                rel="noopener noreferrer"
                href={websiteSignInHref('/' + locale + '/settings#account')}
              >
                {m.account_sign_in({}, options)}
              </a>
            </>
          ) : approval === 'unavailable' ? (
            <p role="status">{m.game_bridge_unavailable({}, options)}</p>
          ) : (
            <section
              id="connection"
              data-origin={origin}
              data-game={game}
              data-token={approval.csrf}
              data-generation={approval.generation}
              data-writable={String(approval.writable)}
              className="space-y-4"
            >
              <p className="text-sm text-muted-foreground">
                {m.access_account({}, options)}
                <bdi className="mt-1 block font-mono text-xs wrap-anywhere">{approval.accountId}</bdi>
              </p>
              <div role="status" aria-live="polite">
                <p id="waiting">{m.game_bridge_waiting({}, options)}</p>
                <p id="asks-read" hidden>
                  {m.game_bridge_asks_read({}, options)}
                </p>
                <p id="asks-write" hidden>
                  {m.game_bridge_asks_write({}, options)}
                </p>
                <p id="granted-read" hidden>
                  {m.game_bridge_granted_read({}, options)}
                </p>
                <p id="granted-write" hidden>
                  {m.game_bridge_granted_write({}, options)}
                </p>
                <p id="ended" hidden>
                  {m.game_bridge_ended({}, options)}
                </p>
                <p id="unavailable" hidden>
                  {m.game_bridge_unavailable({}, options)}
                </p>
              </div>
              <p id="lifetime" hidden className="text-sm leading-relaxed text-muted-foreground">
                {m.game_bridge_lifetime({}, options)}
              </p>
              <div id="choices" hidden className="space-y-2">
                <button type="button" data-slot="button" id="allow-read" className={button('default')}>
                  {m.game_bridge_read({}, options)}
                </button>
                <button type="button" data-slot="button" id="allow-write" hidden className={button('outline')}>
                  {m.game_bridge_write({}, options)}
                </button>
                <button type="button" data-slot="button" id="deny" className={button('ghost')}>
                  {m.game_bridge_deny({}, options)}
                </button>
              </div>
              <button type="button" data-slot="button" id="disconnect" hidden className={button('outline')}>
                {m.game_bridge_disconnect({}, options)}
              </button>
              <noscript>{m.game_bridge_unavailable({}, options)}</noscript>
            </section>
          )}
        </main>
        {typeof approval === 'object' && <script type="module" nonce={nonce} src="/sdk/save-connection.js" />}
      </body>
    </html>,
  );
  const headers = securityHeaders(request, nonce, '');
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('content-language', locale);
  headers.set('cache-control', 'private, no-store');
  headers.set('x-robots-tag', 'noindex, nofollow');
  headers.set('referrer-policy', 'no-referrer');
  // Only this isolated document needs the cross-origin opener for one MessagePort transfer.
  headers.set('cross-origin-opener-policy', 'unsafe-none');
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  return new Response('<!doctype html>' + html, { headers });
}
