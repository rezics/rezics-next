import { randomBytes } from 'node:crypto';

const results = {
  approved: {
    heading: 'Device approved',
    message: 'Return to Vault on the device that showed the code. Unlock your profile there to finish connecting.',
  },
  closed: {
    heading: 'Approval canceled',
    message: 'No device code was submitted. You can close this tab and cancel the waiting request in Vault.',
  },
  canceled: {
    heading: 'Approval canceled',
    message: 'You can close this tab. To connect later, start again in Vault and use a new device code.',
  },
  unavailable: {
    heading: 'Code unavailable',
    message: 'This code has expired, was canceled or has already been used. Return to Vault and request a new code.',
  },
  interrupted: {
    heading: 'Sign-in interrupted',
    message:
      'Check the device in Vault. If it is still waiting, try again here with the same code. Allow cookies and finish in this browser.',
  },
  offline: {
    heading: 'Sign-in unavailable',
    message:
      'The sign-in service could not be reached. Try again shortly. If this continues, contact your Vault administrator.',
  },
};

const css = `
  :root{color-scheme:light dark;--bg:#fff;--text:#0a0a0a;--soft:#696969;--rule:#e5e5e5;
    --field:#f7f7f7;--primary:#171717;--ink:#fafafa;--error:#b91c1c}
  @media(prefers-color-scheme:dark){
    :root{--bg:#0a0a0a;--text:#fafafa;--soft:#a1a1a1;--rule:#ffffff26;
      --field:#ffffff0b;--primary:#e5e5e5;--ink:#171717;--error:#fca5a5}
  }
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;
    background:var(--bg);color:var(--text);
    font:.875rem/1.25rem 'Manrope Variable',Manrope,ui-sans-serif,system-ui,sans-serif}
  main{width:min(100%,28rem);min-width:0;padding:1.75rem 1.25rem;overflow-wrap:anywhere}
  @media(min-width:40rem){main{padding:3rem 1.5rem}}
  header{display:flex;align-items:center;gap:.5rem;font-weight:700;letter-spacing:-.025em}
  svg{width:1.5rem;height:1.5rem;flex:none}
  h1{margin:1.5rem 0 .5rem;font-size:1.5rem;line-height:2rem;letter-spacing:-.025em}
  p{margin:0;color:var(--soft)}
  strong{color:var(--text)}
  form,a{margin-top:1.5rem}
  label{font-weight:500}
  input,button,a{display:block;width:100%;min-height:2.75rem;border-radius:2.5rem;
    padding:.6875rem 1rem;border:1px solid transparent;font:inherit}
  input{margin:.5rem 0;padding:.5rem .75rem;color:var(--text);background:var(--field);border-color:var(--rule);
    font:1rem/1.5 'Geist Mono Variable','Geist Mono',ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.065em}
  input[aria-invalid=true]{border-color:var(--error)}
  [role=alert]{margin-top:.5rem;color:var(--error)}
  footer{margin-top:1.5rem;border-top:1px solid var(--rule);padding-top:1rem;color:var(--soft)}
  button,a{cursor:pointer;text-align:center;text-decoration:none;font-weight:500;
    color:var(--ink);background:var(--primary)}
  button{margin-top:1rem}
  button[name]{margin-top:.5rem;background:var(--field);border-color:var(--rule);color:var(--text)}
  @media(max-height:38rem){
    main{padding-block:1rem}
    h1,form,footer{margin-top:1rem}
    footer{padding-top:.75rem}
  }
  :focus-visible{outline:2px solid var(--soft);outline-offset:2px}
  :is(a,button):hover{text-decoration:underline;text-underline-offset:3px}
`;

function page(heading: string, content: string, status: number, destination?: string) {
  const nonce = randomBytes(18).toString('base64');
  const actions = destination ? "'self' " + destination : "'none'";
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} · REZICS Vault</title>
<style nonce="${nonce}">${css}</style>
</head>
<body>
<main>
<header>
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <rect x="3" y="3" width="26" height="26" rx="7"/>
    <circle cx="16" cy="16" r="6"/><path d="M16 10V6m0 20v-4m-6-6H6m20 0h-4"/>
    <circle cx="16" cy="16" r="1"/>
  </svg>
  REZICS Vault
</header>
<h1>${heading}</h1>
${content}
</main>
</body>
</html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        // The form needs an Origin header on its same-origin POST. Callback URLs never become referrers.
        'Referrer-Policy': destination ? 'same-origin' : 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action ${actions}`,
      },
    },
  );
}

export function pairingForm(provider: URL, issue?: 'format' | 'unknown') {
  const error =
    issue === 'format'
      ? 'Enter all 12 characters using only 0–9 and A–F.'
      : issue === 'unknown'
        ? 'This code was not recognized. Check the code in Vault or request a new one.'
        : '';
  return page(
    issue ? 'Check the device code' : 'Connect a device',
    `
<p>Enter the code shown in your Vault app. Signing in at <strong>${provider.host}</strong> will approve that device for sync.</p>
<form method="post" action="/v1/login/approve">
  <label for="code">Device code</label>
  <input type="text" id="code" name="code" maxlength="35" required autocomplete="off"
    autocapitalize="characters" spellcheck="false" placeholder="AB12 CD34 EF56"
    ${issue ? 'aria-invalid="true" aria-describedby="help error"' : 'aria-describedby="help"'}>
  <p id="help">Use 12 characters. Spaces and hyphens are optional. Codes expire after 10 minutes.</p>
  ${issue ? '<p id="error" role="alert">' + error + '</p>' : ''}
  <button type="submit">Continue to sign in</button>
  <button type="submit" name="action" value="cancel" formnovalidate>Cancel</button>
</form>
<footer>Only approve your own device. Never use a code sent to you by someone else. Keep your Vault password in the app.</footer>`,
    issue ? 400 : 200,
    provider.origin,
  );
}

export function pairingResult(result: keyof typeof results, status = 200) {
  const { heading, message } = results[result];
  const next =
    result === 'approved' ? '<footer>You can close this tab.</footer>' : '<a href="/v1/login/approve">Try again</a>';
  return page(heading, '<p>' + message + '</p>' + next, status);
}
