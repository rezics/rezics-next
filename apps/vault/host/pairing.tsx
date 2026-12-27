import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { Input } from '@rezics/ui/shadcn/input';

function VaultBrand() {
  return (
    <div className="flex items-center gap-2 font-semibold">
      <img src="/auth/vault.svg" width={24} height={24} alt="" />
      REZICS Vault
    </div>
  );
}

type Approval = {
  account: string;
  csrf: string;
  origin: string;
  outcome: 'form' | 'approved' | { status: 400 | 503; error: string };
};

export function pairingPage({ account, csrf, origin, outcome }: Approval) {
  const approved = outcome === 'approved';
  const { status, error } = typeof outcome === 'object' ? outcome : { status: 200, error: undefined };
  const title = approved ? 'Device approved' : 'Connect a device';
  const html = renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{title + ' · REZICS Vault'}</title>
        <link rel="icon" type="image/svg+xml" href="/auth/vault.svg" />
        <link rel="stylesheet" href="/auth/style.css" />
      </head>
      <body>
        <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-6 px-6 py-12">
          <header className="grid gap-2">
            <VaultBrand />
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          </header>
          {approved ? (
            <p>Return to Vault on the device that showed the code. Unlock your profile there to finish connecting.</p>
          ) : (
            <>
              <p>Only enter the code from your own Vault app. Never approve a code someone sent you.</p>
              <section className="grid min-w-0 gap-2 rounded-xl bg-muted p-4 text-sm">
                <h2 className="font-semibold">Approve for this REZICS account</h2>
                <bdi className="font-mono wrap-anywhere">{account}</bdi>
                <a className="w-fit font-semibold text-primary" href="/auth/account?pair=1">
                  Manage or switch account
                </a>
                <h2 className="mt-2 font-semibold">Vault server</h2>
                <bdi className="wrap-anywhere">{origin}</bdi>
              </section>
              <form action="/auth/vault" method="post" className="grid gap-4">
                <input type="hidden" name="csrf_token" value={csrf} />
                <Label className="grid gap-2">
                  Device code
                  <Input
                    name="code"
                    className="font-mono text-lg"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={32}
                    aria-describedby="help"
                    aria-invalid={!!error}
                  />
                </Label>
                <p id="help" className="text-sm text-muted-foreground">
                  The 12 characters are valid for ten minutes. You can paste the code with spaces or hyphens.
                </p>
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <Button size="lg" type="submit">
                  Approve device
                </Button>
              </form>
            </>
          )}
          <a className="w-fit text-sm font-semibold text-primary" href="/">
            Back to Vault
          </a>
        </main>
      </body>
    </html>,
  );
  return new Response('<!doctype html>' + html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      // Same-origin form submissions need the Website origin for CSRF validation.
      'Referrer-Policy': approved ? 'no-referrer' : 'same-origin',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    },
  });
}

export function accessPage(status: 400 | 403 | 503, pairing = false) {
  const title =
    status === 403 ? 'Vault is in closed beta' : status === 400 ? 'Sign in again' : 'Vault is temporarily unavailable';
  return notice(
    status,
    title,
    <>
      <p>
        {status === 403
          ? 'Only accounts with an invitation can open the hosted app. Try another REZICS account.'
          : status === 400
            ? 'The sign-in was interrupted or expired. Start again from Vault.'
            : 'We could not confirm access. Please try again later.'}
      </p>
      <a
        className="font-semibold text-primary"
        href={status === 403 ? (pairing ? '/auth/switch?pair=1' : '/auth/switch') : pairing ? '/auth/vault' : '/'}
      >
        {status === 403 ? 'Switch account' : 'Try again'}
      </a>
    </>,
  );
}

export function accountPage(issuer: string, login?: { account: string; csrf: string }, pairing = false) {
  return notice(
    200,
    login ? 'Your Vault account' : 'Signed out of Vault',
    <>
      {login ? (
        <>
          <p className="grid gap-1 text-sm">
            Signed in as
            <bdi className="font-mono wrap-anywhere">{login.account}</bdi>
          </p>
          <p>
            Signing out or switching stops sync on devices connected through this Account session. Encrypted local
            copies stay on those devices. Signing out of Vault leaves other REZICS products signed in.
          </p>
          <form action={pairing ? '/auth/switch?pair=1' : '/auth/switch'} method="post">
            <input type="hidden" name="csrf_token" value={login.csrf} />
            <Button type="submit">Switch account</Button>
          </form>
          <form action="/auth/sign-out" method="post">
            <input type="hidden" name="csrf_token" value={login.csrf} />
            <Button type="submit" variant="outline">
              Sign out of Vault
            </Button>
          </form>
          <a href={pairing ? '/auth/vault' : '/'} className="font-semibold text-primary">
            Back to Vault
          </a>
        </>
      ) : (
        <>
          <p>To end access on other devices, review your sessions in REZICS Account.</p>
          <a href={pairing ? '/auth/switch?pair=1' : '/auth/switch'} className="font-semibold text-primary">
            Sign in to Vault
          </a>
        </>
      )}
      <a href={issuer + '/security#devices'} className="font-semibold text-primary">
        Manage sessions and devices
      </a>
    </>,
    issuer,
  );
}

function notice(status: number, title: string, children: ReactNode, issuer = '') {
  const html = renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{title + ' · REZICS Vault'}</title>
        <link rel="icon" type="image/svg+xml" href="/auth/vault.svg" />
        <link rel="stylesheet" href="/auth/style.css" />
      </head>
      <body>
        <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-5 px-6">
          <VaultBrand />
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {children}
        </main>
      </body>
    </html>,
  );
  return new Response('<!doctype html>' + html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; form-action 'self' " +
        issuer +
        "; base-uri 'none'",
    },
  });
}
