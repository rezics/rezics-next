# Studio connectivity, admission and local draft recovery

CI-RESEARCH-11 · 2026-12-03 · Open research for Studio and Web.
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/848e3435efbdd783442935adb7d833c4f413d14c) ·
[Earlier research on offline asset preparation](./studio-offline-preparation-recovery-codex.md).

Treat the browser's connection hint as a reason to check the active visit. Use the existing same-origin
Studio grant and exact-draft read to decide admission. An observed denial retires access and fences the
encrypted copy. A failed or slow request leaves the remote state unconfirmed. An explicitly requested
local recovery still needs its own previously enrolled scope, settled encrypted copy and passphrase.

## Current Studio boundary

- The private native test runs Chromium with only loopback. Its allowlisted proxy can still reach the
  Website. The test already documents this false negative and supplies a cookie-backed hint for reopen.
  Its convenience helper flips both the transport and the browser hint. This makes useful disconnect
  coverage possible but does not exercise the two cases where those inputs disagree.
  [Loopback requirement](../../apps/web/tests/native/private-browser-host.ts#L13) ·
  [Chromium proxy setup](../../apps/web/tests/native/private-browser.ts#L428) ·
  [Native connectivity helper](../../apps/web/tests/native/studio-device-draft.host.test.ts#L63).
- Independent hint gates can skip the signed-in grant request, refuse an unlock before the call or
  close a vault after successful checks, and skip a visit recheck. The offline shell also uses the
  inverse hint for rendering, unlock completion and local write progression. The same symptom can
  therefore occur before the editor, during unlock or after a hint transition.
  [Grant hook](../../apps/web/src/studio/use-studio-authoring-admission.ts#L14) ·
  [Unlock and post-response gates](../../apps/web/src/studio/device-draft-control.tsx#L97) ·
  [Visit recheck](../../apps/web/src/studio/device-draft-visit.ts#L146) ·
  [Offline shell gates](../../apps/web/src/studio/device-draft-offline-app.tsx#L31) ·
  [Offline write loop](../../apps/web/src/studio/device-draft-offline-app.tsx#L153).
- The same-origin server function returns `available`, `denied` or `unavailable` with
  `private, no-store`. A missing or mismatched session and a missing grant can be a resolved
  `denied` value inside a successful HTTP exchange. The native read separately checks current Post,
  Thread, private draft status and edit rights. Current reconnect quarantines on definitive denial or
  withdrawal. The offline unlock already refuses quarantine and checks the account and authorization
  epoch marker. The worker serves only its public shell and fixed asset graph.
  [Grant contract](../../apps/web/src/studio/authoring-admission.ts#L12) ·
  [Exact draft read](../../apps/web/src/studio/controller.ts#L418) ·
  [Reconnect and denial](../../apps/web/src/studio/device-draft-visit.ts#L165) ·
  [Viewer marker](../../apps/web/src/session/device-draft-viewer.ts#L48) ·
  [Vault quarantine](../../apps/web/src/studio/device-draft-vault.ts#L240) ·
  [Service worker fetch scope](../../apps/web/scripts/studio-offline-assets.ts#L54).

## Precedents checked in BrowserOS

- **WHATWG HTML and Fetch.** HTML specifies `onLine` and its transition events and calls out the
  attribute's unreliability. Fetch fulfills with an HTTP response, rejects a network error, and handles
  an aborted fetch using its abort reason. A response can still be a proxy error, a redirect, or the
  wrong application payload. Verify the expected origin and response shape. Keep request failure,
  application denial, local timeout and visit cancellation separately observable.
  [Pinned HTML source](https://github.com/whatwg/html/blob/63113cbb804d716c37a2acf821e961f6a44f7932/source#L134013-L134042) ·
  [Pinned Fetch source](https://github.com/whatwg/fetch/blob/d6b1dec85d149401525a3b0f16fe1022a8733218/fetch.bs#L9695-L9732).
- **Matrix JS SDK 41.8.0.** The sync worker checks reachability at a real homeserver route with a
  timeout and abort signal. It can accept a response from that route as transport evidence while a
  separate authenticated request still fails. Its HTTP wrapper separates failed fetches from HTTP
  errors. After the authentication layer's token handling, an invalid-token error stops sync and
  emits an error. Stopping sync aborts the old request and cancels retry. Studio can use those
  distinctions while reusing the existing admission request and avoiding a new ping endpoint.
  [Pinned reachability and retry](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/sync.ts#L1619-L1677) ·
  [Pinned HTTP outcomes](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/http-api/fetch.ts#L280-L329) ·
  [Pinned token handling](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/http-api/fetch.ts#L168-L185) ·
  [Pinned sync denial](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/sync.ts#L588-L596) ·
  [Pinned shutdown](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/sync.ts#L786-L802).
- **Joplin Web 3.4.12.** Its worker caches same-origin GET responses for selected file types and
  can fall back to cache after a rejected fetch or a same-origin non-OK response. That can keep a
  shell available. Applying the same rule to Studio admission could replace a current 403
  with a prior successful response. Keep the fixed public asset graph outside the authority
  request path and leave encrypted vault records under the existing device scope.
  [Pinned Web design](https://github.com/laurent22/joplin/blob/e9a9f6856885cd796236e92b803ea66f5c652363/readme/dev/spec/web_app.md#L72-L74) ·
  [Pinned cache and fallback](https://github.com/laurent22/joplin/blob/e9a9f6856885cd796236e92b803ea66f5c652363/packages/app-mobile/web/serviceWorker.ts#L145-L193).

## Synthetic acceptance for the owner

The current installed witness sets the disconnected hint before Auth and ordinary Web unlock, so a rerun can
verify that a false-offline hint does not prevent real admission. Its disconnect helper changes the hint and
transport together. To verify false-online recovery, hold the hint true through an actual same-origin cut.
Exercise wrong-account or an expired epoch on an intact, unquarantined copy before the revocation story. The
current final sign-in as a different account occurs after quarantine and with a true hint, when the shell also
hides unlock for the original account. That sequence cannot distinguish which access rule refused the copy.
[Native fixture](../../apps/web/tests/native/studio-device-draft.host.test.ts) ·
[Current shell admission](../../apps/web/src/studio/device-draft-offline-app.tsx)

Keep one active recheck for the account, authorization epoch, feature and exact draft visit.
On mount, focus, return to visible, a hint transition or explicit retry, give the existing
same-origin request a bounded client budget to establish admission. Require a fresh matching grant and exact native head
before continuing server work. A newer head uses the existing comparison. Protect the whole async
path, including response parsing and vault unlock, with a visit generation and cancellation.
Abort on departure and discard callbacks that still arrive. A backgrounded page can keep settled
device work and must recheck before resuming native actions. A disconnected device cannot discover a
remote revocation until it receives an authoritative result.

Set the browser hint independently of the same-origin reply. Use only a fake account, two fake
authorization epochs, one exact test Post and a small fabricated body. Complete one encrypted device
write before rows that exercise closed-page recovery. Record the requested origin/endpoint,
outcome, visible status, remote command count and last settled encrypted revision. The native
owner can reuse this table in the existing verifier.

| Case                              | Independent controls                                                                                                                                                                                                                             | Observable pass condition                                                                                                                                                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| False offline                     | Hold `navigator.onLine=false`. Let fresh grant and exact head succeed through the same-origin route. Flip the hint during a second unlock.                                                                                                       | Online Studio still checks the server and can unlock the exact draft. A mere hint transition cannot close an otherwise current successful unlock. A newer head opens comparison, with zero automatic writes.                                                                           |
| False online                      | Hold the hint true. Fail the real same-origin request while the offline shell and device record are prepared. Repeat with a missing record, wrong passphrase or old authorization epoch.                                                         | Offer explicit recovery for the eligible enrolled copy, with no server commands. Each negative control leaves the editor closed. A shell served by its service worker supplies no grant.                                                                                               |
| Revocation                        | Return the admission function's `denied` body at HTTP 200, an authoritative 401/403 in a contract that uses those codes, or a typed withdrawn/denied exact head. Hold the hint false in one run. Then reopen a second tab using the local entry. | Retire the current editor immediately on definitive denial. Once quarantine settles, both tabs refuse local unlock and the encrypted copy remains stored. A failed quarantine write remains a visible failure. A late positive reply from the prior visit cannot clear a newer denial. |
| Wrong response or service failure | Serve 503, unexpected 200 HTML as a captive-portal stand-in, or malformed JSON.                                                                                                                                                                  | Show unavailable or unconfirmed. Block native saves, preserve settled encrypted work, and leave quarantine unchanged. A responding proxy does not establish grant or exact-head availability.                                                                                          |
| Slow response                     | Hold the grant or head reply on a test gate. Release once before the UI deadline and once after expiration. Refocus while it is pending.                                                                                                         | Show a pending state while the check runs. Only the current before-deadline result can proceed. The deadline is retryable, and no overlapping check applies duplicate state changes or creates an automatic offline unlock.                                                            |
| Leave or change identity          | Close, navigate, switch account or bump the same account's epoch while a request, decrypt or device write is pending. Release stale success after the new scope opens. Also background/restore the page.                                         | Arrival cannot remount or modify the departed editor, remove a newer fence, or trigger a network save. Release or close the old vault. Reopen with only the last settled encrypted revision for the authorized scope. Refresh admission on return before network work.                 |

## Local transport replay

Copy this block to a temporary `.mjs` file and run it with Bun. It uses a loopback HTTP stub and
one injected failed request. Hint values are fixture inputs, and the example deliberately performs
the same read regardless of hint. This checks response classification, deadline and late completion.
The existing native verifier owns Studio and encrypted-store execution.

```js
import assert from 'node:assert/strict';

const slowStarted = Promise.withResolvers();
const slowReply = Promise.withResolvers();
const mock = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/held') {
      slowStarted.resolve();
      await slowReply.promise;
    }
    if (path === '/auth') return Response.json('denied');
    if (path === '/forbidden') return Response.json('denied', { status: 403 });
    if (path === '/maintenance') return new Response('', { status: 503 });
    if (path === '/invalid')
      return new Response('{', {
        headers: { 'content-type': 'application/json' },
      });
    if (path === '/html')
      return new Response('<h1>Portal</h1>', {
        headers: { 'content-type': 'text/html' },
      });
    return Response.json('available');
  },
});

async function read(path, { visit, deadline, send = fetch } = {}) {
  const live = visit?.signal ?? new AbortController().signal;
  const signal = deadline ? AbortSignal.any([live, deadline.signal]) : live;
  const stale = () => (live.aborted ? 'retired' : deadline?.signal.aborted ? 'deadline' : null);
  try {
    const response = await send(new URL(path, mock.url), { cache: 'no-store', signal });
    if (stale()) return stale();
    if (!response.headers.get('content-type')?.startsWith('application/json')) return 'unconfirmed';
    const body = await response.json().catch(() => undefined);
    if (stale()) return stale();
    if (body === 'denied' && (response.ok || [401, 403].includes(response.status))) return 'denied';
    return response.ok && body === 'available' ? 'available' : 'unconfirmed';
  } catch {
    return stale() ?? 'no-response';
  }
}

try {
  const vectors = [
    ['hint false, origin reachable', false, '/ok', 'available'],
    [
      'hint true, request failed',
      true,
      '/ok',
      'no-response',
      { send: () => Promise.reject(new TypeError('synthetic connection failure')) },
    ],
    ['hint false, HTTP 200 denial', false, '/auth', 'denied'],
    ['hint true, authoritative 403', true, '/forbidden', 'denied'],
    ['hint true, HTTP 503', true, '/maintenance', 'unconfirmed'],
    ['hint true, unexpected 200 HTML', true, '/html', 'unconfirmed'],
    ['hint true, invalid JSON', true, '/invalid', 'unconfirmed'],
  ];
  for (const [label, hint, path, expected, options] of vectors) {
    assert.equal(await read(path, options), expected, label);
    console.log(label, { hint, expected });
  }
  const deadline = new AbortController();
  const timed = read('/held', { deadline });
  await slowStarted.promise;
  deadline.abort(new DOMException('synthetic budget expired', 'TimeoutError'));
  assert.equal(await timed, 'deadline');
  const timelyReply = Promise.withResolvers();
  const timely = read('/held', { send: () => timelyReply.promise });
  timelyReply.resolve(Response.json('available'));
  assert.equal(await timely, 'available');

  const visit = new AbortController();
  const oldReply = Promise.withResolvers();
  const retired = read('/held', { visit, send: () => oldReply.promise });
  visit.abort();
  oldReply.resolve(Response.json('available')); // delivery ignores cancellation
  assert.equal(await retired, 'retired');
  console.log('timely success, deadline and stale success after departure passed');
} finally {
  slowReply.resolve();
  mock.stop(true);
}
```
