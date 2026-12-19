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
  :root{color-scheme:light dark;--bg:#f1f5f8;--paper:white;--text:#172134;--soft:#526175;
    --rule:#c6d0dd;--brand:#184c60;--ink:white;--error:#a92036;--focus:#086ca7}
  @media(prefers-color-scheme:dark){
    :root{--bg:#10181d;--paper:#19242c;--text:#ebf3fa;--soft:#b7c4cf;--rule:#4e616d;
      --brand:#9ce4db;--ink:#123238;--error:#ffa5ad;--focus:#85d9fd}
  }
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;
    padding:1rem;background:var(--bg);color:var(--text);font:1rem/1.55 system-ui,sans-serif}
  main{width:min(100%,27rem);min-width:0;padding:clamp(1.25rem,6vw,2.25rem);background:var(--paper);
    border-radius:1.4rem;box-shadow:0 10px 40px #0c243610;overflow-wrap:anywhere}
  header{display:flex;align-items:center;gap:.65rem;font-size:.96rem;font-weight:700;color:var(--brand)}
  svg{width:2rem;height:2rem}
  h1{margin:1.75rem 0 .5rem;font-size:clamp(1.55rem,5vw,1.9rem);line-height:1.2;letter-spacing:-.035em}
  p{margin:0;color:var(--soft)}
  form,a{margin-top:1.5rem}
  label{font-weight:600}
  input,button,a{display:block;width:100%;min-height:3rem;border-radius:.7rem;padding:.75rem;
    border:1px solid transparent;font:inherit}
  input{margin:.4rem 0;color:var(--text);background:var(--paper);border-color:var(--rule);
    font:1.1rem/1.5 ui-monospace,monospace;letter-spacing:.065em}
  input[aria-invalid=true]{border-color:var(--error)}
  #help,footer,[role=alert]{font-size:.9rem}
  [role=alert]{margin-top:.4rem;color:var(--error)}
  footer{margin-top:1.4rem;border-top:1px solid var(--rule);padding-top:1rem;color:var(--soft)}
  button,a{cursor:pointer;text-align:center;text-decoration:none;font-weight:650;
    color:var(--ink);background:var(--brand)}
  button{margin-top:1.25rem}
  button[name]{margin-top:.5rem;background:var(--paper);border-color:var(--rule);color:var(--text)}
  :focus-visible{outline:3px solid var(--focus);outline-offset:3px}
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
