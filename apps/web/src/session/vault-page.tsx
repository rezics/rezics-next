import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { Input } from '@rezics/ui/shadcn/input';
import { ShieldCheck } from 'lucide-react';
import { websiteAccountSwitchHref } from './return-target';
import stylesheet from '../styles.css?url';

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
        <title>{title} · REZICS Vault</title>
        <link rel="stylesheet" href={stylesheet} />
      </head>
      <body>
        <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-6 px-6 py-12">
          <header className="grid gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck aria-hidden="true" />
              REZICS Vault
            </div>
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          </header>
          {approved ? (
            <p>Return to Vault on the device that showed the code. Unlock your profile there to finish connecting.</p>
          ) : (
            <>
              <p>Only enter the code from your own Vault app. Never approve a code someone sent you.</p>
              <section className="grid min-w-0 gap-2 rounded-xl bg-muted p-4 text-sm">
                <h2 className="font-semibold">REZICS account ID</h2>
                <bdi className="font-mono wrap-anywhere">{account}</bdi>
                <a className="w-fit font-semibold text-primary" href={websiteAccountSwitchHref('/auth/vault')}>
                  Switch account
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
            Back to REZICS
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
        "default-src 'none'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    },
  });
}
